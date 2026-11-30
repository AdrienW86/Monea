"use client";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ExternalLink, ImagePlus, RotateCcw } from "lucide-react";
import {
  contentDefaults,
  contentSections,
  type ContentField,
} from "@/config/site-content";

const pageLinks: Record<string, string> = {
  Accueil: "/",
  Prestations: "/prestations",
  Contact: "/contact",
  "Cartes cadeaux": "/cartes-cadeaux",
};

function PhotoField({
  field,
  value,
  onChange,
}: {
  field: ContentField;
  value: string;
  onChange: (value: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isDefault = value === contentDefaults[field.key];
  return (
    <div className="content-photo" data-uploading={busy}>
      <span className="content-label">{field.label}</span>
      <div className="content-photo-row">
        {value && (
          <Image
            src={value}
            alt=""
            width={132}
            height={100}
            className="content-photo-preview"
          />
        )}
        <div className="content-photo-actions">
          <label className="management-secondary content-upload">
            <ImagePlus size={16} />
            {busy ? "Optimisation…" : "Changer la photo"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                if (file.size > 4 * 1024 * 1024) {
                  setError("Choisissez une image de moins de 4 Mo.");
                  return;
                }
                setBusy(true);
                setError("");
                const form = new FormData();
                form.set("file", file);
                try {
                  const response = await fetch("/api/admin/media", {
                    method: "POST",
                    body: form,
                  });
                  const result = await response.json();
                  if (!response.ok) throw Error(result.error);
                  onChange(result.image);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Import impossible.");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {!isDefault && (
            <button
              type="button"
              className="content-reset"
              onClick={() => onChange(contentDefaults[field.key])}
            >
              <RotateCcw size={14} /> Photo d’origine
            </button>
          )}
          <small>JPG, PNG ou WebP · 4 Mo maximum</small>
        </div>
      </div>
      {error && (
        <p className="management-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Édition des textes et photos du site public, section par section. */
export function SiteContentEditor() {
  const [values, setValues] = useState<Record<string, string>>(contentDefaults);
  const [initial, setInitial] = useState<Record<string, string>>(contentDefaults);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState("Accueil");
  useEffect(() => {
    fetch("/api/admin/content", { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw Error(body.error);
        const merged = { ...contentDefaults, ...body.saved };
        setValues(merged);
        setInitial(merged);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Chargement impossible."))
      .finally(() => setLoading(false));
  }, []);
  const dirty = useMemo(
    () => Object.keys(values).some((k) => values[k] !== initial[k]),
    [values, initial],
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const pages = [...new Set(contentSections.map((s) => s.page))];
  const set = (key: string, value: string) => {
    setNotice("");
    setValues((old) => ({ ...old, [key]: value }));
  };
  const save = async () => {
    if (document.querySelector('.content-photo[data-uploading="true"]')) {
      setError("Patientez jusqu’à la fin de l’import de la photo.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/admin/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ values }),
      });
      const body = await r.json();
      if (!r.ok) throw Error(body.error);
      const merged = { ...contentDefaults, ...body.saved };
      setValues(merged);
      setInitial(merged);
      setNotice("Modifications publiées sur le site.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  };
  if (loading) return <p className="management-hint">Chargement des contenus…</p>;
  return (
    <div className="content-editor">
      <section className="management-card">
        <h2>Textes et photos du site</h2>
        <p className="management-hint">
          Modifiez les textes et les photos affichés sur le site, puis
          enregistrez : les changements sont visibles immédiatement. Le bouton
          « d’origine » remet le texte ou la photo du site initial. Les
          prestations, tarifs et photos des catégories se gèrent dans
          Catalogue et Catégories.
        </p>
        <div className="content-tabs" role="tablist">
          {pages.map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={page === p}
              className={page === p ? "active" : ""}
              onClick={() => setPage(p)}
            >
              {p}
            </button>
          ))}
          <a
            className="content-view"
            href={pageLinks[page] || "/"}
            target="_blank"
            rel="noreferrer"
          >
            Voir la page <ExternalLink size={14} />
          </a>
        </div>
      </section>
      {contentSections
        .filter((section) => section.page === page)
        .map((section) => (
          <details className="management-card content-section" key={section.id} open={section.id === "hero"}>
            <summary>
              <h2>{section.title}</h2>
            </summary>
            {section.description && (
              <p className="management-hint">{section.description}</p>
            )}
            <div className="content-fields">
              {section.fields.map((field) =>
                field.kind === "image" ? (
                  <PhotoField
                    key={field.key}
                    field={field}
                    value={values[field.key] ?? ""}
                    onChange={(v) => set(field.key, v)}
                  />
                ) : (
                  <label
                    key={field.key}
                    className={field.kind === "textarea" ? "content-wide" : ""}
                  >
                    <span className="content-label">
                      {field.label}
                      {values[field.key] !== contentDefaults[field.key] && (
                        <button
                          type="button"
                          className="content-reset"
                          onClick={() => set(field.key, contentDefaults[field.key])}
                        >
                          <RotateCcw size={13} /> texte d’origine
                        </button>
                      )}
                    </span>
                    {field.kind === "textarea" ? (
                      <textarea
                        rows={3}
                        maxLength={field.max}
                        value={values[field.key] ?? ""}
                        onChange={(e) => set(field.key, e.target.value)}
                      />
                    ) : (
                      <input
                        maxLength={field.max}
                        value={values[field.key] ?? ""}
                        onChange={(e) => set(field.key, e.target.value)}
                      />
                    )}
                    {field.hint && <small>{field.hint}</small>}
                  </label>
                ),
              )}
            </div>
          </details>
        ))}
      <div className={`content-savebar ${dirty ? "is-dirty" : ""}`}>
        <span role="status">
          {error ? (
            <span className="management-error">{error}</span>
          ) : notice ? (
            notice
          ) : dirty ? (
            "Modifications non enregistrées"
          ) : (
            "Tout est enregistré"
          )}
        </span>
        <button
          className="management-primary"
          disabled={busy || !dirty}
          onClick={save}
        >
          {busy ? "Publication…" : "Enregistrer et publier"}
        </button>
      </div>
    </div>
  );
}
