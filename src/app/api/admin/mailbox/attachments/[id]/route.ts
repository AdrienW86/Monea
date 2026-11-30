import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireManagementAdmin } from "@/lib/auth/management";
import { isLocalProvider } from "@/lib/data/provider";
import { isPreviewable } from "@/lib/mail/attachments";
import { downloadAttachment } from "@/lib/mail/store.server";

export const dynamic = "force-dynamic";

/**
 * Pièce jointe de la messagerie — administratrice uniquement.
 * Fichier d'un tiers : servi en téléchargement (jamais interprété), avec
 * nosniff et une CSP sandbox. Aperçu (`?apercu=1`) limité aux images et PDF ;
 * les images intégrées des e-mails passent aussi par cette route.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireManagementAdmin();
  } catch {
    return NextResponse.json({ error: "Connexion administratrice requise." }, { status: 401 });
  }
  const { id } = await params;
  if (isLocalProvider() || !z.uuid().safeParse(id).success)
    return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const found = await downloadAttachment(id).catch(() => null);
  if (!found) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const contentType = String(found.contentType || "application/octet-stream");
  const preview = req.nextUrl.searchParams.get("apercu") === "1" && isPreviewable(contentType);
  const ascii = found.filename.normalize("NFD").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new NextResponse(found.file.stream(), {
    headers: {
      "Content-Type": preview ? contentType : "application/octet-stream",
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(found.filename)}`,
      "Content-Length": String(found.file.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        preview && contentType.startsWith("application/pdf")
          ? "default-src 'none'; object-src 'self'"
          : "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "X-Robots-Tag": "noindex",
    },
  });
}
