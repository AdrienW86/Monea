import "server-only";
import { after } from "next/server";
import { isLocalProvider } from "@/lib/data/provider";
import { db } from "@/lib/db/server";
import { integrationStatus } from "@/lib/db/queries";
import { localDate } from "@/lib/booking/time";
import { contactAddress } from "@/lib/mail/config";
import { isPlainEmail } from "@/lib/mail/inbound";
import {
  bookingConfirmationEmail,
  bookingNotificationEmail,
  contactAcknowledgementEmail,
  contactFormEmail,
  type RenderedEmail,
} from "@/lib/mail/templates";
export { escapeHtml } from "@/lib/mail/templates";

function sendTransactional(
  to: string,
  mail: RenderedEmail,
  replyTo: string | undefined,
  idempotencyKey: string,
) {
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject: mail.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
      text: mail.text,
      html: mail.html,
      tags: [{ name: "source", value: "notifications" }],
    }),
    signal: AbortSignal.timeout(15000),
  });
}
export async function processOutbox() {
  if (isLocalProvider()) return 0;
  const client = db();
  const claimed = await client.rpc("claim_notifications");
  if (claimed.error) throw Error("File indisponible");
  let processed = 0;
  for (const job of claimed.data || []) {
    const configured = integrationStatus();
    if (
      !configured["Envois externes autorisés"] ||
      !configured[job.transport === "whatsapp" ? "WhatsApp" : "Email"]
    ) {
      await client
        .from("notification_outbox")
        .update({
          status: "unconfigured",
          last_error: "Transport non configuré ou envois externes désactivés.",
        })
        .eq("id", job.id);
      continue;
    }
    try {
      let primary: RenderedEmail | null = null;
      let secondary: RenderedEmail | null = null;
      let to = process.env.ADMIN_EMAIL?.trim() || "";
      let replyTo: string | undefined;
      let secondaryTo = "";
      let secondaryReplyTo: string | undefined;
      let parameters: string[] = [];
      if (job.booking_id) {
        const result = await client
          .from("bookings")
          .select(
            "id,service_name,status,clients(first_name,last_name,email,phone),time_allocations(start_at)",
          )
          .eq("id", job.booking_id)
          .single();
        if (result.error || result.data.status !== "confirmed")
          throw Error("Réservation non confirmée");
        const b = result.data;
        const c = b.clients as unknown as {
          first_name: string;
          last_name?: string | null;
          email: string;
          phone?: string | null;
        };
        const t = b.time_allocations as unknown as { start_at: string };
        parameters = [
          b.id.slice(0, 8).toUpperCase(),
          b.service_name,
          localDate(t.start_at),
          c.first_name,
        ];
        if (job.transport === "email") {
          const booking = {
            reference: parameters[0],
            service: b.service_name,
            when: parameters[2],
            firstName: c.first_name,
            lastName: c.last_name,
            email: c.email,
            phone: c.phone,
          };
          // Confirmation à la cliente, puis copie à l'institut (sans bloquer).
          to = c.email;
          replyTo = contactAddress();
          primary = bookingConfirmationEmail(booking);
          secondary = bookingNotificationEmail(booking);
          secondaryTo = process.env.ADMIN_EMAIL?.trim() || "";
          secondaryReplyTo = isPlainEmail(c.email) ? c.email : undefined;
        }
      } else {
        const { data: c, error } = await client
          .from("contact_messages")
          .select("first_name,email,phone,subject,message,created_at")
          .eq("id", job.contact_id)
          .single();
        if (error) throw Error("Message absent");
        const form = {
          firstName: c.first_name,
          email: c.email,
          phone: c.phone,
          subject: c.subject,
          message: c.message,
          receivedAt: c.created_at,
        };
        if (isPlainEmail(to)) {
          // Demande transmise à l'institut, puis accusé de réception au client.
          primary = contactFormEmail(form);
          replyTo = isPlainEmail(c.email) ? c.email : undefined;
          secondary = contactAcknowledgementEmail(form);
          secondaryTo = c.email;
          secondaryReplyTo = contactAddress();
        } else {
          // Sans ADMIN_EMAIL, la demande se lit dans Admin → Messages (notification
          // push) : seul l'accusé de réception part.
          to = c.email;
          primary = contactAcknowledgementEmail(form);
          replyTo = contactAddress();
        }
      }
      let response: Response;
      if (job.transport === "whatsapp") {
        if (!/^v\d+\.\d+$/.test(process.env.META_GRAPH_API_VERSION || ""))
          throw Error("Version Graph API invalide");
        response = await fetch(
          `https://graph.facebook.com/${process.env.META_GRAPH_API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: process.env.WHATSAPP_ADMIN_TO,
              type: "template",
              template: {
                name: process.env.WHATSAPP_TEMPLATE_NAME,
                language: { code: process.env.WHATSAPP_TEMPLATE_LANG },
                components: [
                  {
                    type: "body",
                    parameters: parameters.map((text) => ({
                      type: "text",
                      text,
                    })),
                  },
                ],
              },
            }),
            signal: AbortSignal.timeout(15000),
          },
        );
      } else {
        if (!primary) throw Error("Modèle absent");
        response = await sendTransactional(to, primary, replyTo, job.idempotency_key);
      }
      if (!response.ok) {
        if (response.status === 429 || response.status >= 500) {
          await client
            .from("notification_outbox")
            .update({
              status: job.attempts >= 5 ? "failed" : "pending",
              last_error: `Fournisseur HTTP ${response.status}`,
              next_attempt_at: new Date(
                Date.now() + Math.pow(2, job.attempts) * 60000,
              ).toISOString(),
            })
            .eq("id", job.id);
          continue;
        }
        throw Error(`Fournisseur HTTP ${response.status}`);
      }
      const result = await response.json();
      if (job.transport === "email" && secondary && isPlainEmail(secondaryTo)) {
        // Envoi complémentaire : un échec est journalisé sans relancer le principal.
        await sendTransactional(secondaryTo, secondary, secondaryReplyTo, `${job.idempotency_key}-copy`)
          .then((r) => {
            if (!r.ok) console.error("[notifications] copie refusée", r.status);
          })
          .catch((e) =>
            console.error("[notifications] copie impossible", e instanceof Error ? e.name : "Error"),
          );
      }
      await client
        .from("notification_outbox")
        .update({
          status: "sent",
          provider_id: result.id || result.messages?.[0]?.id || null,
          last_error: null,
        })
        .eq("id", job.id);
      processed++;
    } catch (e) {
      const ambiguous =
        e instanceof Error &&
        (e.name === "TimeoutError" || e.name === "TypeError");
      await client
        .from("notification_outbox")
        .update({
          status: ambiguous ? "uncertain" : "failed",
          last_error: ambiguous
            ? "Résultat fournisseur incertain : vérifier avant reprise."
            : "Échec de traitement. Vérifier le fournisseur et la configuration.",
        })
        .eq("id", job.id);
    }
  }
  return processed;
}

/**
 * Traite la file juste après la réponse HTTP (formulaire, paiement), pour que
 * les e-mails partent sans attendre la tâche planifiée. Jamais bloquant.
 */
export function sendNotificationsLater() {
  if (isLocalProvider()) return;
  try {
    after(() =>
      processOutbox().catch((e) =>
        console.error("[notifications] file non traitée", e instanceof Error ? e.message : "Error"),
      ),
    );
  } catch {
    // Hors contexte de requête : la tâche planifiée prendra le relais.
  }
}
