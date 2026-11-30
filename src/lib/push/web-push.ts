import { createCipheriv, createECDH, createHash, createPrivateKey, hkdfSync, randomBytes, sign, type ECDH } from "node:crypto";

/**
 * Web Push minimal, sans dépendance (node:crypto) :
 * - authentification VAPID (RFC 8292) : jeton ES256 ;
 * - chiffrement du contenu « aes128gcm » (RFC 8291 / RFC 8188).
 * Utilisé uniquement côté serveur.
 */

export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string };
export type VapidKeys = { publicKey: string; privateKey: string; subject: string };

export const b64url = (buf: Buffer | Uint8Array) => Buffer.from(buf).toString("base64url");
export const fromB64url = (value: string) => Buffer.from(value, "base64url");

/** Paire de clés VAPID (P-256) : publique non compressée (65 o) et privée brute (32 o). */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { publicKey: b64url(ecdh.getPublicKey()), privateKey: b64url(ecdh.getPrivateKey()) };
}

/** Jeton VAPID signé pour l'origine du service de notifications. */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, now = Date.now()): string {
  const audience = new URL(endpoint).origin;
  const header = b64url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url(Buffer.from(JSON.stringify({
    aud: audience,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: keys.subject,
  })));
  const pub = fromB64url(keys.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("Clé publique VAPID invalide.");
  const key = createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: keys.privateKey, x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)) },
    format: "jwk",
  });
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${header}.${claims}.${b64url(signature)}, k=${keys.publicKey}`;
}

/** Chiffre un contenu pour un abonnement (enregistrement unique, RFC 8291). */
export function encryptPayload(
  payload: Buffer,
  sub: Pick<PushSubscriptionKeys, "p256dh" | "auth">,
  /** Paramètres fixes uniquement pour les tests ; aléatoires sinon. */
  fixed?: { ephemeral: ECDH; salt: Buffer },
): Buffer {
  const uaPublic = fromB64url(sub.p256dh);
  const authSecret = fromB64url(sub.auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error("Abonnement invalide.");
  let ephemeral = fixed?.ephemeral;
  if (!ephemeral) {
    ephemeral = createECDH("prime256v1");
    ephemeral.generateKeys();
  }
  const salt = fixed?.salt ?? randomBytes(16);
  const asPublic = ephemeral.getPublicKey();
  const ecdhSecret = ephemeral.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", ecdhSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));

  // Délimiteur de dernier enregistrement (0x02), sans remplissage.
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

/** Hôtes des services de notifications des navigateurs (pas d'URL arbitraire : SSRF). */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((re) => re.test(url.hostname)) && endpoint.length <= 1000;
  } catch {
    return false;
  }
}

/** Identifiant court et stable d'un abonnement, pour les journaux (jamais l'URL complète). */
export const endpointHash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 12);

/** Envoie une notification ; renvoie le statut HTTP du service (0 si réseau indisponible). */
export async function sendWebPush(sub: PushSubscriptionKeys, data: unknown, keys: VapidKeys, ttlSeconds = 86_400): Promise<number> {
  if (!isAllowedPushEndpoint(sub.endpoint)) return 400;
  const body = encryptPayload(Buffer.from(JSON.stringify(data)), sub);
  try {
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: vapidAuthorization(sub.endpoint, keys),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(ttlSeconds),
        Urgency: "high",
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    return res.status;
  } catch {
    return 0;
  }
}
