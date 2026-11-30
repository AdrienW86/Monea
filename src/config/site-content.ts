// Textes et photos du site modifiables depuis l'administration (« Contenus du site »).
// Les valeurs par défaut reprennent exactement le site actuel : tant que rien
// n'est modifié, l'affichage reste identique.
import { editorial } from "@/config/editorial";

export type ContentField = {
  key: string;
  label: string;
  kind: "text" | "textarea" | "image";
  max?: number;
  hint?: string;
};
export type ContentSection = {
  id: string;
  page: string;
  title: string;
  description?: string;
  fields: ContentField[];
};

const t = (key: string, label: string, max = 120, hint?: string): ContentField => ({ key, label, kind: "text", max, hint });
const area = (key: string, label: string, max = 600, hint?: string): ContentField => ({ key, label, kind: "textarea", max, hint });
const img = (key: string, label: string, hint?: string): ContentField => ({ key, label, kind: "image", hint });

export const contentSections: ContentSection[] = [
  {
    id: "hero",
    page: "Accueil",
    title: "Haut de page (bannière)",
    fields: [
      t("home.hero.eyebrow", "Petit titre", 80),
      t("home.hero.title", "Titre principal", 80),
      t("home.hero.titleAccent", "Fin du titre (écriture manuscrite)", 80),
      area("home.hero.description", "Texte de présentation", 400, "Un retour à la ligne est conservé."),
      t("home.hero.ctaPrimary", "Bouton principal", 50),
      t("home.hero.ctaSecondary", "Lien secondaire", 50),
      t("home.hero.location", "Ligne de localisation", 80),
      img("home.hero.image", "Grande photo"),
      img("home.hero.inset", "Petite photo"),
      t("home.hero.insetCaption", "Légende de la petite photo", 60),
      t("home.hero.seal", "Médaillon", 40),
      t("home.hero.chip1", "Bandeau — 1", 40),
      t("home.hero.chip2", "Bandeau — 2", 40),
      t("home.hero.chip3", "Bandeau — 3", 40),
      t("home.hero.chip4", "Bandeau — 4", 40),
    ],
  },
  {
    id: "care",
    page: "Accueil",
    title: "Les univers (catégories)",
    description: "Les photos de chaque univers se changent dans Catégories.",
    fields: [
      t("home.care.eyebrow", "Petit titre", 80),
      t("home.care.title", "Titre", 80),
      t("home.care.titleAccent", "Fin du titre (manuscrite)", 80),
      area("home.care.intro", "Texte", 300),
      t("home.care.link", "Lien vers le catalogue", 50),
    ],
  },
  {
    id: "experience",
    page: "Accueil",
    title: "L’esprit MONÉA",
    fields: [
      img("home.experience.image", "Photo"),
      t("home.experience.note", "Note sur la photo", 60),
      t("home.experience.noteAccent", "Note — suite (italique)", 60),
      t("home.experience.eyebrow", "Petit titre", 80),
      t("home.experience.title", "Titre", 80),
      t("home.experience.titleAccent", "Fin du titre (manuscrite)", 80),
      area("home.experience.paragraph1", "Paragraphe 1", 600),
      area("home.experience.paragraph2", "Paragraphe 2", 600, "« {ville} » est remplacé par la ville des paramètres."),
      t("home.experience.signature", "Signature", 60),
      t("home.experience.link", "Lien", 50),
    ],
  },
  {
    id: "favorites",
    page: "Accueil",
    title: "Les petites attentions",
    description: "Les 5 premières prestations du catalogue s’affichent à côté.",
    fields: [
      t("home.favorites.eyebrow", "Petit titre", 80),
      t("home.favorites.title", "Titre", 80),
      t("home.favorites.titleAccent", "Fin du titre (manuscrite)", 80),
      area("home.favorites.note", "Texte", 300),
      img("home.favorites.image", "Photo"),
      t("home.favorites.caption", "Légende de la photo", 60),
    ],
  },
  {
    id: "gifts",
    page: "Accueil",
    title: "Le plaisir d’offrir",
    fields: [
      t("home.gifts.eyebrow", "Petit titre", 80),
      t("home.gifts.title", "Titre", 80),
      t("home.gifts.titleAccent", "Fin du titre (manuscrite)", 80),
      area("home.gifts.text", "Texte", 400),
      t("home.gifts.link", "Lien", 60),
    ],
  },
  {
    id: "closing",
    page: "Accueil",
    title: "Invitation finale",
    fields: [
      t("home.closing.eyebrow", "Petit titre", 80),
      t("home.closing.title", "Titre", 80),
      t("home.closing.titleAccent", "Fin du titre (italique)", 60),
      t("home.closing.cta", "Bouton", 60),
      t("home.closing.help", "Mention sous le bouton", 100),
    ],
  },
  {
    id: "prestations",
    page: "Prestations",
    title: "Introduction du catalogue",
    fields: [
      t("prestations.eyebrow", "Petit titre", 80),
      t("prestations.title", "Titre", 100),
      area("prestations.intro", "Texte", 400),
    ],
  },
  {
    id: "contact",
    page: "Contact",
    title: "Page contact",
    fields: [
      t("contact.eyebrow", "Petit titre", 80),
      t("contact.title", "Titre", 100),
      area("contact.intro", "Texte", 400),
      img("contact.image", "Photo"),
    ],
  },
  {
    id: "giftcards",
    page: "Cartes cadeaux",
    title: "Page cartes cadeaux",
    fields: [
      t("giftcards.eyebrow", "Petit titre", 80),
      t("giftcards.title", "Titre", 100),
      area("giftcards.intro", "Texte d’introduction", 400),
      t("giftcards.panelTitle", "Encadré — titre", 80),
      t("giftcards.panelAccent", "Encadré — suite (italique)", 80),
      area("giftcards.panelText", "Encadré — texte", 400),
      t("giftcards.button", "Bouton", 50),
    ],
  },
];

