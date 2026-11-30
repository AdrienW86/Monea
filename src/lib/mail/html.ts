/**
 * Nettoyage du HTML d'un e-mail reçu (source non fiable), sans dépendance.
 *
 * Liste blanche des balises de mise en forme courantes des e-mails. Aucun
 * script, formulaire, iframe, objet, média ni attribut d'événement ; liens
 * http(s)/mailto/tel uniquement. Les images `cid:` (pièces intégrées) sont
 * marquées `data-cid` pour être affichées depuis le stockage privé.
 *
 * Ce nettoyage n'est qu'une première barrière : le rendu se fait TOUJOURS dans
 * une iframe `sandbox` sans scripts, avec une CSP qui bloque toute ressource
 * distante (voir `buildEmailSrcdoc`).
 */

export const EMAIL_HTML_MAX = 300_000;

const ALLOWED_TAGS = new Set([
  "a", "abbr", "b", "blockquote", "br", "caption", "center", "cite", "code",
  "col", "colgroup", "dd", "del", "div", "dl", "dt", "em", "font", "h1", "h2",
  "h3", "h4", "h5", "h6", "hr", "i", "img", "ins", "li", "mark", "ol", "p",
  "pre", "q", "s", "small", "span", "strike", "strong", "sub", "sup", "table",
  "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul",
]);
const VOID_TAGS = new Set(["br", "hr", "img", "col"]);
const GLOBAL_ATTRS = new Set([
  "style", "class", "align", "valign", "dir", "lang", "title", "width",
  "height", "bgcolor",
]);
const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "name"]),
  img: new Set(["src", "alt", "border"]),
  table: new Set(["border", "cellpadding", "cellspacing", "role"]),
  td: new Set(["colspan", "rowspan", "nowrap"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  col: new Set(["span"]),
  font: new Set(["color", "face", "size"]),
  blockquote: new Set(["type", "cite"]),
  div: new Set(["id"]),
};
/** Éléments supprimés AVEC leur contenu. */
const DROP_WITH_CONTENT =
  /<(script|iframe|object|embed|noscript|template|svg|math|title|textarea|select|audio|video|canvas|applet|frameset|xml|button)\b[\s\S]*?<\/\1\s*>/gi;

const escapeAttr = (value: string) =>
  value
    .replace(/&(?![a-zA-Z]{2,10};|#\d{1,7};|#x[0-9a-fA-F]{1,6};)/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** Décode les entités utiles pour contrôler un schéma d'URL (« jav&#x61;script: »). */
function decodeForCheck(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) =>
      String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)),
    )
    .replace(/&#(\d+);?/g, (_, d) =>
      String.fromCodePoint(Math.min(Number(d), 0x10ffff)),
    )
    .replace(/&colon;/gi, ":")
    .replace(/&tab;|&newline;/gi, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000- \u007f-\u009f]/g, "")
    .toLowerCase();
}

function cleanCss(css: string): string {
  return css
    .replace(/<\/?style/gi, "")
    .replace(/@import[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "(")
    .replace(/javascript\s*:/gi, "")
    .replace(/behavior\s*:/gi, "")
    .replace(/-moz-binding\s*:/gi, "");
}

function parseAttributes(raw: string): Array<[string, string]> {
  const attrs: Array<[string, string]> = [];
  const re =
    /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) && attrs.length < 40) {
    attrs.push([m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? ""]);
  }
  return attrs;
}

function cleanTag(tag: string, closing: boolean, rawAttrs: string): string {
  if (!ALLOWED_TAGS.has(tag)) return "";
  if (closing) return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
  const out: Array<[string, string]> = [];
  for (const [name, value] of parseAttributes(rawAttrs)) {
    if (name.startsWith("on")) continue;
    if (!GLOBAL_ATTRS.has(name) && !TAG_ATTRS[tag]?.has(name)) continue;
    if (name === "style") {
      out.push([name, cleanCss(value)]);
      continue;
    }
    if (tag === "a" && name === "href") {
      const check = decodeForCheck(value);
      if (!/^(https?:|mailto:|tel:)/.test(check)) continue;
      out.push(["href", value]);
      continue;
    }
    if (tag === "img" && name === "src") {
      const check = decodeForCheck(value);
      if (check.startsWith("cid:")) {
        const cid =
          value
            .slice(4)
            .replace(/^<|>$/g, "")
            .replace(/[^A-Za-z0-9._@$-]/g, "")
            .slice(0, 200) || "1";
        out.push(["data-cid", cid]);
      } else if (/^(https:|data:image\/(png|jpe?g|gif|webp);)/.test(check)) {
        out.push(["src", value]);
      }
      continue;
    }
    if (tag === "div" && name === "id") {
      if (value === "divRplyFwdMsg" || value === "appendonsend")
        out.push([name, value]);
      continue;
    }
    out.push([name, value]);
  }
  if (tag === "a" && out.some(([n]) => n === "href"))
    out.push(["target", "_blank"], ["rel", "noopener noreferrer"]);
  if (tag === "img" && !out.some(([n]) => n === "alt"))
    out.push(["alt", out.some(([n]) => n === "data-cid") ? "[image intégrée]" : ""]);
  const attrs = out.map(([n, v]) => ` ${n}="${escapeAttr(v)}"`).join("");
  return `<${tag}${attrs}>`;
}

