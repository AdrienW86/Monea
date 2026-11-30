import Link from "next/link";
import { ArrowUpRight, ArrowRight, Gift, Leaf } from "lucide-react";
import { getSettings, getServices, getCategories } from "@/lib/db/queries";
import { serviceVisual } from "@/config/editorial";
import { getSiteContent } from "@/lib/site-content.server";
import { Lines } from "@/components/text-lines";
import { Photo, GiftScene } from "@/components/beauty-art";
import { Reveal } from "@/components/reveal";
import { HeroMosaic } from "@/components/hero-mosaic";
import { BotanicalSprig } from "@/components/botanical-sprig";
import { businessSchema, pageMetadata } from "@/lib/brand-seo";
import { eligible, euro } from "@/lib/catalogue";
import { serviceDescription } from "@/lib/service-presentation";
export async function generateMetadata() {
  const s = await getSettings();
  const metadata = pageMetadata(s, "Institut de beauté à Perpignan", "/");
  return {
    ...metadata,
    title: { absolute: "MONÉA | Institut de beauté à Perpignan" },
    openGraph: {
      ...metadata.openGraph,
      title: "MONÉA | Institut de beauté à Perpignan",
    },
  };
}
export default async function Home() {
  const [s, services, families] = await Promise.all([
    getSettings(),
    getServices(),
    getCategories(),
  ]);
  const c = await getSiteContent(s);
  return (
    <div className="beauty-home spa-home">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(businessSchema(s)).replace(/</g, "\\u003c"),
        }}
      />
      <HeroMosaic settings={s} content={c} />
      <section
        className="care-section beauty-container"
        aria-labelledby="care-title"
      >
        <Reveal className="beauty-section-heading">
          <div>
            <p className="eyebrow">{c("home.care.eyebrow")}</p>
            <h2 id="care-title">
              {c("home.care.title")}
              <br />
              <span className="handwritten">{c("home.care.titleAccent")}</span>
            </h2>
          </div>
          <div className="heading-aside">
            <p>
              <Lines text={c("home.care.intro")} />
            </p>
            <Link className="under-link" href="/prestations">
              {c("home.care.link")} <ArrowUpRight size={17} />
            </Link>
          </div>
        </Reveal>
        <div className="care-photo-grid">
          {families.map((family, i) => {
            const category = family.name;
            const image = serviceVisual("", category, family.image);
            return (
              <Reveal
                className={`care-reveal care-reveal-${i + 1}`}
                delay={(i % 3) * 60}
                key={category}
              >
                <Link
                  href={`/prestations?categorie=${encodeURIComponent(category)}`}
                  className={`care-photo-card care-card-${i + 1}`}
                >
                  {image && (
                    <Photo
                      src={image}
                      alt={`Illustration beauté — ${category}`}
                      sizes="(max-width: 700px) 44vw, (max-width: 1000px) 30vw, 28vw"
                    />
                  )}
                  <div className="care-card-copy">
                    <span className="care-card-family">{category}</span>
                    <span className="care-card-detail">
                      Découvrir les prestations
                    </span>
                  </div>
                  <span className="care-card-arrow">
                    <ArrowUpRight size={20} />
                  </span>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>
      <section
        className="spa-universe"
        id="univers"
        aria-labelledby="experience-title"
      >
        <div className="beauty-experience beauty-container">
          <Reveal className="experience-collage">
            <Photo
              src={c("home.experience.image")}
              alt="Composition d’inspiration spa : lumière de bougie, eucalyptus et matières naturelles"
              className="experience-interior"
              sizes="(max-width: 700px) 90vw, 45vw"
            />
            <div className="spa-material-note">
              <Leaf size={24} strokeWidth={1} />
              <span>
                {c("home.experience.note")}
                <br />
                <em>{c("home.experience.noteAccent")}</em>
              </span>
            </div>
          </Reveal>
          <Reveal className="experience-copy" delay={90}>
            <p className="eyebrow">{c("home.experience.eyebrow")}</p>
            <h2 id="experience-title">
              {c("home.experience.title")}
              <br />
              <span className="handwritten">
                {c("home.experience.titleAccent")}
              </span>
            </h2>
            {c("home.experience.paragraph1") && (
              <p>
                <Lines text={c("home.experience.paragraph1")} />
              </p>
            )}
            {c("home.experience.paragraph2") && (
              <p>
                <Lines text={c("home.experience.paragraph2")} />
              </p>
            )}
            <p className="experience-signature handwritten">
              {c("home.experience.signature")}
            </p>
            <Link className="under-link" href="/contact">
              {c("home.experience.link")} <ArrowUpRight size={17} />
            </Link>
            <BotanicalSprig className="spa-universe-sprig" />
          </Reveal>
        </div>
      </section>
      <section
        className="beauty-favorites beauty-container"
        aria-labelledby="favorites-title"
      >
        <Reveal className="beauty-section-heading">
          <div>
            <p className="eyebrow">{c("home.favorites.eyebrow")}</p>
            <h2 id="favorites-title">
              {c("home.favorites.title")}
              <br />
              <span className="handwritten">
                {c("home.favorites.titleAccent")}
              </span>
            </h2>
          </div>
          <p className="favorites-note">
            <Lines text={c("home.favorites.note")} />
          </p>
        </Reveal>
        <div className="favorites-layout">
          <Reveal className="favorites-photo">
            <Photo
              src={c("home.favorites.image")}
              alt="Photographie d’illustration d’un regard et de cils recourbés"
              sizes="(max-width: 700px) 90vw, 34vw"
            />
            <span className="handwritten">{c("home.favorites.caption")}</span>
          </Reveal>
          <Reveal className="beauty-service-list" delay={80}>
            {services.slice(0, 5).map((v, i) => (
              <Link
                href={eligible(v) ? `/reservation?service=${v.id}` : "/contact"}
                key={v.id}
                aria-label={
                  eligible(v)
                    ? `Réserver ${v.name}`
                    : `Nous contacter pour ${v.name}`
                }
              >
                <span className="beauty-service-index">0{i + 1}</span>
                <div>
                  <h3>{v.name}</h3>
                  <p>{serviceDescription(v)}</p>
                </div>
                <span className="beauty-service-duration">
                  {v.price_cents === null ? "Sur demande" : euro(v.price_cents)}
                </span>
                <span className="service-booking-action" aria-hidden="true">
                  {eligible(v) ? "Réserver" : "Nous contacter"}{" "}
                  <ArrowUpRight size={16} />
                </span>
              </Link>
            ))}
          </Reveal>
        </div>
      </section>
      <section className="spa-gift-wrap" aria-labelledby="gifts-title">
        <div className="beauty-gifts beauty-container">
          <Reveal className="gift-copy">
            <p className="eyebrow">
              <Gift size={15} /> {c("home.gifts.eyebrow")}
            </p>
            <h2 id="gifts-title">
              {c("home.gifts.title")}
              <br />
              <span className="handwritten">{c("home.gifts.titleAccent")}</span>
            </h2>
            <p>
              <Lines text={c("home.gifts.text")} />
            </p>
            <Link className="under-link" href="/cartes-cadeaux">
              {c("home.gifts.link")} <ArrowUpRight size={18} />
            </Link>
          </Reveal>
          <Reveal className="gift-art" delay={80}>
            <GiftScene name={s.name} />
          </Reveal>
          <BotanicalSprig className="spa-gift-sprig" />
        </div>
      </section>
      <section
        className="spa-closing beauty-container"
        aria-labelledby="invitation-title"
      >
        <Leaf size={28} strokeWidth={1} />
        <p className="eyebrow">{c("home.closing.eyebrow")}</p>
        <h2 id="invitation-title">
          {c("home.closing.title")} <em>{c("home.closing.titleAccent")}</em>
        </h2>
        <Link href="/reservation" className="button coral-button">
          {c("home.closing.cta")} <ArrowRight size={18} />
        </Link>
        {c("home.closing.help") && (
          <p className="help">{c("home.closing.help")}</p>
        )}
      </section>
    </div>
  );
}
