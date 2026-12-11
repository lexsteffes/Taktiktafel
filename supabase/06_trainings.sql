-- ============================================================
-- Taktiktafel: Trainingsplaner (Trainings, Übungsbibliothek, Grafiken)
-- Einmal komplett in Supabase > SQL Editor einfügen und "Run" drücken.
-- ============================================================

-- Trainings, gespeicherte Übungen und eigene Kategorien.
-- Der Inhalt (Übungen, Anwesenheit …) steckt als ein Paket im Feld "data".
create table if not exists training_docs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('training', 'exercise', 'category')),
  team_id uuid references teams on delete set null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now()
);

-- Eingefügte Übungsgrafiken (jede nur einmal gespeichert)
create table if not exists training_images (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  data text not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now()
);

-- Sicherheit: Jede Person sieht und ändert NUR ihre eigenen Daten.
alter table training_docs enable row level security;
alter table training_images enable row level security;
create policy "eigene Daten" on training_docs for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy "eigene Daten" on training_images for all using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update, delete on training_docs, training_images to authenticated;

-- Abgleich zwischen Geräten (wie bei den anderen Tabellen)
create trigger training_docs_synced before insert or update on training_docs for each row execute function set_synced_at();
create trigger training_images_synced before insert or update on training_images for each row execute function set_synced_at();
create index if not exists training_docs_owner_synced on training_docs (owner, synced_at);
create index if not exists training_images_owner_synced on training_images (owner, synced_at);