export const contentDefaults: Record<string, string> = {
  "home.hero.eyebrow": "MONÉA · INSTITUT DE BEAUTÉ",
  "home.hero.title": "Prenez du temps,",
  "home.hero.titleAccent": "rien que pour vous.",
  "home.hero.description":
    "Un instant de calme. Des gestes attentionnés.\nUne parenthèse de beauté, dans un univers doux et naturel.",
  "home.hero.ctaPrimary": "Réserver mon rendez-vous",
  "home.hero.ctaSecondary": "Explorer les prestations",
  "home.hero.location": "Votre parenthèse beauté à {ville}",
  "home.hero.image": "/images/spa/rituel-naturel.webp",
  "home.hero.inset": editorial.portrait,
  "home.hero.insetCaption": "L’art de prendre soin.",
  "home.hero.seal": "Beauté & douceur",
  "home.hero.chip1": "Beauté du regard",
  "home.hero.chip2": "Ongles & jolis détails",
  "home.hero.chip3": "Soins & bien-être",
  "home.hero.chip4": "Une attention pour vous",

  "home.care.eyebrow": "LES PARENTHÈSES MONÉA",
  "home.care.title": "À chaque envie,",
  "home.care.titleAccent": "son moment de douceur.",
  "home.care.intro": "Un regard, un geste, une attention.\nExplorez les univers de votre beauté.",
  "home.care.link": "Tout le catalogue",

  "home.experience.image": "/images/spa/rituel-naturel.webp",
  "home.experience.note": "De la douceur,",
  "home.experience.noteAccent": "dans chaque détail.",
  "home.experience.eyebrow": "L’ESPRIT MONÉA",
  "home.experience.title": "Le temps ralentit.",
  "home.experience.titleAccent": "Vous vous retrouvez.",
  "home.experience.paragraph1":
    "Fermer les yeux. Ralentir un peu. S’accorder cette attention que l’on garde trop souvent pour plus tard.",
  "home.experience.paragraph2":
    "À {ville}, la beauté se vit avec douceur, dans les gestes comme dans les détails. Un univers inspiré des matières naturelles et de la lumière, pensé pour vous laisser la place d’être vous.",
  "home.experience.signature": "Avec douceur, Monica",
  "home.experience.link": "Faisons connaissance",

  "home.favorites.eyebrow": "LES PETITES ATTENTIONS",
  "home.favorites.title": "L’élégance se cache",
  "home.favorites.titleAccent": "dans les détails.",
  "home.favorites.note": "Cils, sourcils, ongles…\nCommencez par ce qui vous fait envie.",
  "home.favorites.image": editorial.regard,
  "home.favorites.caption": "Un regard, tout simplement.",

  "home.gifts.eyebrow": "LE PLAISIR D’OFFRIR",
  "home.gifts.title": "Un peu de temps.",
  "home.gifts.titleAccent": "Beaucoup d’attention.",
  "home.gifts.text":
    "Offrir une pause, un soin, un moment rien qu’à elle.\nLes plus beaux cadeaux sont parfois les plus doux.",
  "home.gifts.link": "Découvrir les cartes cadeaux",

  "home.closing.eyebrow": "VOTRE PROCHAINE PARENTHÈSE",
  "home.closing.title": "Et si ce moment était",
  "home.closing.titleAccent": "pour vous ?",
  "home.closing.cta": "Choisir ma parenthèse beauté",
  "home.closing.help": "Sans compte cliente · Selon les disponibilités",

  "prestations.eyebrow": "LE CATALOGUE",
  "prestations.title": "À chaque envie, sa parenthèse.",
  "prestations.intro": "Découvrez nos univers de beauté, nos prestations et leurs tarifs.",

  "contact.eyebrow": "FAISONS CONNAISSANCE",
  "contact.title": "Un petit mot, une envie ?",
  "contact.intro": "Une question sur une prestation ? Écrivez à MONÉA.",
  "contact.image": "/images/spa/rituel-naturel.webp",

  "giftcards.eyebrow": "LE PLAISIR D’OFFRIR",
  "giftcards.title": "Une attention qui fait du bien.",
  "giftcards.intro": "Offrir du temps pour soi. Une attention pour les personnes que vous aimez.",
  "giftcards.panelTitle": "Les belles attentions",
  "giftcards.panelAccent": "à partager.",
  "giftcards.panelText": "Pour connaître les modalités des cartes cadeaux, contactez MONÉA.",
  "giftcards.button": "Nous contacter",
};

