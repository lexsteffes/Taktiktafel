-- ============================================================
-- Taktiktafel: Ergänzung für den Abgleich zwischen Geräten
-- Einmal komplett in Supabase > SQL Editor einfügen und "Run" drücken.
-- ============================================================
-- Jede Zeile bekommt einen Zeitstempel "synced_at", den die DATENBANK selbst
-- setzt, wann immer etwas gespeichert wird. So kann jedes Gerät fragen:
-- "Was hat sich seit meinem letzten Abgleich geändert?" – unabhängig davon,
-- ob die Uhr auf dem iPad oder PC ein paar Sekunden falsch geht.

alter table folders add column if not exists synced_at timestamptz not null default now();
alter table players add column if not exists synced_at timestamptz not null default now();
alter table playbooks add column if not exists synced_at timestamptz not null default now();
alter table playbook_roles add column if not exists synced_at timestamptz not null default now();
alter table boards add column if not exists synced_at timestamptz not null default now();

create or replace function set_synced_at() returns trigger
language plpgsql as $$
begin
  new.synced_at = now();
  return new;
end $$;

create trigger folders_synced before insert or update on folders for each row execute function set_synced_at();
create trigger players_synced before insert or update on players for each row execute function set_synced_at();
create trigger playbooks_synced before insert or update on playbooks for each row execute function set_synced_at();
create trigger playbook_roles_synced before insert or update on playbook_roles for each row execute function set_synced_at();
create trigger boards_synced before insert or update on boards for each row execute function set_synced_at();

create index if not exists folders_owner_synced on folders (owner, synced_at);
create index if not exists players_owner_synced on players (owner, synced_at);
create index if not exists playbooks_owner_synced on playbooks (owner, synced_at);
create index if not exists playbook_roles_owner_synced on playbook_roles (owner, synced_at);
create index if not exists boards_owner_synced on boards (owner, synced_at);
