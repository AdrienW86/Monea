"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Download,
  Eye,
  ImageIcon,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  PenLine,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { buildEmailSrcdoc, hasExternalImages, withInlineImages } from "@/lib/mail/html";
import { formatBytes, isPreviewable, validateOutgoing } from "@/lib/mail/attachments";

type Thread = {
  id: string;
  origin: "form" | "email" | "outbound";
  contact_email: string;
  contact_name: string;
  subject: string;
  status: "new" | "read" | "archived";
  last_message_at: string;
  preview?: string;
  message_count?: number;
  has_attachments?: boolean;
};
type Attachment = {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  content_id: string | null;
  is_inline: boolean;
};
type Message = {
  id: string;
  direction: "in" | "out";
  from_email: string;
  from_name: string;
  to_email: string;
  subject: string;
  body: string;
  body_html: string | null;
  status: "received" | "pending" | "accepted" | "failed";
  failure_reason: string | null;
  attachment_count: number;
  created_at: string;
  attachments: Attachment[];
};
type List = {
  threads: Thread[];
  total: number;
  page: number;
  pageSize: number;
  unread: number;
  sending: boolean;
  receiving: boolean;
};
type Uploaded = { path: string; filename: string; size: number; contentType: string };
type Folder = "inbox" | "sent" | "archived";

const origins = { form: "Formulaire du site", email: "E-mail", outbound: "Message envoyé" };
const attachmentUrl = (id: string, preview = false) =>
  `/api/admin/mailbox/attachments/${id}${preview ? "?apercu=1" : ""}`;

