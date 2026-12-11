import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "@/lib/db/server";
import { contactAddress } from "./config";
import {
  baseSubject,
  escapeLike,
  isPlainEmail,
  isReplySubject,
  messageIds,
  quoteForReply,
} from "./inbound";
import {
  IN_MAX_FILES,
  IN_MAX_FILE_BYTES,
  IN_MAX_TOTAL_BYTES,
  MAIL_ATTACHMENT_BUCKET,
  OUT_PATH,
  safeFilename,
  storageKeyName,
  validateOutgoing,
} from "./attachments";
import { lookupSentMessageId, sendEmail, sendFailureMessage } from "./send";
import { conversationEmail } from "./templates";

type Db = SupabaseClient;

export type ThreadStatus = "new" | "read" | "archived";
export type MailThread = {
  id: string;
  origin: "form" | "email" | "outbound";
  contact_message_id: string | null;
  contact_email: string;
  contact_name: string;
  subject: string;
  status: ThreadStatus;
  last_message_at: string;
  created_at: string;
  preview?: string;
  message_count?: number;
  has_attachments?: boolean;
};
export type MailAttachment = {
  id: string;
  message_id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  content_id: string | null;
  is_inline: boolean;
};
export type MailMessage = {
  id: string;
  thread_id: string;
  direction: "in" | "out";
  from_email: string;
  from_name: string;
  to_email: string;
  subject: string;
  body: string;
  body_html: string | null;
  status: "received" | "pending" | "accepted" | "failed";
  failure_reason: string | null;
  attachment_count: number;
  rfc_message_id: string | null;
  created_at: string;
  attachments: MailAttachment[];
};
export type OutgoingAttachment = {
  path: string;
  filename: string;
  size: number;
  contentType: string;
};

const must = <T>(result: { data: T; error: { code?: string; message?: string } | null }): T => {
  if (result.error) {
    console.error("[mailbox] requête refusée", result.error.code ?? "error");
    throw new Error("La messagerie est indisponible. Vérifiez que la migration Supabase est appliquée.");
  }
  return result.data;
};

const PAGE = 30;

/* ------------------------------------------------------------------ lecture */

