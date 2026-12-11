/**
 * Modèles d'e-mails MONÉA, aux couleurs du site (palette olive / ivoire /
 * bois / cuivre de `src/app/palette.css`).
 *
 * Contraintes des messageries : mise en page en tableaux, styles en ligne,
 * polices système (Georgia pour les titres, comme le site), aucune image
 * indispensable à la lecture, largeur 600 px, lisible sans CSS. Chaque modèle
 * renvoie aussi une version texte brut.
 *
 * Module pur (aucun accès réseau ni base) : testable et prévisualisable.
 */
import { brand } from "@/config/brand";

export const mailPalette = {
  page: "#f8f3ea", // palette-cream
  card: "#fff9f1", // palette-ivory
  band: "#454c28", // palette-olive-deep
  olive: "#656b35",
  mist: "#e4e6d6",
  line: "#d9c5aa", // palette-wood
  ink: "#38291f", // palette-brown
  muted: "#796653", // palette-taupe
  copper: "#b77c62",
  copperText: "#85533e",
} as const;

const C = mailPalette;
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "Arial,Helvetica,sans-serif";

export type RenderedEmail = { subject: string; html: string; text: string };

/** Origine publique des images (le domaine nu redirige vers www). */
export function mailAssetOrigin(): string {
  const raw = process.env.MAIL_ASSET_ORIGIN?.trim() || "https://www.institut-monea.fr";
  try {
    return new URL(raw).origin;
  } catch {
    return "https://www.institut-monea.fr";
  }
}

export function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\r\n?/g, "\n").trim();
const oneLine = (s: string | null | undefined, max = 200) =>
  clean(s).replace(/\s+/g, " ").slice(0, max);

/** Paragraphes HTML à partir d'un texte brut (lignes vides = paragraphes). */
export function paragraphs(text: string, style = ""): string {
  return clean(text)
    .split(/\n{2,}/)
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin:0 0 16px;font:15px/1.65 ${SANS};color:${C.ink};${style}">${block
          .split("\n")
          .map(escapeHtml)
          .join("<br>")}</p>`,
    )
    .join("");
}

const phoneDisplay = (phone: string) =>
  /^\+33\d{9}$/.test(phone) ? `0${phone.slice(3).replace(/(\d)(?=(\d{2})+$)/g, "$1 ")}` : phone;

/* ------------------------------------------------------------- briques */

function button(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td style="border-radius:999px;background:${C.band}"><a href="${escapeHtml(
    href,
  )}" style="display:inline-block;padding:13px 26px;font:bold 14px/1 ${SANS};letter-spacing:.04em;color:${C.card};text-decoration:none;border-radius:999px">${escapeHtml(
    label,
  )}</a></td></tr></table>`;
}

