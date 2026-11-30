import { PageIntro } from "@/components/site";
import { Catalogue } from "@/components/catalogue";
import { getServices, getSettings } from "@/lib/db/queries";
import { pageMetadata } from "@/lib/brand-seo";
import { getSiteContent } from "@/lib/site-content.server";
import { Lines } from "@/components/text-lines";
export async function generateMetadata() {
  const s = await getSettings();
  return pageMetadata(s, "Les prestations", "/prestations");
}
export default async function Services({
  searchParams,
}: {
  searchParams: Promise<{ categorie?: string }>;
}) {
  const [services, params, c] = await Promise.all([
    getServices(),
    searchParams,
    getSiteContent(),
  ]);
  return (
    <section className="section">
      <PageIntro eyebrow={c("prestations.eyebrow")} title={c("prestations.title")}>
        {c("prestations.intro") && (
          <p>
            <Lines text={c("prestations.intro")} />
          </p>
        )}
      </PageIntro>
      <Catalogue services={services} initial={params.categorie} />
    </section>
  );
}
