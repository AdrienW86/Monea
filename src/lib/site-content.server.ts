import "server-only";
import type { Brand } from "@/config/brand";
import {
  CONTENT_IMAGE,
  contentDefaults,
  contentFields,
  resolveSiteContent,
} from "@/config/site-content";
import { getSettings } from "@/lib/db/queries";
import { isLocalProvider } from "@/lib/data/provider";
import { localRepository } from "@/lib/data/local";
import { db } from "@/lib/db/server";

type WithContent = Brand & { content?: unknown };

/** Contenus du site pour une page publique (valeurs par défaut si rien n'est réglé). */
export async function getSiteContent(settings?: Brand) {
  const s = (settings ?? (await getSettings())) as WithContent;
  return resolveSiteContent(s.content, s);
}

/** Valeurs enregistrées brutes, pour l'éditeur de l'administration. */
export async function savedSiteContent(): Promise<Record<string, string>> {
  const s = (await getSettings()) as WithContent;
  const saved = s.content && typeof s.content === "object" ? (s.content as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(saved).filter(([k, v]) => contentFields.has(k) && typeof v === "string"),
  ) as Record<string, string>;
}

/**
 * Enregistre uniquement les valeurs différentes du site d'origine : un champ
 * remis à sa valeur d'origine (ou vidé pour une photo) revient au défaut.
 */
export function normalizeContent(input: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(input)) {
    const field = contentFields.get(key);
    if (!field || typeof raw !== "string") continue;
    const value = field.kind === "image" ? raw.trim() : raw.replace(/\r\n?/g, "\n").trim();
    if (field.kind === "image") {
      if (!value) continue;
      if (!CONTENT_IMAGE.test(value)) throw Error(`Photo invalide : ${field.label}.`);
    } else if (value.length > (field.max ?? 600)) {
      throw Error(`« ${field.label} » : ${field.max ?? 600} caractères maximum.`);
    }
    if (value === contentDefaults[key]) continue;
    out[key] = value;
  }
  return out;
}

export async function saveSiteContent(content: Record<string, string>, actorId?: string) {
  if (isLocalProvider()) {
    const connection = localRepository().connection;
    const row = connection.prepare("SELECT data FROM settings WHERE id=1").get() as { data: string } | undefined;
    const data = row ? JSON.parse(String(row.data)) : {};
    connection
      .prepare("UPDATE settings SET data=? WHERE id=1")
      .run(JSON.stringify({ ...data, content }));
    return;
  }
  const client = db();
  const current = await client.from("site_settings").select("value").eq("id", 1).single();
  if (current.error) throw Error("Paramètres du site indisponibles.");
  const value = { ...(current.data.value as Record<string, unknown>), content };
  const { error } = await client
    .from("site_settings")
    .update({ value, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) throw Error("Enregistrement impossible.");
  await client.from("admin_audit_log").insert({
    actor_id: actorId && /^[0-9a-f-]{36}$/.test(actorId) ? actorId : null,
    action: "site_content_save",
    entity_id: "site_settings",
    detail: { fields: Object.keys(content).length },
  });
}
