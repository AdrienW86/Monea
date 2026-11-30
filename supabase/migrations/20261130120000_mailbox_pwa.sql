-- =============================================================================
-- Messagerie de l'institut (modèle YMA Racing) + notifications push de l'admin.
-- =============================================================================
-- Purement additif : aucune table existante n'est modifiée ni vidée.
--
-- * mail_threads      : une conversation (formulaire du site, e-mail reçu ou
--                       message écrit par l'institut).
-- * mail_messages     : les messages d'une conversation, reçus (in) ou envoyés
--                       (out). Les Message-ID permettent de rattacher les
--                       réponses reçues au bon fil.
-- * mail_attachments  : pièces jointes, fichiers dans le bucket PRIVÉ
--                       « mail-attachments » (jamais d'accès public).
-- * admin_push_subscriptions : un appareil de l'administratrice (PWA).
--
-- Accès : RLS activée, lecture réservée à l'administratrice ; toutes les
-- écritures passent par le serveur (service_role) après vérification admin ou
-- signature du webhook Resend.
-- Effacement : supprimer une conversation supprime messages et pièces jointes ;
-- supprimer un message du formulaire supprime sa conversation (cascade).
-- =============================================================================

create table public.mail_threads (
  id uuid primary key default gen_random_uuid(),
  origin text not null check (origin in ('form', 'email', 'outbound')),
  contact_message_id uuid unique references public.contact_messages(id) on delete cascade,
  contact_email text not null check (length(contact_email) between 3 and 254),
  contact_name text not null default '' check (length(contact_name) <= 160),
  subject text not null default '' check (length(subject) <= 250),
  status text not null default 'new' check (status in ('new', 'read', 'archived')),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index mail_threads_inbox_idx on public.mail_threads (status, last_message_at desc);
create index mail_threads_contact_idx on public.mail_threads (lower(contact_email));

create table public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.mail_threads(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  -- Identifiant Resend (reçu ou envoyé) ; unique pour l'idempotence du webhook.
  resend_email_id text unique check (resend_email_id is null or length(resend_email_id) <= 200),
  -- Clé anti-double envoi d'un formulaire de réponse.
  submission_id uuid unique,
  rfc_message_id text check (rfc_message_id is null or length(rfc_message_id) <= 500),
  in_reply_to text check (in_reply_to is null or length(in_reply_to) <= 500),
  references_header text check (references_header is null or length(references_header) <= 1500),
  from_email text not null check (length(from_email) between 3 and 254),
  from_name text not null default '' check (length(from_name) <= 160),
  to_email text not null check (length(to_email) between 3 and 254),
  subject text not null default '' check (length(subject) <= 250),
  body text not null default '' check (length(body) <= 25000),
  -- HTML reçu nettoyé côté serveur ; affiché uniquement dans une iframe sandbox.
  body_html text check (body_html is null or length(body_html) <= 300000),
  -- received : reçu ; pending/accepted/failed : envoi via Resend.
  status text not null default 'received' check (status in ('received', 'pending', 'accepted', 'failed')),
  failure_reason text check (failure_reason is null or length(failure_reason) <= 300),
  attachment_count integer not null default 0 check (attachment_count between 0 and 200),
  created_at timestamptz not null default now()
);
create index mail_messages_thread_idx on public.mail_messages (thread_id, created_at);
create index mail_messages_rfc_idx on public.mail_messages (rfc_message_id) where rfc_message_id is not null;

create table public.mail_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.mail_messages(id) on delete cascade,
  filename text not null check (length(filename) between 1 and 255),
  content_type text not null default 'application/octet-stream' check (length(content_type) <= 255),
  size_bytes bigint not null check (size_bytes between 0 and 15728640),
  storage_path text not null unique check (length(storage_path) <= 500),
  content_id text check (content_id is null or length(content_id) <= 255),
  is_inline boolean not null default false,
  resend_attachment_id text check (resend_attachment_id is null or length(resend_attachment_id) <= 100),
  created_at timestamptz not null default now()
);
create index mail_attachments_message_idx on public.mail_attachments (message_id);
create unique index mail_attachments_resend_idx on public.mail_attachments (message_id, resend_attachment_id)
  where resend_attachment_id is not null;

create table public.admin_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null check (length(user_id) between 1 and 100),
  endpoint text not null unique check (length(endpoint) between 20 and 1000 and endpoint like 'https://%'),
  p256dh text not null check (length(p256dh) between 80 and 120),
  auth text not null check (length(auth) between 16 and 64),
  device_label text not null default '' check (length(device_label) <= 120),
  failure_count integer not null default 0 check (failure_count between 0 and 1000),
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);

-- Accès : lecture administratrice, écriture serveur uniquement.
do $$ declare t text; begin
  foreach t in array array['mail_threads', 'mail_messages', 'mail_attachments', 'admin_push_subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy admin_read on public.%I for select to authenticated using (exists (select 1 from public.admin_users where user_id = (select auth.uid())))', t);
  end loop;
end $$;

-- Chaque message du formulaire de contact ouvre une conversation.
create function public.mail_thread_from_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tid uuid;
begin
  insert into public.mail_threads (origin, contact_message_id, contact_email, contact_name, subject, status, last_message_at, created_at)
  values ('form', new.id, lower(new.email), left(new.first_name, 160), left(new.subject, 250),
          case when new.status = 'processed' then 'read' else 'new' end, new.created_at, new.created_at)
  on conflict (contact_message_id) do nothing
  returning id into tid;
  if tid is not null then
    insert into public.mail_messages (thread_id, direction, from_email, from_name, to_email, subject, body, status, created_at)
    values (tid, 'in', lower(new.email), left(new.first_name, 160), 'formulaire@site',
            left(new.subject, 250),
            left(new.message || case when coalesce(new.phone, '') <> '' then E'\n\nTéléphone : ' || new.phone else '' end, 25000),
            'received', new.created_at);
  end if;
  return new;
end $$;
revoke execute on function public.mail_thread_from_contact() from public, anon, authenticated;

create trigger contact_messages_mail_thread
  after insert on public.contact_messages
  for each row execute function public.mail_thread_from_contact();

-- Reprise des messages déjà reçus par le formulaire.
insert into public.mail_threads (origin, contact_message_id, contact_email, contact_name, subject, status, last_message_at, created_at)
select 'form', c.id, lower(c.email), left(c.first_name, 160), left(c.subject, 250),
       case when c.status = 'processed' then 'read' else 'new' end, c.created_at, c.created_at
from public.contact_messages c
on conflict (contact_message_id) do nothing;

insert into public.mail_messages (thread_id, direction, from_email, from_name, to_email, subject, body, status, created_at)
select t.id, 'in', lower(c.email), left(c.first_name, 160), 'formulaire@site', left(c.subject, 250),
       left(c.message || case when coalesce(c.phone, '') <> '' then E'\n\nTéléphone : ' || c.phone else '' end, 25000),
       'received', c.created_at
from public.contact_messages c
join public.mail_threads t on t.contact_message_id = c.id
where not exists (select 1 from public.mail_messages m where m.thread_id = t.id);

-- Bucket privé des pièces jointes (absent des tests Postgres sans Storage).
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('mail-attachments', 'mail-attachments', false, 15728640, null)
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
  end if;
end $$;

comment on table public.mail_threads is 'Conversations de la messagerie de l''institut (formulaire, e-mails reçus, messages envoyés).';
comment on table public.mail_messages is 'Messages reçus (webhook Resend signé) et envoyés (Resend). accepted = accepté par Resend.';
comment on table public.mail_attachments is 'Pièces jointes de la messagerie, bucket privé mail-attachments.';
comment on table public.admin_push_subscriptions is 'Appareils de l''administratrice abonnés aux notifications push (PWA).';
