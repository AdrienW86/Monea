import { PageIntro } from "@/components/site";
import Link from "next/link";
import { GiftScene } from "@/components/beauty-art";
import { getSettings } from "@/lib/db/queries";
import { pageMetadata } from "@/lib/brand-seo";
import { getSiteContent } from "@/lib/site-content.server";
import { Lines } from "@/components/text-lines";
export async function generateMetadata() {
  return pageMetadata(
    await getSettings(),
    "Cartes cadeaux",
    "/cartes-cadeaux",
    "Découvrez l’univers des cartes cadeaux MONÉA. Disponibilité et modalités à confirmer auprès de l’institut.",
  );
}
export default async function Gifts() {
  const s = await getSettings();
  const c = await getSiteContent(s);
  return (
    <section className="section gift-page">
      <PageIntro eyebrow={c("giftcards.eyebrow")} title={c("giftcards.title")}>
        {c("giftcards.intro") && (
          <p>
            <Lines text={c("giftcards.intro")} />
          </p>
        )}
      </PageIntro>
      <div className="gift-page-body">
        <div className="gift-page-scene">
          <GiftScene name={s.name} />
        </div>
        <div className="detail-panel">
          <div>
            <h2>
              {c("giftcards.panelTitle")}
              <br />
              <em>{c("giftcards.panelAccent")}</em>
            </h2>
            <p>
              <Lines text={c("giftcards.panelText")} />
            </p>
            <Link href="/contact" className="button">
              {c("giftcards.button")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
