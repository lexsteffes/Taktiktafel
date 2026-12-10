-- ============================================================
-- Taktiktafel: Tabellen in der Cloud-Datenbank
-- Einmal komplett in Supabase > SQL Editor einfügen und "Run" drücken.
-- ============================================================

-- Ordner der Bibliothek (z. B. Spielaufbau, Pressing)
create table folders (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- Kader: alle Spielerinnen
create table players (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  number int,
  position text,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- Playbooks (z. B. "U19 Stammelf")
create table playbooks (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  formation text,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- Rollen in einem Playbook (z. B. "Sechserin" -> Spielerin X)
create table playbook_roles (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  playbook_id uuid not null references playbooks on delete cascade,
  label text not null,
  player_id uuid references players on delete set null,
  x real, y real,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- Grafiken und Animationen. Der ganze Inhalt (Feld, Spielerinnen, Pfeile,
-- Schritte der Animation) steckt als ein Paket im Feld "data".
create table boards (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  folder_id uuid references folders on delete set null,
  playbook_id uuid references playbooks on delete set null,
  title text not null default '',
  kind text not null check (kind in ('graphic', 'animation')),
  data jsonb not null default '{}'::jsonb,
  share_token text unique,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- ============================================================
-- Sicherheit: Jede Person sieht und ändert NUR ihre eigenen Daten.
-- ============================================================
alter table folders enable row level security;
alter table players enable row level security;
alter table playbooks enable row level security;
alter table playbook_roles enable row level security;
alter table boards enable row level security;

create policy "eigene Daten" on folders for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy "eigene Daten" on players for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy "eigene Daten" on playbooks for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy "eigene Daten" on playbook_roles for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy "eigene Daten" on boards for all using (owner = auth.uid()) with check (owner = auth.uid());

-- ============================================================
-- Teilen per Link: Wer den geheimen Link-Code kennt, darf genau
-- diese eine Grafik ANSEHEN (nicht ändern). Sonst nichts.
-- ============================================================
create function shared_board(token text)
returns table (title text, kind text, data jsonb)
language sql security definer set search_path = public
as $$
  select b.title, b.kind, b.data from boards b
  where b.share_token = token and b.deleted = false and token is not null and length(token) >= 20
$$;
grant execute on function shared_board(text) to anon, authenticated;

-- Schneller suchen, was sich seit dem letzten Abgleich geändert hat
create index on folders (owner, updated_at);
create index on players (owner, updated_at);
create index on playbooks (owner, updated_at);
create index on playbook_roles (owner, updated_at);
create index on boards (owner, updated_at);
