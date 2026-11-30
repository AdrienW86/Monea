import "server-only";
import { after } from "next/server";
import { db, dbConfigured } from "@/lib/db/server";
import { isLocalProvider } from "@/lib/data/provider";
import { endpointHash, sendWebPush, type VapidKeys } from "./web-push";

export type AdminPush = {
  title: string;
  body: string;
  /** Page ouverte au clic (toujours dans l'administration). */
  url: string;
  /** Regroupe les notifications d'une même conversation. */
  tag?: string;
};

export function vapidKeys(): VapidKeys | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:contact@institut-monea.fr";
  return publicKey && privateKey ? { publicKey, privateKey, subject } : null;
}

export const pushConfigured = () =>
  !isLocalProvider() && dbConfigured() && Boolean(vapidKeys());

const clip = (value: string, max: number) => {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/**
 * Notifie les appareils de l'administratrice (seul compte pouvant s'abonner).
 * Abonnements expirés (404/410) supprimés. Jamais bloquant.
 */
export async function notifyAdmin(
  push: AdminPush,
  options: { onlyUserId?: string } = {},
): Promise<{ sent: number; removed: number; failed: number }> {
  const report = { sent: 0, removed: 0, failed: 0 };
  const keys = vapidKeys();
  if (!keys || !pushConfigured()) return report;
  try {
    const client = db();
    let query = client
      .from("admin_push_subscriptions")
      .select("id, endpoint, p256dh, auth, failure_count")
      .limit(20);
    if (options.onlyUserId) query = query.eq("user_id", options.onlyUserId);
    const subs = await query;
    if (subs.error) throw subs.error;
    const payload = {
      title: clip(push.title, 80),
      body: clip(push.body, 140),
      url: push.url.startsWith("/admin") ? push.url : "/admin/messages",
      tag: push.tag ? clip(push.tag, 64) : undefined,
    };
    await Promise.all(
      (subs.data ?? []).map(async (sub) => {
        const status = await sendWebPush(
          {
            endpoint: sub.endpoint as string,
            p256dh: sub.p256dh as string,
            auth: sub.auth as string,
          },
          payload,
          keys,
        );
        if (status >= 200 && status < 300) {
          report.sent += 1;
          await client
            .from("admin_push_subscriptions")
            .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
            .eq("id", sub.id);
        } else if (
          status === 404 ||
          status === 410 ||
          status === 400 ||
          Number(sub.failure_count) >= 9
        ) {
          report.removed += 1;
          await client.from("admin_push_subscriptions").delete().eq("id", sub.id);
        } else {
          report.failed += 1;
          await client
            .from("admin_push_subscriptions")
            .update({ failure_count: Number(sub.failure_count) + 1 })
            .eq("id", sub.id);
          console.warn(
            "[push] envoi échoué",
            JSON.stringify({ status, sub: endpointHash(sub.endpoint as string) }),
          );
        }
      }),
    );
  } catch (error) {
    console.error("[push] notification impossible", error instanceof Error ? error.name : "Error");
  }
  return report;
}

/** Après la réponse HTTP (le visiteur ou Resend n'attendent pas). */
export function notifyAdminLater(push: AdminPush) {
  try {
    after(() => notifyAdmin(push));
  } catch {
    void notifyAdmin(push);
  }
}
