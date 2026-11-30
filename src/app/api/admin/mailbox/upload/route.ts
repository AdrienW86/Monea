import { NextRequest, NextResponse } from "next/server";
import { requireManagementAdmin } from "@/lib/auth/management";
import { isLocalProvider } from "@/lib/data/provider";
import { limit, sameOrigin } from "@/lib/security";
import { OUT_MAX_FILE_BYTES } from "@/lib/mail/attachments";
import { uploadOutgoing } from "@/lib/mail/store.server";

export const dynamic = "force-dynamic";

/** Dépôt d'une pièce jointe avant l'envoi d'un message (bucket privé). */
export async function POST(req: NextRequest) {
  try {
    sameOrigin(req);
    await requireManagementAdmin();
    if (isLocalProvider()) throw Error("La messagerie fonctionne avec Supabase uniquement.");
    await limit(req, "mailbox-upload", 40);
    if (Number(req.headers.get("content-length") || 0) > OUT_MAX_FILE_BYTES + 64 * 1024)
      throw Error("Fichier trop volumineux (4 Mo maximum).");
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw Error("Aucun fichier reçu.");
    return NextResponse.json(await uploadOutgoing(file));
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    const status = message === "UNAUTHORIZED" ? 401 : message === "FORBIDDEN" ? 403 : message === "RATE_LIMIT" ? 429 : 400;
    return NextResponse.json(
      {
        error:
          status === 401
            ? "Connexion administratrice requise."
            : status === 403
              ? "Action refusée."
              : status === 429
                ? "Trop de fichiers envoyés. Réessayez plus tard."
                : message || "Import impossible.",
      },
      { status },
    );
  }
}
