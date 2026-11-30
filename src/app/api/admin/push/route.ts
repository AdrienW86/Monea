import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireManagementAdmin } from "@/lib/auth/management";
import { db } from "@/lib/db/server";
import { failure, limit, readJson, sameOrigin } from "@/lib/security";
import { notifyAdmin, pushConfigured } from "@/lib/push/notify.server";
import { endpointHash, fromB64url, isAllowedPushEndpoint } from "@/lib/push/web-push";

export const dynamic = "force-dynamic";

const b64 = /^[A-Za-z0-9_-]+$/;
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("subscribe"),
    endpoint: z.string().max(1000).refine(isAllowedPushEndpoint, "Service de notifications non reconnu."),
    p256dh: z.string().regex(b64).refine((v) => {
      const key = fromB64url(v);
      return key.length === 65 && key[0] === 4;
    }, "Clé de notification invalide."),
    auth: z.string().regex(b64).refine((v) => fromB64url(v).length >= 16, "Clé de notification invalide."),
    label: z.string().trim().max(120).default(""),
  }),
  z.object({ action: z.literal("unsubscribe"), endpoint: z.string().max(1000) }),
  z.object({ action: z.literal("test") }),
]);

/** Abonnement des appareils de l'administratrice aux notifications (PWA). */
export async function POST(req: NextRequest) {
  try {
    sameOrigin(req);
    const admin = await requireManagementAdmin();
    if (!pushConfigured())
      return NextResponse.json({ error: "Notifications non configurées sur ce serveur." }, { status: 409 });
    await limit(req, "push", 30);
    const input = schema.parse(await readJson(req));
    const client = db();
    if (input.action === "subscribe") {
      await client.from("admin_push_subscriptions").delete().eq("endpoint", input.endpoint);
      const { error } = await client.from("admin_push_subscriptions").insert({
        user_id: admin.id,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        device_label: input.label,
      });
      if (error) throw Error("Enregistrement de l'appareil impossible.");
      console.info("[push] appareil abonné", JSON.stringify({ sub: endpointHash(input.endpoint) }));
      return NextResponse.json({ ok: true });
    }
    if (input.action === "unsubscribe") {
      await client.from("admin_push_subscriptions").delete().eq("endpoint", input.endpoint).eq("user_id", admin.id);
      return NextResponse.json({ ok: true });
    }
    const report = await notifyAdmin(
      {
        title: "Notifications activées",
        body: "Vous serez prévenue ici des nouveaux messages MONÉA.",
        url: "/admin/messages",
        tag: "test",
      },
      { onlyUserId: admin.id },
    );
    return NextResponse.json({ ok: true, ...report });
  } catch (e) {
    if (e instanceof z.ZodError)
      return NextResponse.json({ error: e.issues[0]?.message || "Appareil invalide." }, { status: 400 });
    return failure(e);
  }
}