export async function listThreads(options: {
  folder: "inbox" | "archived" | "sent";
  search?: string;
  page?: number;
}) {
  const client = db();
  const page = Math.max(0, Math.min(options.page ?? 0, 500));
  let query = client
    .from("mail_threads")
    .select("*", { count: "exact" })
    .order("last_message_at", { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE - 1);
  if (options.folder === "archived") query = query.eq("status", "archived");
  else if (options.folder === "sent") query = query.eq("origin", "outbound").neq("status", "archived");
  else query = query.neq("status", "archived");
  const search = options.search?.trim().slice(0, 80);
  if (search) {
    const like = `%${escapeLike(search).replace(/[(),]/g, " ")}%`;
    query = query.or(`contact_email.ilike.${like},contact_name.ilike.${like},subject.ilike.${like}`);
  }
  const result = await query;
  const threads = must(result) as MailThread[];
  const ids = threads.map((t) => t.id);
  if (ids.length) {
    const messages = must(
      await client
        .from("mail_messages")
        .select("thread_id, body, created_at, attachment_count, direction")
        .in("thread_id", ids)
        .order("created_at", { ascending: false })
        .limit(600),
    ) as Array<{ thread_id: string; body: string; attachment_count: number }>;
    for (const t of threads) {
      const own = messages.filter((m) => m.thread_id === t.id);
      t.preview = (own[0]?.body ?? "").replace(/\s+/g, " ").slice(0, 160);
      t.message_count = own.length;
      t.has_attachments = own.some((m) => m.attachment_count > 0);
    }
  }
  return {
    threads,
    total: result.count ?? threads.length,
    page,
    pageSize: PAGE,
    unread: await unreadCount(),
  };
}

export async function unreadCount(): Promise<number> {
  const { count, error } = await db()
    .from("mail_threads")
    .select("id", { count: "exact", head: true })
    .eq("status", "new");
  return error ? 0 : count ?? 0;
}

export async function getThread(id: string) {
  const client = db();
  const thread = must(
    await client.from("mail_threads").select("*").eq("id", id).maybeSingle(),
  ) as MailThread | null;
  if (!thread) return null;
  const messages = must(
    await client
      .from("mail_messages")
      .select(
        "id, thread_id, direction, from_email, from_name, to_email, subject, body, body_html, status, failure_reason, attachment_count, rfc_message_id, created_at",
      )
      .eq("thread_id", id)
      .order("created_at", { ascending: true })
      .limit(200),
  ) as MailMessage[];
  const attachments = messages.length
    ? (must(
        await client
          .from("mail_attachments")
          .select("id, message_id, filename, content_type, size_bytes, content_id, is_inline")
          .in("message_id", messages.map((m) => m.id)),
      ) as MailAttachment[])
    : [];
  for (const message of messages)
    message.attachments = attachments.filter((a) => a.message_id === message.id);
  if (thread.status === "new") {
    must(await client.from("mail_threads").update({ status: "read" }).eq("id", id));
    thread.status = "read";
  }
  return { thread, messages };
}

/* ------------------------------------------------------------ organisation */

export async function setThreadStatus(id: string, status: ThreadStatus) {
  must(await db().from("mail_threads").update({ status }).eq("id", id));
}

/** Effacement complet (RGPD) : messages, pièces jointes et message du formulaire. */
export async function deleteThread(id: string) {
  const client = db();
  const thread = must(
    await client.from("mail_threads").select("id, contact_message_id").eq("id", id).maybeSingle(),
  ) as { id: string; contact_message_id: string | null } | null;
  if (!thread) return;
  const messageRows = must(
    await client.from("mail_messages").select("id").eq("thread_id", id),
  ) as Array<{ id: string }>;
  if (messageRows.length) {
    const files = must(
      await client
        .from("mail_attachments")
        .select("storage_path")
        .in("message_id", messageRows.map((m) => m.id)),
    ) as Array<{ storage_path: string }>;
    const paths = files.map((f) => f.storage_path);
    for (let i = 0; i < paths.length; i += 100) {
      const removed = await client.storage.from(MAIL_ATTACHMENT_BUCKET).remove(paths.slice(i, i + 100));
      if (removed.error) console.error("[mailbox] fichiers non supprimés", removed.error.message);
    }
  }
  must(await client.from("mail_threads").delete().eq("id", id));
  if (thread.contact_message_id) {
    must(
      await client
        .from("notification_outbox")
        .update({ contact_id: null, status: "failed", last_error: "Demande supprimée" })
        .eq("contact_id", thread.contact_message_id),
    );
    must(await client.from("contact_messages").delete().eq("id", thread.contact_message_id));
  }
}

/* ------------------------------------------------------------------- envoi */

async function loadOutgoing(client: Db, items: OutgoingAttachment[]) {
  const invalid = validateOutgoing(items.map((i) => ({ name: i.filename, size: i.size })));
  if (invalid) throw new Error(invalid);
  const out: Array<{ filename: string; content: string; content_type: string }> = [];
  for (const item of items) {
    if (!OUT_PATH.test(item.path)) throw new Error("Pièce jointe invalide.");
    const { data, error } = await client.storage.from(MAIL_ATTACHMENT_BUCKET).download(item.path);
    if (error || !data)
      throw new Error(`Pièce jointe introuvable : ${safeFilename(item.filename)}. Ajoutez-la de nouveau.`);
    const buffer = Buffer.from(await data.arrayBuffer());
    if (buffer.byteLength !== item.size)
      throw new Error(`Pièce jointe incomplète : ${safeFilename(item.filename)}.`);
    out.push({
      filename: safeFilename(item.filename),
      content: buffer.toString("base64"),
      content_type: item.contentType || "application/octet-stream",
    });
  }
  return out;
}

async function recordOutgoing(client: Db, messageId: string, items: OutgoingAttachment[]) {
  if (!items.length) return;
  const rows = items.map((item) => ({
    message_id: messageId,
    filename: safeFilename(item.filename),
    content_type: (item.contentType || "application/octet-stream").slice(0, 255),
    size_bytes: item.size,
    storage_path: item.path,
  }));
  const { error } = await client.from("mail_attachments").insert(rows);
  if (error) console.error("[mailbox] pièces envoyées non enregistrées", error.code ?? "error");
}

async function deliver(
  client: Db,
  input: {
    threadId: string;
    to: string;
    subject: string;
    body: string;
    submissionId: string;
    inReplyTo?: string | null;
    references?: string | null;
    attachments: OutgoingAttachment[];
    reply?: boolean;
  },
) {
  const files = await loadOutgoing(client, input.attachments);
  const inserted = await client
    .from("mail_messages")
    .insert({
      thread_id: input.threadId,
      direction: "out",
      submission_id: input.submissionId,
      from_email: contactAddress(),
      from_name: "MONÉA",
      to_email: input.to,
      subject: input.subject.slice(0, 250),
      body: input.body.slice(0, 25000),
      status: "pending",
      in_reply_to: input.inReplyTo || null,
      references_header: input.references?.slice(0, 1500) || null,
      attachment_count: input.attachments.length,
    })
    .select("id")
    .single();
  if (inserted.error?.code === "23505") return { duplicate: true as const };
  const messageId = (must(inserted) as { id: string }).id;
  const rendered = conversationEmail({ subject: input.subject, body: input.body, reply: input.reply });
  const result = await sendEmail({
    to: input.to,
    subject: input.subject,
    text: rendered.text,
    html: rendered.html,
    inReplyTo: input.inReplyTo,
    references: input.references,
    idempotencyKey: `monea-mail-${input.submissionId}`,
    attachments: files,
  });
  if (!result.ok) {
    must(
      await client
        .from("mail_messages")
        .update({ status: "failed", failure_reason: sendFailureMessage(result).slice(0, 300) })
        .eq("id", messageId),
    );
    throw new Error(sendFailureMessage(result));
  }
  const rfc = await lookupSentMessageId(result.id);
  must(
    await client
      .from("mail_messages")
      .update({ status: "accepted", resend_email_id: result.id, rfc_message_id: rfc })
      .eq("id", messageId),
  );
  await recordOutgoing(client, messageId, input.attachments);
  must(
    await client
      .from("mail_threads")
      .update({ last_message_at: new Date().toISOString(), status: "read" })
      .eq("id", input.threadId),
  );
  return { duplicate: false as const, messageId };
}

export async function replyToThread(input: {
  threadId: string;
  body: string;
  submissionId: string;
  attachments: OutgoingAttachment[];
  quote: boolean;
}) {
  const client = db();
  const loaded = await getThread(input.threadId);
  if (!loaded) throw new Error("Conversation introuvable.");
  const { thread, messages } = loaded;
  if (!isPlainEmail(thread.contact_email)) throw new Error("Adresse du destinataire invalide.");
  const lastIn = [...messages].reverse().find((m) => m.direction === "in");
  const refs = messages
    .map((m) => m.rfc_message_id)
    .filter((v): v is string => Boolean(v))
    .slice(-10)
    .join(" ");
  const subject = `Re: ${baseSubject(thread.subject) || "Votre message"}`;
  let body = input.body.trim();
  if (input.quote && lastIn) {
    const at = new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Europe/Paris",
    }).format(new Date(lastIn.created_at));
    body += quoteForReply(lastIn.body, lastIn.from_name || lastIn.from_email, `Le ${at}`);
  }
  return deliver(client, {
    threadId: thread.id,
    to: thread.contact_email,
    subject,
    body,
    submissionId: input.submissionId,
    inReplyTo: lastIn?.rfc_message_id ?? null,
    references: refs || null,
    attachments: input.attachments,
    reply: true,
  });
}

