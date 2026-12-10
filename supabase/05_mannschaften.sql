-- ============================================================
-- Taktiktafel: Mannschaften (Name + Trikotfarben)
-- Einmal komplett in Supabase > SQL Editor einfügen und "Run" drücken.
-- ============================================================

create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null default '',
  short_name text,
  kits jsonb not null default '{}'::jsonb,   -- Heim / Auswärts / Ausweich
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now()
);

alter table teams enable row level security;
create policy "eigene Daten" on teams for all using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update, delete on teams to authenticated;

create trigger teams_synced before insert or update on teams for each row execute function set_synced_at();
create index if not exists teams_owner_synced on teams (owner, synced_at);

-- Spielerinnen und Playbooks gehören jetzt zu einer Mannschaft
alter table players add column if not exists team_id uuid references teams on delete set null;
alter table playbooks add column if not exists team_id uuid references teams on delete set null;