/** Encadré récapitulatif « libellé : valeur ». */
function details(rows: Array<[string, string | null | undefined]>): string {
  const lines = rows
    .filter(([, v]) => clean(v))
    .map(
      ([label, value], i) =>
        `<tr><td style="padding:12px 18px;${i ? `border-top:1px solid ${C.line};` : ""}font:12px/1.4 ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${C.muted};width:38%;vertical-align:top">${escapeHtml(
          label,
        )}</td><td style="padding:12px 18px;${i ? `border-top:1px solid ${C.line};` : ""}font:15px/1.5 ${SANS};color:${C.ink};vertical-align:top">${escapeHtml(
          clean(value),
        ).replaceAll("\n", "<br>")}</td></tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;border:1px solid ${C.line};border-radius:14px;border-collapse:separate;background:${C.page}">${lines}</table>`;
}

/** Bloc de texte cité (message du client, ancien message). */
function quoteBlock(text: string, caption?: string): string {
  return `${
    caption
      ? `<p style="margin:0 0 8px;font:13px/1.5 ${SANS};color:${C.muted}">${escapeHtml(caption)}</p>`
      : ""
  }<div style="margin:0 0 24px;padding:14px 18px;border-left:3px solid ${C.copper};background:${C.page};border-radius:0 12px 12px 0">${paragraphs(
    text,
    `color:${C.muted};font-size:14px`,
  ).replace(/margin:0 0 16px/g, "margin:0 0 10px")}</div>`;
}

function signature(): string {
  return `<p style="margin:8px 0 0;font:15px/1.6 ${SANS};color:${C.ink}">Belle journée,</p><p style="margin:0;font:italic 20px/1.4 ${SERIF};color:${C.copperText}">L'équipe ${escapeHtml(
    brand.name,
  )}</p>`;
}

type LayoutInput = {
  /** Texte d'aperçu affiché par la messagerie après l'objet. */
  preheader: string;
  /** Petit libellé au-dessus du titre (ex. « Réservation »). */
  eyebrow?: string;
  title?: string;
  body: string;
  /** Message interne (pour l'institut) : pied de page réduit. */
  internal?: boolean;
};

/** Gabarit commun : bandeau olive, monogramme cuivre, carte ivoire. */
export function emailLayout({ preheader, eyebrow, title, body, internal }: LayoutInput): string {
  const origin = mailAssetOrigin();
  const phone = brand.phone ? phoneDisplay(brand.phone) : "";
  const contactLine = [
    brand.address,
    phone && `<a href="tel:${escapeHtml(brand.phone)}" style="color:${C.muted};text-decoration:none">${escapeHtml(phone)}</a>`,
    `<a href="mailto:${escapeHtml(brand.email)}" style="color:${C.muted};text-decoration:none">${escapeHtml(brand.email)}</a>`,
  ]
    .filter(Boolean)
    .map((v) => (v!.startsWith("<a") ? v : escapeHtml(v!)))
    .join(" &nbsp;·&nbsp; ");
  const site = origin.replace(/^https?:\/\//, "");
  return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(title || brand.name)}</title>
<style>
@media (max-width:620px){.mo-card{padding:28px 22px !important}.mo-title{font-size:26px !important}}
a{color:${C.copperText}}
</style>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page}">${escapeHtml(preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}">
<tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td align="center" style="background:${C.band};border-radius:22px 22px 0 0;padding:30px 24px 26px">
<img src="${origin}/email/monea-monogram.png" width="64" height="64" alt="" style="display:block;margin:0 auto 12px;border:0">
<div style="font:26px/1 ${SERIF};letter-spacing:.32em;color:${C.card};padding-left:.32em">${escapeHtml(brand.name)}</div>
<div style="margin-top:10px;font:11px/1 ${SANS};letter-spacing:.28em;text-transform:uppercase;color:${C.line}">${escapeHtml(brand.subtitle)} · ${escapeHtml(brand.city)}</div>
</td></tr>
<tr><td style="height:4px;line-height:4px;font-size:0;background:${C.copper}">&nbsp;</td></tr>
<tr><td class="mo-card" style="background:${C.card};padding:38px 44px 34px;border-left:1px solid ${C.line};border-right:1px solid ${C.line}">
${eyebrow ? `<p style="margin:0 0 10px;font:bold 11px/1 ${SANS};letter-spacing:.24em;text-transform:uppercase;color:${C.copperText}">${escapeHtml(eyebrow)}</p>` : ""}
${title ? `<h1 class="mo-title" style="margin:0 0 22px;font:normal 30px/1.15 ${SERIF};letter-spacing:-.01em;color:${C.band}">${escapeHtml(title)}</h1>` : ""}
${body}
</td></tr>
<tr><td align="center" style="background:${C.mist};border:1px solid ${C.line};border-top:0;border-radius:0 0 22px 22px;padding:22px 28px">
${
  internal
    ? `<p style="margin:0;font:12px/1.6 ${SANS};color:${C.muted}">Notification automatique du site ${escapeHtml(site)}.</p>`
    : `<p style="margin:0 0 6px;font:italic 17px/1.4 ${SERIF};color:${C.band}">${escapeHtml(brand.slogan)}</p>
<p style="margin:0 0 6px;font:12px/1.7 ${SANS};color:${C.muted}">${contactLine}</p>
<p style="margin:0;font:12px/1.7 ${SANS};color:${C.muted}"><a href="${origin}" style="color:${C.copperText};text-decoration:none">${escapeHtml(site)}</a></p>`
}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function textFooter(internal?: boolean): string {
  if (internal) return `\n\n—\nNotification automatique du site ${mailAssetOrigin().replace(/^https?:\/\//, "")}.`;
  const phone = brand.phone ? phoneDisplay(brand.phone) : "";
  return `\n\n—\n${brand.name} · ${brand.subtitle} · ${brand.city}\n${[brand.address, phone, brand.email]
    .filter(Boolean)
    .join(" · ")}\n${mailAssetOrigin()}`;
}

/* -------------------------------------------------- messages de l'admin */

/**
 * Sépare le texte écrit du message cité ajouté par `quoteForReply`
 * (« Le …, X a écrit : » suivi de lignes « > »).
 */
export function splitQuoted(body: string): { main: string; caption?: string; quoted?: string } {
  const text = clean(body);
  const lines = text.split("\n");
  const start = lines.findIndex(
    (line, i) => /a écrit :$/.test(line.trim()) && (lines[i + 1] ?? "").startsWith(">"),
  );
  if (start < 0) return { main: text };
  return {
    main: lines.slice(0, start).join("\n").trim(),
    caption: lines[start].trim(),
    quoted: lines
      .slice(start + 1)
      .map((l) => l.replace(/^> ?/, ""))
      .join("\n"),
  };
}

/**
 * Message simple écrit depuis l'administration (nouvelle conversation) ou
 * réponse à un message reçu (`reply: true`, message cité en dessous).
 */
export function conversationEmail(input: { subject: string; body: string; reply?: boolean }): RenderedEmail {
  const { main, caption, quoted } = splitQuoted(input.body);
  const html = emailLayout({
    preheader: oneLine(main, 140),
    eyebrow: input.reply ? "Réponse à votre message" : undefined,
    body: `${paragraphs(main)}${signature()}${
      quoted
        ? `<div style="height:28px"></div><hr style="border:0;border-top:1px solid ${C.line};margin:0 0 20px">${quoteBlock(quoted, caption)}`
        : ""
    }`,
  });
  const text = `${clean(input.body)}${textFooter()}`;
  return { subject: input.subject, html, text };
}

export const simpleMessageEmail = (input: { subject: string; body: string }) =>
  conversationEmail({ ...input, reply: false });
export const replyEmail = (input: { subject: string; body: string }) =>
  conversationEmail({ ...input, reply: true });

/* ---------------------------------------------- formulaire de contact */

export type ContactFormData = {
  firstName: string;
  email: string;
  phone?: string | null;
  subject: string;
  message: string;
  receivedAt?: string | null;
};

const parisDateTime = (iso?: string | null) => {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  }).format(date);
};