export async function composeMessage(input: {
  to: string;
  name: string;
  subject: string;
  body: string;
  submissionId: string;
  attachments: OutgoingAttachment[];
}) {
  const client = db();
  const to = input.to.trim().toLowerCase();
  if (!isPlainEmail(to)) throw new Error("Adresse du destinataire invalide.");
  if (to === contactAddress()) throw new Error("Impossible de s'écrire à soi-même.");
  const existing = must(
    await client.from("mail_messages").select("thread_id").eq("submission_id", input.submissionId).maybeSingle(),
  ) as { thread_id: string } | null;
  if (existing) return { duplicate: true as const, threadId: existing.thread_id };
  const thread = must(
    await client
      .from("mail_threads")
      .insert({
        origin: "outbound",
        contact_email: to,
        contact_name: input.name.trim().slice(0, 160),
        subject: input.subject.trim().slice(0, 250),
        status: "read",
      })
      .select("id")
      .single(),
  ) as { id: string };
  try {
    await deliver(client, {
      threadId: thread.id,
      to,
      subject: input.subject.trim(),
      body: input.body.trim(),
      submissionId: input.submissionId,
      attachments: input.attachments,
    });
  } catch (error) {
    // Un premier envoi refusé ne laisse pas de conversation vide.
    await client.from("mail_threads").delete().eq("id", thread.id);
    throw error;
  }
  return { duplicate: false as const, threadId: thread.id };
}

