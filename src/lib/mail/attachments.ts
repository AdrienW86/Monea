/**
 * Pièces jointes de la messagerie : règles partagées (navigateur et serveur).
 */
export const MAIL_ATTACHMENT_BUCKET = "mail-attachments";

/** Envoi : sous le plafond Resend (40 Mo après Base64). */
export const OUT_MAX_FILES = 5;
// Chaque fichier transite par une fonction Vercel (corps limité à 4,5 Mo).
export const OUT_MAX_FILE_BYTES = 4 * 1024 * 1024;
export const OUT_MAX_TOTAL_BYTES = 20 * 1024 * 1024;

/** Réception : au-delà, le fichier reste consultable dans Resend. */
export const IN_MAX_FILES = 10;
export const IN_MAX_FILE_BYTES = 15 * 1024 * 1024;
export const IN_MAX_TOTAL_BYTES = 40 * 1024 * 1024;

const BLOCKED_EXTENSIONS = new Set([
  "exe", "msi", "bat", "cmd", "com", "scr", "pif", "cpl", "js", "jse", "vbs",
  "vbe", "wsf", "wsh", "ps1", "psm1", "sh", "jar", "apk", "app", "dmg", "iso",
  "lnk", "reg", "hta", "msc", "dll",
]);
const PREVIEWABLE = new Set([
  "image/jpeg", "image/png", "image/gif", "image/webp", "image/avif",
  "application/pdf",
]);

export function extensionOf(name: string): string {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

export function isPreviewable(contentType: string): boolean {
  return PREVIEWABLE.has(contentType.toLowerCase().split(";")[0].trim());
}

/** Nom sans chemin ni caractères de contrôle, 120 caractères maximum. */
export function safeFilename(name: unknown): string {
  const raw = typeof name === "string" ? name : "";
  const base = raw.split(/[\\/]/).pop() ?? "";
  const clean = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  if (!clean) return "fichier";
  if (clean.length <= 120) return clean;
  const ext = extensionOf(clean);
  return ext ? `${clean.slice(0, 119 - ext.length)}.${ext}` : clean.slice(0, 120);
}

/** Clé de stockage ASCII. */
export function storageKeyName(name: string): string {
  const ascii = safeFilename(name)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return (ascii || "fichier").slice(0, 100);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

/** Contrôle des fichiers joints à un envoi ; null si tout est valide. */
export function validateOutgoing(
  files: ReadonlyArray<{ name: string; size: number }>,
): string | null {
  if (files.length > OUT_MAX_FILES)
    return `${OUT_MAX_FILES} pièces jointes maximum par message.`;
  let total = 0;
  for (const file of files) {
    if (BLOCKED_EXTENSIONS.has(extensionOf(file.name)))
      return `« ${safeFilename(file.name)} » : les fichiers exécutables ne peuvent pas être envoyés.`;
    if (file.size <= 0) return `« ${safeFilename(file.name)} » est vide.`;
    if (file.size > OUT_MAX_FILE_BYTES)
      return `« ${safeFilename(file.name)} » dépasse ${formatBytes(OUT_MAX_FILE_BYTES)}.`;
    total += file.size;
  }
  if (total > OUT_MAX_TOTAL_BYTES)
    return `Total des pièces jointes limité à ${formatBytes(OUT_MAX_TOTAL_BYTES)}.`;
  return null;
}

/** Chemin d'une pièce envoyée : préfixe imposé, contrôlé avant lecture. */
export const OUT_PATH =
  /^out\/[0-9a-f-]{36}\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/;
