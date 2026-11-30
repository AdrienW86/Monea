import { NextResponse, after } from "next/server";
import { z } from "zod";
import {
  headerValue,
  matchRecipient,
  messageIds,
  normalizeAddresses,
  parseFrom,
  plainBody,
  recipientDiagnostics,
  verifyResendSignature,
} from "@/lib/mail/inbound";
import { acceptedRecipients, ownSenders, receivingConfigured } from "@/lib/mail/config";
import { sanitizeEmailHtml } from "@/lib/mail/html";
import { matchThread, storeInbound, storeInboundAttachments } from "@/lib/mail/store.server";
import { notifyAdminLater } from "@/lib/push/notify.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const receivedSchema = z.object({
  type: z.string(),
  data: z
    .object({
      email_id: z.string().min(1).max(200),
      message_id: z.string().optional().nullable(),
      from: z.string().max(500),
      to: z.array(z.string()).default([]),
      received_for: z.array(z.string()).optional(),
      cc: z.array(z.string()).optional(),
      subject: z.string().optional().nullable(),
      attachments: z.array(z.unknown()).optional(),
      created_at: z.string().optional(),
    })
    .optional(),
});

type ReceivedEmail = {
  attachments?: unknown[] | null;
  text?: string | null;
  html?: string | null;
  headers?: Record<string, unknown> | null;
  message_id?: string | null;
};

/**
 * Webhook Resend « email.received », signé (Svix).
 * Aucun e-mail n'est envoyé automatiquement à la réception ; le HTML reçu est
 * nettoyé et ne s'affiche que dans une iframe sandbox de l'administration.
 */
export async function POST(request: Request) {
  if (!receivingConfigured())
    return NextResponse.json({ error: "inbound not configured" }, { status: 503 });
  const secret = process.env.RESEND_INBOUND_WEBHOOK_SECRET!.trim();
  const key = process.env.RESEND_API_KEY!.trim();

  if (Number(request.headers.get("content-length") ?? 0) > 65536)
    return NextResponse.json({ error: "payload too large" }, { status: 413 });
  const raw = await request.text();
  if (raw.length > 65536) return NextResponse.json({ error: "payload too large" }, { status: 413 });

  const verified = verifyResendSignature(
    raw,
    {
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    },
    secret,
  );
  if (!verified) return NextResponse.json({ error: "invalid signature" }, { status: 401 });

  let event: z.infer<typeof receivedSchema>;
  try {
    const parsed = receivedSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return NextResponse.json({ error: "invalid payload" }, { status: 400 });
    event = parsed.data;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (event.type !== "email.received" || !event.data)
    return NextResponse.json({ ok: true, ignored: true });

  const info = event.data;
  const fields = {
    to: normalizeAddresses(info.to),
    received_for: normalizeAddresses(info.received_for ?? []),
    cc: normalizeAddresses(info.cc ?? []),
  };
  const recipient = matchRecipient(
    [...fields.received_for, ...fields.to, ...fields.cc],
    acceptedRecipients(),
  );
  if (!recipient) {
    console.warn("[inbound] ignoré", JSON.stringify({ reason: "recipient_not_accepted", ...recipientDiagnostics(fields) }));
    return NextResponse.json({ ok: true, ignored: true });
  }
  const from = parseFrom(info.from);
  if (!from || ownSenders().has(from.email)) {
    console.info("[inbound] ignoré", JSON.stringify({ reason: from ? "own_sender" : "invalid_sender" }));
    return NextResponse.json({ ok: true, ignored: true });
  }

  try {
    // L'événement ne contient que les métadonnées : le contenu est lu à part.
    const res = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(info.email_id)}`,
      {
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      },
    );
    if (!res.ok) {
      console.error(
        "[inbound] API Resend indisponible",
        JSON.stringify({
          status: res.status,
          hint: res.status === 401 || res.status === 403 ? "api_key_needs_full_access" : undefined,
        }),
      );
      return NextResponse.json({ error: "receiving api unavailable" }, { status: 502 });
    }
    const received = (await res.json()) as ReceivedEmail;
    const headers = received.headers ?? null;
    const inReplyTo = headerValue(headers, "in-reply-to").slice(0, 500);
    const referencesHeader = headerValue(headers, "references").slice(0, 1500);
    const references = messageIds(`${inReplyTo} ${referencesHeader}`);
    const subject = plainBody(info.subject ?? "").replace(/\n/g, " ").slice(0, 250);
    const rfc = plainBody(info.message_id ?? received.message_id ?? "").slice(0, 500);
    const headerFrom = parseFrom(headerValue(headers, "from"));
    const senderName = headerFrom?.email === from.email ? headerFrom.name : from.name;
    const receivedAt =
      info.created_at && Number.isFinite(Date.parse(info.created_at))
        ? new Date(info.created_at).toISOString()
        : new Date().toISOString();
    const attachmentCount = Math.min(
      Math.max(info.attachments?.length ?? 0, received.attachments?.length ?? 0),
      200,
    );
    const threadId = await matchThread(from.email, subject, references);
    const stored = await storeInbound({
      resendEmailId: info.email_id,
      threadId,
      fromEmail: from.email,
      fromName: senderName,
      toEmail: recipient,
      subject,
      body: plainBody(received.text) || "(E-mail sans version texte.)",
      bodyHtml: sanitizeEmailHtml(received.html),
      rfcMessageId: rfc || null,
      inReplyTo: inReplyTo || null,
      referencesHeader: referencesHeader || null,
      attachmentCount,
      receivedAt,
    });
    if (stored.duplicate) return NextResponse.json({ ok: true, duplicate: true });
    console.info("[inbound] message enregistré", JSON.stringify({ linked: stored.linked, attachments: attachmentCount }));
    notifyAdminLater({
      title: `${stored.linked ? "Réponse de" : "Nouvel e-mail de"} ${senderName || from.email}`,
      body: subject || "(sans objet)",
      url: `/admin/messages?id=${stored.threadId}`,
      tag: `mail:${stored.threadId}`,
    });
    if (attachmentCount > 0) {
      after(async () => {
        try {
          const report = await storeInboundAttachments(stored.messageId, info.email_id);
          console.info("[inbound] pièces jointes", JSON.stringify(report));
        } catch (error) {
          console.error("[inbound] pièces jointes en échec", error instanceof Error ? error.name : "Error");
        }
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[inbound] traitement impossible", error instanceof Error ? error.name : "Error");
    // Non-2xx : Resend rejoue le webhook ; l'index unique évite les doublons.
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