/** Dépôt d'une pièce jointe à envoyer (avant l'envoi du message). */
export async function uploadOutgoing(file: File): Promise<OutgoingAttachment> {
  const filename = safeFilename(file.name);
  const invalid = validateOutgoing([{ name: filename, size: file.size }]);
  if (invalid) throw new Error(invalid);
  const path = `out/${randomUUID()}/${storageKeyName(filename)}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error } = await db()
    .storage.from(MAIL_ATTACHMENT_BUCKET)
    .upload(path, bytes, { contentType: "application/octet-stream", upsert: false });
  if (error) throw new Error("Stockage des pièces jointes indisponible.");
  return {
    path,
    filename,
    size: bytes.byteLength,
    contentType: (file.type || "application/octet-stream").slice(0, 255),
  };
}

export async function downloadAttachment(id: string) {
  const client = db();
  const row = must(
    await client
      .from("mail_attachments")
      .select("filename, content_type, storage_path")
      .eq("id", id)
      .maybeSingle(),
  ) as { filename: string; content_type: string; storage_path: string } | null;
  if (!row) return null;
  const { data, error } = await client.storage.from(MAIL_ATTACHMENT_BUCKET).download(row.storage_path);
  if (error || !data) return null;
  return { file: data, filename: safeFilename(row.filename), contentType: row.content_type };
}

/* --------------------------------------------------------------- réception */

/** Complète les Message-ID des envois récents à cet expéditeur (5 lectures max). */
async function backfillSentMessageIds(client: Db, sender: string): Promise<number> {
  const pending = await client
    .from("mail_messages")
    .select("id, resend_email_id")
    .eq("direction", "out")
    .eq("status", "accepted")
    .is("rfc_message_id", null)
    .not("resend_email_id", "is", null)
    .ilike("to_email", escapeLike(sender))
    .order("created_at", { ascending: false })
    .limit(5);
  if (pending.error) return 0;
  let filled = 0;
  for (const row of pending.data ?? []) {
    const rfc = await lookupSentMessageId(row.resend_email_id as string);
    if (!rfc) continue;
    const update = await client.from("mail_messages").update({ rfc_message_id: rfc }).eq("id", row.id);
    if (!update.error) filled += 1;
  }
  return filled;
}

async function threadsForReferences(client: Db, references: string[]) {
  if (!references.length) return [];
  const rows = must(
    await client
      .from("mail_messages")
      .select("thread_id, mail_threads!inner(contact_email)")
      .in("rfc_message_id", references.slice(0, 12))
      .limit(50),
  ) as unknown as Array<{ thread_id: string; mail_threads: { contact_email: string } | { contact_email: string }[] }>;
  return rows.map((r) => ({
    threadId: r.thread_id,
    email: (Array.isArray(r.mail_threads) ? r.mail_threads[0]?.contact_email : r.mail_threads?.contact_email) ?? "",
  }));
}

/**
 * Rattachement prudent : Message-ID connus d'abord (un seul fil, même
 * correspondant), puis « Re: » s'il n'existe qu'une conversation avec cette
 * personne. Dans le doute, nouvelle conversation (jamais de mélange).
 */
export async function matchThread(sender: string, subject: string, references: string[]) {
  const client = db();
  let found = await threadsForReferences(client, references);
  if (references.length && !found.length && (await backfillSentMessageIds(client, sender)) > 0)
    found = await threadsForReferences(client, references);
  if (found.length) {
    const threads = new Set(found.map((f) => f.threadId));
    const sameSender = found.every((f) => f.email.toLowerCase() === sender);
    return threads.size === 1 && sameSender ? [...threads][0] : null;
  }
  if (!isReplySubject(subject)) return null;
  const candidates = must(
    await client.from("mail_threads").select("id").ilike("contact_email", escapeLike(sender)).limit(2),
  ) as Array<{ id: string }>;
  return candidates.length === 1 ? candidates[0].id : null;
}

export async function storeInbound(input: {
  resendEmailId: string;
  threadId: string | null;
  fromEmail: string;
  fromName: string;
  toEmail: string;
  subject: string;
  body: string;
  bodyHtml: string | null;
  rfcMessageId: string | null;
  inReplyTo: string | null;
  referencesHeader: string | null;
  attachmentCount: number;
  receivedAt: string;
}) {
  const client = db();
  const duplicate = must(
    await client.from("mail_messages").select("id").eq("resend_email_id", input.resendEmailId).maybeSingle(),
  );
  if (duplicate) return { duplicate: true as const };
  let threadId = input.threadId;
  if (threadId) {
    must(
      await client
        .from("mail_threads")
        .update({ status: "new", last_message_at: input.receivedAt })
        .eq("id", threadId),
    );
  } else {
    const created = must(
      await client
        .from("mail_threads")
        .insert({
          origin: "email",
          contact_email: input.fromEmail,
          contact_name: input.fromName,
          subject: input.subject,
          status: "new",
          last_message_at: input.receivedAt,
          created_at: input.receivedAt,
        })
        .select("id")
        .single(),
    ) as { id: string };
    threadId = created.id;
  }
  const inserted = await client
    .from("mail_messages")
    .insert({
      thread_id: threadId,
      direction: "in",
      resend_email_id: input.resendEmailId,
      from_email: input.fromEmail,
      from_name: input.fromName,
      to_email: input.toEmail,
      subject: input.subject,
      body: input.body,
      body_html: input.bodyHtml,
      rfc_message_id: input.rfcMessageId,
      in_reply_to: input.inReplyTo,
      references_header: input.referencesHeader,
      attachment_count: input.attachmentCount,
      status: "received",
      created_at: input.receivedAt,
    })
    .select("id")
    .single();
  if (inserted.error?.code === "23505") return { duplicate: true as const };
  const message = must(inserted) as { id: string };
  return { duplicate: false as const, threadId, messageId: message.id, linked: Boolean(input.threadId) };
}

type ResendAttachment = {
  id?: string;
  filename?: string | null;
  size?: number | null;
  content_type?: string | null;
  content_disposition?: string | null;
  content_id?: string | null;
  download_url?: string | null;
};

/** Copie les pièces reçues vers le stockage privé (les liens Resend expirent). */
export async function storeInboundAttachments(messageId: string, resendEmailId: string) {
  const report = { stored: 0, skipped: 0, failed: 0 };
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return report;
  const client = db();
  const res = await fetch(
    `https://api.resend.com/emails/receiving/${encodeURIComponent(resendEmailId)}/attachments`,
    {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    },
  );
  if (!res.ok) {
    report.failed += 1;
    return report;
  }
  const list = ((await res.json()) as { data?: ResendAttachment[] }).data ?? [];
  let total = 0;
  for (const [index, item] of list.slice(0, IN_MAX_FILES).entries()) {
    const resendId = typeof item.id === "string" ? item.id.slice(0, 100) : `idx-${index}`;
    const size = Number(item.size ?? 0);
    if (
      !item.download_url ||
      !/^https:\/\//.test(item.download_url) ||
      size > IN_MAX_FILE_BYTES ||
      total + size > IN_MAX_TOTAL_BYTES
    ) {
      report.skipped += 1;
      continue;
    }
    try {
      const file = await fetch(item.download_url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
      if (!file.ok) throw new Error(`download ${file.status}`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.byteLength > IN_MAX_FILE_BYTES) {
        report.skipped += 1;
        continue;
      }
      total += bytes.byteLength;
      const filename = safeFilename(item.filename);
      const path = `in/${messageId}/${index}-${storageKeyName(filename)}`;
      const upload = await client.storage
        .from(MAIL_ATTACHMENT_BUCKET)
        .upload(path, bytes, { contentType: "application/octet-stream", upsert: true });
      if (upload.error) throw upload.error;
      const insert = await client.from("mail_attachments").insert({
        message_id: messageId,
        filename,
        content_type: (item.content_type ?? "application/octet-stream").slice(0, 255),
        size_bytes: bytes.byteLength,
        storage_path: path,
        content_id: item.content_id ? String(item.content_id).replace(/^<|>$/g, "").slice(0, 255) : null,
        is_inline: item.content_disposition === "inline" && Boolean(item.content_id),
        resend_attachment_id: resendId,
      });
      if (insert.error && insert.error.code !== "23505") throw insert.error;
      report.stored += 1;
    } catch (error) {
      console.error("[mailbox] pièce reçue non copiée", error instanceof Error ? error.name : "Error");
      report.failed += 1;
    }
  }
  report.skipped += Math.max(0, list.length - IN_MAX_FILES);
  return report;
}

export { messageIds };