export function sanitizeEmailHtml(html: unknown): string | null {
  if (typeof html !== "string" || !html.trim()) return null;
  let input = html.length > EMAIL_HTML_MAX * 2 ? html.slice(0, EMAIL_HTML_MAX * 2) : html;
  input = input
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")
    .replace(/<![^>]*>/g, "")
    .replace(/<\?[\s\S]*?\?>/g, "");
  // Plusieurs passes : un élément interdit peut en contenir un autre.
  for (let i = 0; i < 3; i++) input = input.replace(DROP_WITH_CONTENT, "");

  // Feuilles de style des e-mails : conservées (aucune exécution possible).
  const styles: string[] = [];
  input = input.replace(
    /<style\b[^>]*>([\s\S]*?)(<\/style\s*>|$)/gi,
    (_, css: string) => {
      styles.push(`<style>${cleanCss(css)}</style>`);
      return `\u0001${styles.length - 1}\u0001`;
    },
  );

  const token =
    /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/g;
  let result = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = token.exec(input))) {
    result += input.slice(last, m.index).replace(/</g, "&lt;").replace(/>/g, "&gt;");
    result += cleanTag(m[2].toLowerCase(), m[1] === "/", m[3] || "");
    last = token.lastIndex;
  }
  result += input.slice(last).replace(/</g, "&lt;").replace(/>/g, "&gt;");
  result = result.replace(/\u0001(\d+)\u0001/g, (_, i) => styles[Number(i)] ?? "");
  // eslint-disable-next-line no-control-regex
  result = result.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  if (!result.trim()) return null;
  return result.length > EMAIL_HTML_MAX ? null : result;
}

/** Ajoute la source des images intégrées (cid:) à partir des pièces stockées. */
export function withInlineImages(
  html: string,
  urls: ReadonlyMap<string, string>,
): string {
  if (!urls.size) return html;
  return html.replace(
    /<img\b([^>]*?)\bdata-cid="([^"]*)"([^>]*)>/g,
    (tag, before: string, cid: string, after: string) => {
      const url = urls.get(cid);
      if (!url || /\bsrc=/.test(before + after)) return tag;
      return `<img src="${escapeAttr(url)}"${before}data-cid="${cid}"${after}>`;
    },
  );
}

/**
 * Document autonome pour une iframe `sandbox` (sans `allow-scripts`).
 * CSP : rien ne se charge par défaut ; images distantes seulement à la demande.
 * L'historique cité est replié, dépliable sans JavaScript.
 */
const QUOTE_HINT =
  /gmail_quote|<blockquote|divRplyFwdMsg|moz-cite-prefix|yahoo_quoted|appendonsend/i;
const QUOTE_SELECTORS = [
  ".gmail_quote", ".gmail_extra", 'blockquote[type="cite"]', ".yahoo_quoted",
  "#divRplyFwdMsg", "#divRplyFwdMsg ~ *", "#appendonsend ~ *",
  ".moz-cite-prefix", ".moz-cite-prefix ~ blockquote",
];

export function buildEmailSrcdoc(
  html: string,
  options: { allowRemoteImages?: boolean; inlineImageBase?: string } = {},
): string {
  const base =
    options.inlineImageBase &&
    /^https?:\/\/[A-Za-z0-9.:-]+\/api\/admin\/mailbox\/attachments\/$/.test(
      options.inlineImageBase,
    )
      ? ` ${options.inlineImageBase}`
      : "";
  const img = options.allowRemoteImages ? `data: https:${base}` : `data:${base}`;
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src ${img}; font-src data:; form-action 'none'; base-uri 'none'`;
  const collapse = QUOTE_HINT.test(html);
  const hidden = QUOTE_SELECTORS.map(
    (s) => `#mq:not(:checked) ~ .mail ${s}`,
  ).join(",\n");
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<base target="_blank">
<style>
html,body{margin:0;padding:0;background:#fff}
body{padding:14px;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#2a221e;overflow-wrap:anywhere}
.mail img{max-width:100%;height:auto}
.mail img[data-cid]:not([src]){display:inline-block;padding:4px 8px;border:1px dashed #c9b8ad;color:#7a6a60;font-size:12px}
.mail table{max-width:100%}
#mq{position:absolute;opacity:0;pointer-events:none}
.mq-toggle{display:inline-block;margin-top:8px;padding:0 8px;border-radius:8px;background:#f1e6de;color:#5b4a40;font:bold 14px/20px Arial,sans-serif;letter-spacing:2px;cursor:pointer}
#mq:checked ~ .mq-toggle{display:none}
${collapse ? `${hidden}{display:none!important}` : ""}
</style></head><body>${collapse ? '<input type="checkbox" id="mq" aria-label="Afficher l\'historique">' : ""}<div class="mail">${html}</div>${collapse ? '<label for="mq" class="mq-toggle" title="Afficher l\'historique">•••</label>' : ""}</body></html>`;
}

export function hasExternalImages(html: string): boolean {
  return /<img\b[^>]*\bsrc\s*=\s*["']?https:|url\(\s*["']?https:/i.test(html);
}
