import Link from "next/link";
import { ArrowRight, Leaf, MapPin } from "lucide-react";
import type { Brand } from "@/config/brand";
import { Photo } from "@/components/beauty-art";
import { BotanicalSprig } from "@/components/botanical-sprig";
import { Lines } from "@/components/text-lines";
import type { SiteContent } from "@/config/site-content";

// Preserve the public component contract with a new spa composition.
export function HeroMosaic({
  content: c,
}: {
  settings?: Brand;
  content: SiteContent;
}) {
  return (
    <section
      className="spa-hero hero-mosaic-section"
      aria-labelledby="hero-title"
    >
      <div className="spa-hero-inner beauty-container">
        <div className="spa-hero-copy">
          <p className="eyebrow">
            <span className="spa-rule" /> {c("home.hero.eyebrow")}
          </p>
          <h1 id="hero-title">
            {c("home.hero.title")}
            {c("home.hero.titleAccent") && (
              <>
                {" "}
                <br />
                <span className="handwritten">
                  {c("home.hero.titleAccent")}
                </span>
              </>
            )}
          </h1>
          <p className="spa-hero-description">
            <Lines text={c("home.hero.description")} />
          </p>
          <div className="spa-hero-actions">
            <Link className="button coral-button" href="/reservation">
              {c("home.hero.ctaPrimary")} <ArrowRight size={18} />
            </Link>
            <Link className="under-link" href="/prestations">
              {c("home.hero.ctaSecondary")} <ArrowRight size={16} />
            </Link>
          </div>
          <p className="spa-location">
            <MapPin size={14} strokeWidth={1.3} /> {c("home.hero.location")}
          </p>
          <BotanicalSprig className="spa-hero-sprig" />
        </div>
        <div className="spa-hero-art">
          <div className="spa-hero-image-frame">
            <Photo
              src={c("home.hero.image")}
              alt="Composition d’ambiance : eucalyptus, bougie et linge ivoire sur du bois clair"
              className="spa-hero-image"
              preload
              sizes="(max-width: 700px) 92vw, 50vw"
            />
          </div>
          <div className="spa-hero-inset spa-hero-care-detail">
            <Photo
              src={c("home.hero.inset")}
              alt="Photographie d’illustration de l’univers beauté MONÉA"
              sizes="(max-width: 700px) 30vw, 190px"
            />
            <span className="handwritten">{c("home.hero.insetCaption")}</span>
          </div>
          <span className="spa-hero-caption">
            MATIÈRES NATURELLES · INSPIRATION MONÉA
          </span>
          <div className="spa-hero-seal">
            <Leaf size={26} strokeWidth={1} />
            <span>{c("home.hero.seal")}</span>
            <small>UN TEMPS POUR SOI</small>
          </div>
        </div>
      </div>
      <div className="spa-hero-bottom beauty-container">
        {["chip1", "chip2", "chip3", "chip4"]
          .map((k) => c(`home.hero.${k}`))
          .filter(Boolean)
          .map((label, i) => (
            <span key={i}>{label}</span>
          ))}
      </div>
    </section>
  );
}
