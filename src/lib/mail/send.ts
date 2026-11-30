import "server-only";
import { contactAddress, contactFrom, resendKey } from "./config";
import { isMessageId, isPlainEmail, messageIds } from "./inbound";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  inReplyTo?: string | null;
  references?: string | null;
  idempotencyKey?: string;
  attachments?: Array<{ filename: string; content: string; content_type?: string }>;
};

export type SendResult =
  | { ok: true; id: string | null }
  | { ok: false; reason: "not_configured" | "invalid_recipient" | "http_error" | "network_error"; status?: number };

const escapeHtml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Version HTML sobre d'un message écrit en texte brut (citations en gris). */
export function plainToHtml(text: string): string {
  const lines = text.split("\n").map((line) => {
    const quoted = line.startsWith(">");
    const safe = escapeHtml(line) || "&nbsp;";
    return quoted
      ? `<div style="color:#8a7b72;border-left:2px solid #e5d6cc;padding-left:8px">${safe}</div>`
      : `<div>${safe}</div>`;
  });
  return `<div style="font:15px/1.6 Arial,Helvetica,sans-serif;color:#2a221e">${lines.join("")}</div>`;
}

/**
 * Envoi via l'API Resend depuis l'adresse de contact de l'institut.
 * Ne lève jamais : l'échec est journalisé (sans contenu) et renvoyé.
 */
export async function sendEmail(message: OutgoingEmail): Promise<SendResult> {
  const key = resendKey();
  if (!key) return { ok: false, reason: "not_configured" };
  if (!isPlainEmail(message.to)) return { ok: false, reason: "invalid_recipient" };
  const headers: Record<string, string> = {};
  if (message.inReplyTo && isMessageId(message.inReplyTo))
    headers["In-Reply-To"] = message.inReplyTo;
  const refs = messageIds(message.references || "").join(" ");
  if (refs) headers.References = refs;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(message.idempotencyKey
          ? { "Idempotency-Key": message.idempotencyKey.slice(0, 256) }
          : {}),
      },
      body: JSON.stringify({
        from: contactFrom(),
        to: [message.to],
        reply_to: contactAddress(),
        subject: message.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
        text: message.text,
        html: message.html ?? plainToHtml(message.text),
        ...(Object.keys(headers).length ? { headers } : {}),
        ...(message.attachments?.length ? { attachments: message.attachments } : {}),
        tags: [{ name: "source", value: "admin_messagerie" }],
      }),
      signal: AbortSignal.timeout(message.attachments?.length ? 45_000 : 10_000),
    });
    if (!res.ok) {
      console.error("[mail] envoi refusé", JSON.stringify({ status: res.status }));
      return { ok: false, reason: "http_error", status: res.status };
    }
    const json = (await res.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, id: json?.id ?? null };
  } catch (error) {
    console.error("[mail] envoi impossible", error instanceof Error ? error.name : "Error");
    return { ok: false, reason: "network_error" };
  }
}

/** Message-ID RFC 5322 attribué par Resend à un envoi (pour rattacher la réponse). */
export async function lookupSentMessageId(resendId: string | null): Promise<string | null> {
  const key = resendKey();
  if (!resendId || !/^[A-Za-z0-9_-]{8,128}$/.test(resendId) || !key) return null;
  try {
    const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(resendId)}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { message_id?: string | null };
    const id = body.message_id?.trim() ?? "";
    return isMessageId(id) ? id : null;
  } catch {
    return null;
  }
}

export function sendFailureMessage(result: SendResult): string {
  if (result.ok) return "";
  if (result.reason === "not_configured")
    return "L'envoi d'e-mails n'est pas encore configuré (clé Resend manquante).";
  if (result.reason === "invalid_recipient") return "Adresse du destinataire invalide.";
  if (result.status === 403)
    return "Resend refuse l'envoi : le domaine d'expédition n'est pas encore vérifié.";
  return "L'envoi a échoué. Réessayez dans un instant.";
}
