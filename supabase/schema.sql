-- Schéma Supabase pour Telegram CMS
-- À exécuter dans Supabase > SQL Editor (une seule fois).
-- Le serveur Node utilise la clé service_role : elle contourne le RLS.
-- Ne jamais exposer la clé service_role au navigateur.

create extension if not exists "pgcrypto";

-- Employés (chatters). Les ids restent des textes courts pour rester
-- compatibles avec les données existantes (store.json).
create table if not exists public.employees (
  id          text primary key,
  name        text not null unique,
  access      text not null default 'assigned' check (access in ('none', 'assigned', 'all')),
  salt        text not null,
  hash        text not null,
  created_at  timestamptz not null default now()
);

-- Notes et tags par conversation Telegram.
create table if not exists public.notes (
  chat_id     text primary key,
  notes       text not null default '',
  tags        jsonb not null default '[]'::jsonb,
  updated_at  timestamptz not null default now()
);

-- Scripts / réponses rapides (avec médias optionnels : [{ id, name, mime }]).
create table if not exists public.scripts (
  id          text primary key,
  title       text not null default '',
  text        text not null default '',
  media       jsonb not null default '[]'::jsonb,
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Ventes (une ligne par paiement encaissé).
-- Pas de clé étrangère sur employee_id : les ventes de l'admin utilisent l'id "admin",
-- qui n'existe pas dans la table employees.
create table if not exists public.sales (
  id          text primary key,
  day         date not null default current_date,
  chat_id     text not null,
  employee_id text,
  amount      numeric(12, 2) not null check (amount > 0),
  method      text not null default 'autre' check (method in ('stars', 'giftcard', 'iban', 'paypal', 'autre')),
  kind        text not null default 'autre' check (kind in ('abo', 'tip', 'ppv', 'live', 'autre')),
  created_at  timestamptz not null default now()
);
create index if not exists sales_day_idx on public.sales (day);
create index if not exists sales_employee_idx on public.sales (employee_id);
create index if not exists sales_chat_idx on public.sales (chat_id);

-- Rend le schéma idempotent pour les bases créées avant l'ajout de ces colonnes/contraintes.
alter table public.sales drop constraint if exists sales_employee_id_fkey;
alter table public.sales drop constraint if exists sales_method_check;
alter table public.sales add constraint sales_method_check check (method in ('stars', 'giftcard', 'iban', 'paypal', 'autre'));

-- Métadonnées des médias. Le fichier lui-même est dans le bucket Storage "media".
create table if not exists public.media (
  id            text primary key,
  name          text not null,
  mime          text not null default 'application/octet-stream',
  storage_path  text not null,
  preview_path  text,
  size_bytes    bigint,
  created_at    timestamptz not null default now()
);

alter table public.media add column if not exists preview_path text;

-- Document d'état complet de l'application (source de vérité du serveur).
-- Les tables ci-dessus en sont un miroir pour le reporting/les requêtes SQL.
create table if not exists public.app_state (
  id          text primary key default 'main',
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- RLS activé sans policy publique : seul le service_role (serveur) accède aux tables.
alter table public.employees enable row level security;
alter table public.notes     enable row level security;
alter table public.scripts   enable row level security;
alter table public.sales     enable row level security;
alter table public.media     enable row level security;
alter table public.app_state enable row level security;

-- Bucket privé pour les médias (photos/vidéos/audios envoyés aux fans).
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;
