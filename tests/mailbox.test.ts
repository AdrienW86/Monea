import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { sanitizeEmailHtml, buildEmailSrcdoc } from "@/lib/mail/html";
import { isReplySubject, parseFrom, verifyResendSignature } from "@/lib/mail/inbound";
import { validateOutgoing } from "@/lib/mail/attachments";
import { contentDefaults, resolveSiteContent } from "@/config/site-content";

describe("messagerie", () => {
  it("retire scripts, événements et liens javascript du HTML reçu", () => {
    const html = sanitizeEmailHtml(
      '<p onclick="x()">Bonjour</p><script>alert(1)</script><a href="jav&#x61;script:alert(1)">a</a><img src="cid:logo@1"><iframe src="https://x"></iframe>',
    )!;
    expect(html).toContain("<p>Bonjour</p>");
    expect(html).not.toMatch(/script|onclick|iframe/i);
    expect(html).toContain('data-cid="logo@1"');
  });
  it("le rendu bloque toute ressource distante par défaut", () => {
    expect(buildEmailSrcdoc("<p>x</p>")).toContain("img-src data:;");
  });
  it("vérifie la signature Svix de Resend", () => {
    const secret = "whsec_" + Buffer.from("0123456789abcdef0123").toString("base64");
    const now = Date.now();
    const ts = String(Math.floor(now / 1000));
    const body = '{"type":"email.received"}';
    const sig = createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
      .update(`msg_1.${ts}.${body}`)
      .digest("base64");
    const headers = { id: "msg_1", timestamp: ts, signature: `v1,${sig}` };
    expect(verifyResendSignature(body, headers, secret, now)).toBe(true);
    expect(verifyResendSignature(body + " ", headers, secret, now)).toBe(false);
    expect(verifyResendSignature(body, headers, secret, now + 600_000)).toBe(false);
  });
  it("analyse l'expéditeur et les objets de réponse", () => {
    expect(parseFrom('"Léa M." <Lea@Example.fr>')).toEqual({ email: "lea@example.fr", name: "Léa M." });
    expect(parseFrom("pas une adresse")).toBeNull();
    expect(isReplySubject("RE : Re: Rendez-vous")).toBe(true);
  });
  it("refuse les pièces jointes exécutables", () => {
    expect(validateOutgoing([{ name: "virus.exe", size: 10 }])).toMatch(/exécutables/);
    expect(validateOutgoing([{ name: "devis.pdf", size: 10 }])).toBeNull();
  });
});

describe("contenus du site", () => {
  it("garde le site d'origine sans modification et remplace {ville}", () => {
    const c = resolveSiteContent(undefined, { city: "Perpignan" });
    expect(c("home.hero.title")).toBe(contentDefaults["home.hero.title"]);
    expect(c("home.hero.location")).toBe("Votre parenthèse beauté à Perpignan");
  });
  it("applique les valeurs enregistrées et ignore les photos invalides", () => {
    const c = resolveSiteContent({
      "home.hero.title": "Bienvenue",
      "home.hero.image": "https://evil.example/x.png",
      inconnu: "x",
    });
    expect(c("home.hero.title")).toBe("Bienvenue");
    expect(c("home.hero.image")).toBe(contentDefaults["home.hero.image"]);
    expect(c.values.inconnu).toBeUndefined();
  });
});
