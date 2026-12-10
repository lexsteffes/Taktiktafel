-- ============================================================
-- Taktiktafel: Foto für Spielerinnen im Kader
-- Einmal komplett in Supabase > SQL Editor einfügen und "Run" drücken.
-- ============================================================
alter table players add column if not exists photo text;
alter table players add column if not exists sort int not null default 0;
alter table playbook_roles add column if not exists sort int not null default 0;