/** Notification à l'institut : nouvelle demande via le formulaire du site. */
export function contactFormEmail(input: ContactFormData): RenderedEmail {
  const name = oneLine(input.firstName, 80);
  const subject = `${brand.name} · Nouvelle demande de ${name} : ${oneLine(input.subject, 120)}`;
  const adminUrl = `${mailAssetOrigin()}/admin/messages`;
  const html = emailLayout({
    internal: true,
    preheader: `${name} vous a écrit : ${oneLine(input.message, 120)}`,
    eyebrow: "Formulaire du site",
    title: "Nouvelle demande de contact",
    body: `${paragraphs(`${name} vient de vous écrire depuis le site. Répondez directement à cet e-mail ou depuis votre espace.`)}${details(
      [
        ["Prénom", name],
        ["E-mail", oneLine(input.email, 200)],
        ["Téléphone", oneLine(input.phone, 40)],
        ["Objet", oneLine(input.subject, 200)],
        ["Reçu le", parisDateTime(input.receivedAt)],
      ],
    )}${quoteBlock(input.message, "Message")}${button("Ouvrir la messagerie", adminUrl)}`,
  });
  const text = `Nouvelle demande de contact\n\nPrénom : ${name}\nE-mail : ${oneLine(input.email)}${
    clean(input.phone) ? `\nTéléphone : ${oneLine(input.phone, 40)}` : ""
  }\nObjet : ${oneLine(input.subject)}\nReçu le : ${parisDateTime(input.receivedAt)}\n\n${clean(
    input.message,
  )}\n\nMessagerie : ${adminUrl}${textFooter(true)}`;
  return { subject, html, text };
}