export const contentFields = new Map(
  contentSections.flatMap((s) => s.fields.map((f) => [f.key, f] as const)),
);

/** Images acceptées : fichiers du site ou photos importées depuis l'admin. */
export const CONTENT_IMAGE = /^\/(?:assets|images)\/[\w./-]+\.(?:svg|png|jpe?g|webp)$/;

export type SiteContent = ((key: string) => string) & {
  values: Record<string, string>;
};

/** Fusionne les valeurs enregistrées avec les valeurs par défaut. */
export function resolveSiteContent(
  saved: unknown,
  settings: { city?: string; slogan?: string; heroImage?: string } = {},
): SiteContent {
  const stored =
    saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const values: Record<string, string> = { ...contentDefaults };
  // Compatibilité : slogan personnalisé ou photo de bannière déjà réglés dans Paramètres.
  if (settings.slogan && settings.slogan !== "Prenez du temps pour vous.") {
    values["home.hero.title"] = settings.slogan;
    values["home.hero.titleAccent"] = "";
  }
  if (settings.heroImage && CONTENT_IMAGE.test(settings.heroImage) && !settings.heroImage.includes("reference-flyer"))
    values["home.hero.image"] = settings.heroImage;
  for (const [key, field] of contentFields) {
    const value = stored[key];
    if (typeof value !== "string") continue;
    if (field.kind === "image") {
      if (CONTENT_IMAGE.test(value)) values[key] = value;
    } else values[key] = value.slice(0, field.max ?? 600);
  }
  const city = settings.city || "";
  const get = ((key: string) => (values[key] ?? "").replaceAll("{ville}", city)) as SiteContent;
  get.values = values;
  return get;
}
