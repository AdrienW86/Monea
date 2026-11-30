import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireManagementAdmin } from "@/lib/auth/management";
import { isLocalProvider } from "@/lib/data/provider";
import { failure, limit, readJson, sameOrigin } from "@/lib/security";
import { receivingConfigured, sendingConfigured } from "@/lib/mail/config";
import {
  composeMessage,
  deleteThread,
  getThread,
  listThreads,
  replyToThread,
  setThreadStatus,
} from "@/lib/mail/store.server";

export const dynamic = "force-dynamic";

const id = z.uuid();
const attachment = z.object({
  path: z.string().max(200),
  filename: z.string().min(1).max(255),
  size: z.number().int().min(1).max(15 * 1024 * 1024),
  contentType: z.string().max(255).default("application/octet-stream"),
});
const body = z.string().trim().min(1, "Écrivez votre message.").max(5000);
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), id, status: z.enum(["new", "read", "archived"]) }),
  z.object({ action: z.literal("delete"), id, confirmed: z.literal(true) }),
  z.object({
    action: z.literal("reply"),
    id,
    body,
    quote: z.boolean().default(true),
    submissionId: id,
    attachments: z.array(attachment).max(5).default([]),
  }),
  z.object({
    action: z.literal("compose"),
    to: z.email("Adresse e-mail invalide.").max(254),
    name: z.string().trim().max(160).default(""),
    subject: z.string().trim().min(1, "Indiquez un objet.").max(180),
    body,
    submissionId: id,
    attachments: z.array(attachment).max(5).default([]),
  }),
]);

/** Message clair pour l'administratrice (les erreurs métier sont en français). */
function mailboxFailure(e: unknown) {
  if (e instanceof z.ZodError)
    return NextResponse.json({ error: e.issues[0]?.message || "Informations invalides." }, { status: 400 });
  const message = e instanceof Error ? e.message : "";
  if (["UNAUTHORIZED", "FORBIDDEN", "RATE_LIMIT", "TOO_LARGE"].includes(message)) return failure(e);
  return NextResponse.json({ error: message || "Action impossible." }, { status: 400 });
}

export async function GET(req: NextRequest) {
  try {
    await requireManagementAdmin();
    if (isLocalProvider())
      return NextResponse.json({ error: "La messagerie fonctionne avec Supabase uniquement." }, { status: 409 });
    const params = req.nextUrl.searchParams;
    const threadId = params.get("id");
    if (threadId) {
      const thread = await getThread(id.parse(threadId));
      if (!thread) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });
      return NextResponse.json(thread, { headers: { "Cache-Control": "private, no-store" } });
    }
    const folder = z.enum(["inbox", "archived", "sent"]).catch("inbox").parse(params.get("folder"));
    const list = await listThreads({
      folder,
      search: params.get("search") || "",
      page: Number(params.get("page") || 0) || 0,
    });
    return NextResponse.json(
      { ...list, sending: sendingConfigured(), receiving: receivingConfigured() },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return mailboxFailure(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    sameOrigin(req);
    await requireManagementAdmin();
    if (isLocalProvider())
      return NextResponse.json({ error: "La messagerie fonctionne avec Supabase uniquement." }, { status: 409 });
    await limit(req, "mailbox", 120);
    const input = actionSchema.parse(await readJson(req));
    switch (input.action) {
      case "status":
        await setThreadStatus(input.id, input.status);
        return NextResponse.json({ ok: true });
      case "delete":
        await deleteThread(input.id);
        return NextResponse.json({ ok: true });
      case "reply":
        await replyToThread({
          threadId: input.id,
          body: input.body,
          quote: input.quote,
          submissionId: input.submissionId,
          attachments: input.attachments,
        });
        return NextResponse.json({ ok: true });
      case "compose": {
        const result = await composeMessage(input);
        return NextResponse.json({ ok: true, threadId: result.threadId });
      }
    }
  } catch (e) {
    return mailboxFailure(e);
  }
}
