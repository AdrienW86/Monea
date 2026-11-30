import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireManagementAdmin } from "@/lib/auth/management";
import { failure, limit, readJson, sameOrigin } from "@/lib/security";
import { normalizeContent, saveSiteContent, savedSiteContent } from "@/lib/site-content.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireManagementAdmin();
    return NextResponse.json(
      { saved: await savedSiteContent() },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}

/** Enregistre les textes et photos du site (remplace l'ensemble des contenus). */
export async function POST(req: NextRequest) {
  try {
    sameOrigin(req);
    const admin = await requireManagementAdmin();
    await limit(req, "content", 60);
    const input = z
      .object({ values: z.record(z.string(), z.string().max(2000)) })
      .parse(await readJson(req));
    let content: Record<string, string>;
    try {
      content = normalizeContent(input.values);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Contenu invalide." }, { status: 400 });
    }
    await saveSiteContent(content, admin.id);
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, saved: content });
  } catch (e) {
    return failure(e);
  }
}
