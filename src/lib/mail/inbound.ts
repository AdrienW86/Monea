import { createHmac, timingSafeEqual } from "node:crypto";

/** Adresse e-mail simple, sans nom ni caractères de contrôle. */
export function isPlainEmail(value: string): boolean {
  return (
    value.length >= 3 &&
    value.length <= 254 &&
    /^[^\s<>@,;:"()[\]\\]+@[^\s<>@,;:"()[\]\\]+\.[^\s<>@,;:"()[\]\\]+$/.test(
      value,
    )
  );
}

/** Vérification Svix (webhooks Resend) sur le corps brut, anti-rejeu 5 minutes. */
export function verifyResendSignature(
  rawBody: string,
  headers: {
    id: string | null;
    timestamp: string | null;
    signature: string | null;
  },
  secret: string,
  now = Date.now(),
): boolean {
  if (
    !secret.startsWith("whsec_") ||
    !headers.id ||
    !headers.timestamp ||
    !headers.signature
  )
    return false;
  if (!/^\d{10}$/.test(headers.timestamp)) return false;
  const timestampMs = Number(headers.timestamp) * 1000;
  if (Math.abs(now - timestampMs) > 300_000) return false;
  const key = Buffer.from(secret.slice(6), "base64");
  if (key.length < 16) return false;
  const expected = createHmac("sha256", key)
    .update(`${headers.id}.${headers.timestamp}.${rawBody}`, "utf8")
    .digest();
  return headers.signature.split(" ").some((version) => {
    if (!version.startsWith("v1,")) return false;
    try {
      const signature = Buffer.from(version.slice(3), "base64");
      return (
        signature.length === expected.length &&
        timingSafeEqual(signature, expected)
      );
    } catch {
      return false;
    }
  });
}

/** Extrait « Nom <adresse> » sans jamais prendre un nom libre pour une adresse. */
export function parseFrom(
  raw: string,
): { email: string; name: string } | null {
  const formatted = raw.trim();
  const match = /^(.{0,160}?)\s*<([^<>]+)>$/.exec(formatted);
  const email = (match ? match[2] : formatted).trim().toLowerCase();
  if (!isPlainEmail(email)) return null;
  const name = match
    ? match[1]
        .replace(/^["']|["']$/g, "")
        .trim()
        .slice(0, 160)
    : "";
  return { email, name };
}

export function headerValue(
  headers: Record<string, unknown> | null | undefined,
  key: string,
): string {
  const found = Object.entries(headers ?? {}).find(
    ([name]) => name.toLowerCase() === key.toLowerCase(),
  );
  return typeof found?.[1] === "string" ? found[1].trim() : "";
}

export function messageIds(value: string): string[] {
  return [...value.matchAll(/<[^<>\r\n]{1,254}>/g)]
    .map((m) => m[0])
    .slice(0, 12);
}

export const isMessageId = (value: string) =>
  /^<[^<>\r\n]{1,254}>$/.test(value);

export function isReplySubject(subject: string): boolean {
  return /^(?:(?:re|rép|aw|sv|tr|fwd?)\s*:\s*)+/i.test(subject.trim());
}

/** Objet sans préfixes « Re : », pour composer une réponse propre. */
export function baseSubject(subject: string): string {
  return subject.replace(/^(?:(?:re|rép|aw|sv)\s*:\s*)+/i, "").trim();
}

/** Texte brut nettoyé des caractères de contrôle, borné. */
export function plainBody(text: unknown, max = 25_000): string {
  return typeof text === "string"
    ? text
        .replace(/\r\n?/g, "\n")
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
        .slice(0, max)
    : "";
}

/** Échappe les jokers LIKE : `ilike` devient une égalité insensible à la casse. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function normalizeAddresses(values: readonly unknown[]): string[] {
  const out = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const parsed = parseFrom(value);
    if (parsed) out.add(parsed.email);
  }
  return [...out];
}

/** Premier destinataire autorisé présent dans l'e-mail, sinon null. */
export function matchRecipient(
  recipients: readonly string[],
  accepted: readonly string[],
): string | null {
  const allowed = new Set(accepted);
  return recipients.find((r) => allowed.has(r)) ?? null;
}

/** Diagnostic sans donnée personnelle : nombre et domaines des destinataires. */
export function recipientDiagnostics(fields: Record<string, readonly string[]>) {
  const counts: Record<string, number> = {};
  const domains = new Set<string>();
  for (const [name, list] of Object.entries(fields)) {
    counts[name] = list.length;
    for (const address of list) {
      const domain = address.split("@")[1];
      if (domain) domains.add(domain);
    }
  }
  return { counts, domains: [...domains].slice(0, 10) };
}

/** Citation de l'historique pour une réponse en texte brut. */
export function quoteForReply(body: string, from: string, at: string): string {
  const quoted = body
    .split("\n")
    .slice(0, 200)
    .map((line) => `> ${line}`)
    .join("\n");
  return `\n\n${at}, ${from} a écrit :\n${quoted}`;
}
