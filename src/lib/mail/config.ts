import "server-only";
import { isPlainEmail, normalizeAddresses, parseFrom } from "./inbound";

/** Adresse publique de l'institut : expéditeur des réponses et Reply-To. */
export function contactAddress(): string {
  const value = (process.env.MAIL_CONTACT_ADDRESS || "contact@institut-monea.fr")
    .trim()
    .toLowerCase();
  return isPlainEmail(value) ? value : "contact@institut-monea.fr";
}

/** « MONÉA <contact@…> » : expéditeur des messages écrits depuis l'admin. */
export function contactFrom(): string {
  const name = (process.env.MAIL_CONTACT_NAME || "MONÉA")
    .replace(/[\r\n<>"]/g, "")
    .trim()
    .slice(0, 60);
  return `${name || "MONÉA"} <${contactAddress()}>`;
}

export const resendKey = () => process.env.RESEND_API_KEY?.trim() || "";

/** L'envoi depuis l'admin fonctionne dès qu'une clé Resend est présente. */
export const sendingConfigured = () => Boolean(resendKey());

/** La réception exige en plus le secret du webhook et l'adresse Resend. */
export const receivingConfigured = () =>
  Boolean(
    resendKey() &&
      process.env.RESEND_INBOUND_WEBHOOK_SECRET?.trim() &&
      process.env.RESEND_INBOUND_ADDRESS?.trim(),
  );

/**
 * Destinataires acceptés par le webhook : l'adresse de réception Resend, la
 * boîte de contact (un transfert conserve « To: contact@… ») et d'éventuels
 * alias. Jamais « tout événement signé ».
 */
export function acceptedRecipients(): string[] {
  return normalizeAddresses([
    process.env.RESEND_INBOUND_ADDRESS || "",
    contactAddress(),
    ...(process.env.RESEND_INBOUND_ACCEPTED_RECIPIENTS || "").split(","),
  ]);
}

/** Nos propres envois revenant par le transfert : écartés (anti-boucle). */
export function ownSenders(): Set<string> {
  const set = new Set([contactAddress()]);
  const inbound = process.env.RESEND_INBOUND_ADDRESS?.trim().toLowerCase();
  if (inbound) set.add(inbound);
  const from = parseFrom(process.env.EMAIL_FROM || "");
  if (from) set.add(from.email);
  return set;
}
