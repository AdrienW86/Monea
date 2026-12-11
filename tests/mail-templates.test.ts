import { it, expect } from "vitest";
import {
  bookingConfirmationEmail,
  bookingNotificationEmail,
  contactAcknowledgementEmail,
  contactFormEmail,
  conversationEmail,
  mailPalette,
  splitQuoted,
} from "@/lib/mail/templates";
import { quoteForReply } from "@/lib/mail/inbound";

const form = {
  firstName: "Léa <b>",
  email: "lea@example.invalid",
  phone: "0600000000",
  subject: "Rehaussement de cils",
  message: "Bonjour,\nAvez-vous un créneau samedi ?",
  receivedAt: "2026-12-11T10:00:00Z",
};
const booking = {
  reference: "AB12CD34",
  service: "Rehaussement de cils",
  when: "12/12/2026 10:00",
  firstName: "Léa",
  lastName: "Martin",
  email: "lea@example.invalid",
  phone: "0600000000",
};

it("chaque modèle utilise la charte du site et une version texte", () => {
  for (const mail of [
    conversationEmail({ subject: "Bonjour", body: "Un message" }),
    conversationEmail({ subject: "Re: Bonjour", body: "Réponse", reply: true }),
    contactFormEmail(form),
    contactAcknowledgementEmail(form),
    bookingNotificationEmail(booking),
    bookingConfirmationEmail(booking),
  ]) {
    expect(mail.html).toMatch(/^<!DOCTYPE html>/);
    expect(mail.html).toContain(mailPalette.band);
    expect(mail.html).toContain(mailPalette.card);
    expect(mail.html).toContain("/email/monea-monogram.png");
    expect(mail.text.length).toBeGreaterThan(5);
    expect(mail.subject).not.toMatch(/[\r\n]/);
  }
});

it("échappe le contenu saisi par les visiteurs", () => {
  const mail = contactFormEmail({ ...form, message: "<script>alert(1)</script>" });
  expect(mail.html).not.toContain("<script>");
  expect(mail.html).toContain("&lt;script&gt;");
  expect(mail.html).toContain("Léa &lt;b&gt;");
});

it("met en forme le message cité d'une réponse", () => {
  const body = `Merci, c'est noté.${quoteForReply("Bonjour\nÀ samedi", "Léa", "Le 11 décembre 2026")}`;
  expect(splitQuoted(body)).toEqual({
    main: "Merci, c'est noté.",
    caption: "Le 11 décembre 2026, Léa a écrit :",
    quoted: "Bonjour\nÀ samedi",
  });
  const mail = conversationEmail({ subject: "Re: Rendez-vous", body, reply: true });
  expect(mail.html).toContain("Réponse à votre message");
  expect(mail.html).not.toContain("&gt; Bonjour");
  expect(mail.text).toContain("> Bonjour");
});

it("la confirmation de réservation reprend le récapitulatif", () => {
  const mail = bookingConfirmationEmail(booking);
  expect(mail.subject).toBe("MONÉA · Votre rendez-vous est confirmé");
  for (const v of ["Rehaussement de cils", "12/12/2026 10:00", "AB12CD34"]) {
    expect(mail.html).toContain(v);
    expect(mail.text).toContain(v);
  }
});
