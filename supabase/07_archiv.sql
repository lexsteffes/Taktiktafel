-- Spielerinnen archivieren statt löschen (bleiben in Statistik und alten Trainings)
-- Einmal im Supabase SQL Editor ausführen.
alter table players add column if not exists archived boolean not null default false;
notify pgrst, 'reload schema';