function when(iso: string, long = false) {
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    ...(long
      ? { dateStyle: "full", timeStyle: "short" }
      : sameDay
        ? { hour: "2-digit", minute: "2-digit" }
        : { day: "numeric", month: "short" }),
  }).format(date);
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(body.error || "Action impossible.");
  return body as T;
}
const post = <T,>(body: unknown) =>
  api<T>("/api/admin/mailbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** E-mail HTML dans une iframe sandbox sans scripts ; images distantes à la demande. */
function EmailFrame({ html, attachments, title }: { html: string; attachments: Attachment[]; title: string }) {
  const [remote, setRemote] = useState(false);
  const [height, setHeight] = useState(140);
  const ref = useRef<HTMLIFrameElement>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const srcDoc = useMemo(() => {
    const inline = new Map(
      attachments.filter((a) => a.content_id).map((a) => [a.content_id!, attachmentUrl(a.id, true)]),
    );
    const origin = typeof window === "undefined" ? "" : window.location.origin;
    const withImages = withInlineImages(
      html,
      new Map([...inline].map(([k, v]) => [k, origin + v])),
    );
    return buildEmailSrcdoc(withImages, {
      allowRemoteImages: remote,
      inlineImageBase: origin ? `${origin}/api/admin/mailbox/attachments/` : undefined,
    });
  }, [html, attachments, remote]);
  const measure = useCallback(() => {
    const doc = ref.current?.contentDocument;
    if (doc?.documentElement)
      setHeight(Math.min(Math.max(doc.documentElement.scrollHeight, 60), 4000));
  }, []);
  useEffect(() => () => observer.current?.disconnect(), []);
  return (
    <div className="mail-frame">
      {!remote && hasExternalImages(html) && (
        <div className="mail-frame-bar">
          <span>
            <ImageIcon size={14} /> Images distantes masquées (confidentialité).
          </span>
          <button type="button" onClick={() => setRemote(true)}>
            Afficher les images
          </button>
        </div>
      )}
      <iframe
        ref={ref}
        title={title}
        srcDoc={srcDoc}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        style={{ height }}
        onLoad={() => {
          measure();
          observer.current?.disconnect();
          const body = ref.current?.contentDocument?.body;
          if (body && typeof ResizeObserver !== "undefined") {
            observer.current = new ResizeObserver(measure);
            observer.current.observe(body);
          }
        }}
      />
    </div>
  );
}

/** Sélection et dépôt des pièces jointes d'un envoi. */
function AttachmentPicker({
  files,
  setFiles,
  setBusy,
}: {
  files: Uploaded[];
  setFiles: (f: Uploaded[]) => void;
  setBusy: (b: boolean) => void;
}) {
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(0);
  return (
    <div className="mail-attach">
      <label className="mail-attach-button">
        <Paperclip size={16} /> Joindre un fichier
        <input
          type="file"
          multiple
          onChange={async (e) => {
            const chosen = [...(e.target.files || [])];
            e.target.value = "";
            setError("");
            const invalid = validateOutgoing([
              ...files.map((f) => ({ name: f.filename, size: f.size })),
              ...chosen.map((f) => ({ name: f.name, size: f.size })),
            ]);
            if (invalid) return setError(invalid);
            setBusy(true);
            setUploading(chosen.length);
            const added: Uploaded[] = [];
            try {
              for (const file of chosen) {
                const form = new FormData();
                form.set("file", file);
                added.push(await api<Uploaded>("/api/admin/mailbox/upload", { method: "POST", body: form }));
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : "Import impossible.");
            } finally {
              setFiles([...files, ...added]);
              setUploading(0);
              setBusy(false);
            }
          }}
        />
      </label>
      {uploading > 0 && <span className="mail-muted">Envoi du fichier…</span>}
      {files.map((f) => (
        <span className="mail-chip" key={f.path}>
          <Paperclip size={13} /> {f.filename} · {formatBytes(f.size)}
          <button type="button" aria-label={`Retirer ${f.filename}`} onClick={() => setFiles(files.filter((x) => x.path !== f.path))}>
            <X size={13} />
          </button>
        </span>
      ))}
      {error && <span className="management-error">{error}</span>}
    </div>
  );
}

function Attachments({ items, count }: { items: Attachment[]; count: number }) {
  const visible = items.filter((a) => !a.is_inline || !a.content_type.startsWith("image/"));
  if (!visible.length && count === 0) return null;
  return (
    <div className="mail-files">
      {visible.map((a) => (
        <span className="mail-chip" key={a.id}>
          <Paperclip size={13} />
          {a.filename} · {formatBytes(a.size_bytes)}
          {isPreviewable(a.content_type) && (
            <a href={attachmentUrl(a.id, true)} target="_blank" rel="noreferrer" aria-label={`Ouvrir ${a.filename}`}>
              <Eye size={14} />
            </a>
          )}
          <a href={attachmentUrl(a.id)} aria-label={`Télécharger ${a.filename}`}>
            <Download size={14} />
          </a>
        </span>
      ))}
      {count > items.length && (
        <span className="mail-muted">
          {count - items.length} pièce(s) jointe(s) en cours de copie ou trop lourde(s).
        </span>
      )}
    </div>
  );
}

function Composer({ onSent, onClose }: { onSent: (threadId: string) => void; onClose: () => void }) {
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const submission = useRef(crypto.randomUUID());
  return (
    <form
      className="mail-compose management-card"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          const r = await post<{ threadId: string }>({
            action: "compose",
            to: String(f.get("to") || ""),
            name: String(f.get("name") || ""),
            subject: String(f.get("subject") || ""),
            body: String(f.get("body") || ""),
            submissionId: submission.current,
            attachments: files,
          });
          onSent(r.threadId);
        } catch (err) {
          submission.current = crypto.randomUUID();
          setError(err instanceof Error ? err.message : "Envoi impossible.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <header>
        <h2>Nouveau message</h2>
        <button type="button" aria-label="Fermer" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <label>
        Destinataire (e-mail)
        <input name="to" type="email" required autoComplete="off" />
      </label>
      <label>
        Nom (facultatif)
        <input name="name" maxLength={160} />
      </label>
      <label className="mail-wide">
        Objet
        <input name="subject" required maxLength={180} />
      </label>
      <label className="mail-wide">
        Message
        <textarea name="body" rows={8} required maxLength={5000} />
      </label>
      <AttachmentPicker files={files} setFiles={setFiles} setBusy={setUploading} />
      {error && <p className="management-error mail-wide" role="alert">{error}</p>}
      <div className="mail-wide mail-actions-row">
        <button className="management-primary" disabled={busy || uploading}>
          <Send size={16} /> {busy ? "Envoi…" : "Envoyer"}
        </button>
      </div>
    </form>
  );
}

function ThreadView({
  id,
  onBack,
  onChanged,
  sending,
}: {
  id: string;
  onBack: () => void;
  onChanged: (removed?: boolean) => void;
  sending: boolean;
}) {
  const [data, setData] = useState<{ thread: Thread; messages: Message[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [reply, setReply] = useState("");
  const [quote, setQuote] = useState(true);
  const submission = useRef(crypto.randomUUID());
  const end = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    try {
      setData(await api(`/api/admin/mailbox?id=${id}`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Conversation indisponible.");
    }
  }, [id]);
  useEffect(() => {
    setData(null);
    setReply("");
    setFiles([]);
    void load().then(() => onChanged());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [data?.messages.length]);
  const act = async (body: Record<string, unknown>, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    try {
      await post({ id, ...body });
      // Supprimée ou remise en « non lu » : retour à la liste (la rouvrir la relirait).
      if (body.action === "delete" || body.status === "new") onChanged(true);
      else {
        await load();
        onChanged();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  };
  if (!data)
    return (
      <div className="mail-thread">
        <button className="mail-back" onClick={onBack}>
          <ArrowLeft size={18} /> Retour
        </button>
        <p className="management-hint">{error || "Ouverture…"}</p>
      </div>
    );
  const { thread, messages } = data;
  return (
    <div className="mail-thread">
      <header className="mail-thread-head">
        <button className="mail-back" onClick={onBack}>
          <ArrowLeft size={18} /> Messages
        </button>
        <div>
          <span className="management-tag">{origins[thread.origin]}</span>
          <h2>{thread.subject || "(sans objet)"}</h2>
          <p>
            {thread.contact_name && <strong>{thread.contact_name} · </strong>}
            <a href={`mailto:${thread.contact_email}`}>{thread.contact_email}</a>
          </p>
        </div>
        <div className="mail-thread-actions">
          <button disabled={busy} onClick={() => act({ action: "status", status: "new" })} title="Marquer comme non lu">
            <Mail size={16} /> <span>Non lu</span>
          </button>
          {thread.status === "archived" ? (
            <button disabled={busy} onClick={() => act({ action: "status", status: "read" })}>
              <ArchiveRestore size={16} /> <span>Désarchiver</span>
            </button>
          ) : (
            <button disabled={busy} onClick={() => act({ action: "status", status: "archived" })}>
              <Archive size={16} /> <span>Archiver</span>
            </button>
          )}
          <button
            className="management-danger"
            disabled={busy}
            onClick={() =>
              act(
                { action: "delete", confirmed: true },
                "Supprimer définitivement cette conversation, ses pièces jointes et la demande du site associée ?",
              )
            }
          >
            <Trash2 size={16} /> <span>Supprimer</span>
          </button>
        </div>
      </header>
      {error && <p className="management-error" role="alert">{error}</p>}
      <div className="mail-messages">
        {messages.map((m) => (
          <article key={m.id} className={`mail-message is-${m.direction}`}>
            <header>
              <strong>{m.direction === "out" ? "MONÉA" : m.from_name || m.from_email}</strong>
              <time dateTime={m.created_at}>{when(m.created_at, true)}</time>
            </header>
            {m.direction === "in" && m.body_html ? (
              <EmailFrame html={m.body_html} attachments={m.attachments} title={`Message de ${m.from_email}`} />
            ) : (
              <p className="mail-body">{m.body}</p>
            )}
            <Attachments items={m.attachments} count={m.attachment_count} />
            {m.direction === "out" && (
              <small className={`mail-state is-${m.status}`}>
                {m.status === "accepted"
                  ? `Envoyé à ${m.to_email}`
                  : m.status === "pending"
                    ? "Envoi en cours…"
                    : `Non envoyé — ${m.failure_reason || "erreur"}`}
              </small>
            )}
          </article>
        ))}
        <div ref={end} />
      </div>
      <form
        className="mail-reply"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!reply.trim()) return;
          setBusy(true);
          setError("");
          try {
            await post({ action: "reply", id, body: reply, quote, submissionId: submission.current, attachments: files });
            submission.current = crypto.randomUUID();
            setReply("");
            setFiles([]);
            await load();
            onChanged();
          } catch (err) {
            submission.current = crypto.randomUUID();
            setError(err instanceof Error ? err.message : "Envoi impossible.");
            await load();
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="sr-only" htmlFor={`reply-${id}`}>Votre réponse</label>
        <textarea
          id={`reply-${id}`}
          rows={4}
          maxLength={5000}
          placeholder={sending ? `Répondre à ${thread.contact_name || thread.contact_email}…` : "L’envoi d’e-mails n’est pas encore configuré."}
          disabled={!sending}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
        />
        <div className="mail-reply-tools">
          <AttachmentPicker files={files} setFiles={setFiles} setBusy={setUploading} />
          <label className="mail-check">
            <input type="checkbox" checked={quote} onChange={(e) => setQuote(e.target.checked)} /> Citer le message reçu
          </label>
          <button className="management-primary" disabled={!sending || busy || uploading || !reply.trim()}>
            <Send size={16} /> {busy ? "Envoi…" : "Envoyer"}
          </button>
        </div>
        <p className="mail-muted">
          Envoyé depuis l’adresse de l’institut ; la réponse de la cliente arrivera ici.
        </p>
      </form>
    </div>
  );
}

/** Messagerie de l'institut : formulaire du site, e-mails reçus et envoyés. */
export function Mailbox({ initialId }: { initialId?: string }) {
  const [folder, setFolder] = useState<Folder>("inbox");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [list, setList] = useState<List | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(initialId || null);
  const [composing, setComposing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams({ folder, page: String(page), search: query });
      setList(await api<List>(`/api/admin/mailbox?${params}`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Messagerie indisponible.");
    } finally {
      setRefreshing(false);
    }
  }, [folder, page, query]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(0);
      setQuery(search.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (open) url.searchParams.set("id", open);
    else url.searchParams.delete("id");
    window.history.replaceState(null, "", url);
  }, [open]);
  const pages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;
  return (
    <div className={`mailbox ${open || composing ? "has-open" : ""}`}>
      {list && (!list.receiving || !list.sending) && (
        <p className="mail-config management-card">
          {!list.sending
            ? "Envoi d’e-mails non configuré : les réponses ne peuvent pas encore partir. "
            : ""}
          {!list.receiving
            ? "Réception des e-mails non configurée : seuls les messages du formulaire du site arrivent ici pour l’instant."
            : ""}
        </p>
      )}
      <div className="mail-layout">
        <aside className="mail-list management-card">
          <div className="mail-toolbar">
            <button className="management-primary" onClick={() => { setComposing(true); setOpen(null); }}>
              <PenLine size={16} /> Nouveau message
            </button>
            <button className="mail-icon" aria-label="Actualiser" onClick={() => void refresh()} disabled={refreshing}>
              <RefreshCw size={17} className={refreshing ? "spin" : ""} />
            </button>
          </div>
          <div className="mail-folders" role="tablist">
            {(
              [
                ["inbox", "Réception", Inbox],
                ["sent", "Envoyés", Send],
                ["archived", "Archivés", Archive],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                role="tab"
                aria-selected={folder === key}
                className={folder === key ? "active" : ""}
                onClick={() => { setFolder(key); setPage(0); }}
              >
                <Icon size={15} /> {label}
                {key === "inbox" && !!list?.unread && <span className="mail-badge">{list.unread}</span>}
              </button>
            ))}
          </div>
          <label className="mail-search">
            <Search size={16} />
            <input placeholder="Rechercher un nom, un e-mail, un objet" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {error && <p className="management-error">{error}</p>}
          <ul>
            {list?.threads.map((t) => (
              <li key={t.id}>
                <button
                  className={`mail-item ${t.status === "new" ? "is-new" : ""} ${open === t.id ? "is-open" : ""}`}
                  onClick={() => { setComposing(false); setOpen(t.id); }}
                >
                  <span className="mail-item-top">
                    <strong>{t.contact_name || t.contact_email}</strong>
                    <time dateTime={t.last_message_at}>{when(t.last_message_at)}</time>
                  </span>
                  <span className="mail-item-subject">
                    {t.status === "new" ? <Mail size={13} /> : <MailOpen size={13} />}
                    {t.subject || "(sans objet)"}
                    {(t.message_count ?? 0) > 1 && <em> · {t.message_count}</em>}
                    {t.has_attachments && <Paperclip size={12} />}
                  </span>
                  <span className="mail-item-preview">{t.preview}</span>
                  {t.origin === "form" && <span className="mail-origin">Site</span>}
                </button>
              </li>
            ))}
          </ul>
          {list && !list.threads.length && (
            <p className="management-hint mail-empty">
              {query ? "Aucun résultat." : folder === "archived" ? "Aucune conversation archivée." : "Aucun message pour le moment."}
            </p>
          )}
          {pages > 1 && (
            <div className="mail-pages">
              <button disabled={page === 0} onClick={() => setPage(page - 1)}>Précédents</button>
              <span>{page + 1} / {pages}</span>
              <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Suivants</button>
            </div>
          )}
        </aside>
        <section className="mail-pane">
          {composing ? (
            <Composer
              onClose={() => setComposing(false)}
              onSent={(id) => {
                setComposing(false);
                setOpen(id);
                void refresh();
              }}
            />
          ) : open ? (
            <ThreadView
              id={open}
              sending={list?.sending ?? true}
              onBack={() => setOpen(null)}
              onChanged={(removed) => {
                if (removed) setOpen(null);
                void refresh();
              }}
            />
          ) : (
            <div className="mail-placeholder management-card">
              <Mail size={32} strokeWidth={1.2} />
              <p>Sélectionnez une conversation pour la lire et y répondre.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