/** Accusé de réception envoyé à la personne qui a rempli le formulaire. */
export function contactAcknowledgementEmail(input: ContactFormData): RenderedEmail {
  const name = oneLine(input.firstName, 80);
  const subject = `${brand.name} · Nous avons bien reçu votre message`;
  const intro = `Bonjour ${name},\n\nMerci pour votre message, il nous est bien parvenu. Nous vous répondons au plus vite, en général sous 48 heures ouvrées.\n\nPour toute précision, il vous suffit de répondre à cet e-mail.`;
  const html = emailLayout({
    preheader: "Merci, votre message est bien arrivé. Nous vous répondons au plus vite.",
    eyebrow: "Message reçu",
    title: "Merci pour votre message",
    body: `${paragraphs(intro)}${quoteBlock(input.message, `Votre message · ${oneLine(input.subject, 200)}`)}${signature()}`,
  });
  const text = `${intro}\n\nVotre message (${oneLine(input.subject)}) :\n${clean(input.message)
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n")}\n\nBelle journée,\nL'équipe ${brand.name}${textFooter()}`;
  return { subject, html, text };
}

/* ------------------------------------------------------- réservations */

export type BookingData = {
  reference: string;
  service: string;
  /** Date et heure lisibles (heure de Paris). */
  when: string;
  firstName: string;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  amount?: string | null;
};

/** Notification à l'institut : nouvelle réservation confirmée. */
export function bookingNotificationEmail(input: BookingData): RenderedEmail {
  const client = oneLine([input.firstName, input.lastName].filter(Boolean).join(" "), 120);
  const subject = `${brand.name} · Nouvelle réservation : ${oneLine(input.service, 80)} le ${oneLine(input.when, 40)}`;
  const adminUrl = `${mailAssetOrigin()}/admin/planning`;
  const rows: Array<[string, string | null | undefined]> = [
    ["Prestation", input.service],
    ["Date", input.when],
    ["Cliente", client],
    ["Téléphone", input.phone],
    ["E-mail", input.email],
    ["Acompte", input.amount],
    ["Référence", input.reference],
  ];
  const html = emailLayout({
    internal: true,
    preheader: `${client} · ${oneLine(input.service, 80)} · ${oneLine(input.when, 40)}`,
    eyebrow: "Réservation",
    title: "Nouvelle réservation",
    body: `${paragraphs(`${client} vient de réserver un rendez-vous sur le site. Le créneau est bloqué dans votre agenda.`)}${details(
      rows,
    )}${button("Voir l'agenda", adminUrl)}`,
  });
  const text = `Nouvelle réservation\n\n${rows
    .filter(([, v]) => clean(v))
    .map(([k, v]) => `${k} : ${oneLine(v)}`)
    .join("\n")}\n\nAgenda : ${adminUrl}${textFooter(true)}`;
  return { subject, html, text };
}

/** Confirmation envoyée à la cliente après sa réservation. */
export function bookingConfirmationEmail(input: BookingData): RenderedEmail {
  const name = oneLine(input.firstName, 80);
  const subject = `${brand.name} · Votre rendez-vous est confirmé`;
  const phone = brand.phone ? phoneDisplay(brand.phone) : "";
  const intro = `Bonjour ${name},\n\nVotre rendez-vous est confirmé. Nous avons hâte de vous accueillir pour ce moment rien qu'à vous.`;
  const after = `Un empêchement ? Merci de nous prévenir au moins ${brand.noticeHours} heures à l'avance en répondant à cet e-mail${
    phone ? ` ou au ${phone}` : ""
  }.`;
  const rows: Array<[string, string | null | undefined]> = [
    ["Prestation", input.service],
    ["Date", `${input.when} (heure de Paris)`],
    ["Adresse", brand.address],
    ["Acompte réglé", input.amount],
    ["Référence", input.reference],
  ];
  const html = emailLayout({
    preheader: `${oneLine(input.service, 80)} · ${oneLine(input.when, 40)} · référence ${input.reference}`,
    eyebrow: "Réservation confirmée",
    title: "Une parenthèse pour vous.",
    body: `${paragraphs(intro)}${details(rows)}${paragraphs(after, `color:${C.muted};font-size:14px`)}${signature()}`,
  });
  const text = `${intro}\n\n${rows
    .filter(([, v]) => clean(v))
    .map(([k, v]) => `${k} : ${oneLine(v)}`)
    .join("\n")}\n\n${after}\n\nBelle journée,\nL'équipe ${brand.name}${textFooter()}`;
  return { subject, html, text };
}
