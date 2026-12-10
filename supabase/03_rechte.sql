-- ============================================================
-- Taktiktafel: Zugriffsrechte für angemeldete Personen
-- Einmal komplett in Supabase > SQL Editor einfügen und "Run" drücken.
-- ============================================================
-- Neuere Supabase-Projekte geben neuen Tabellen standardmäßig KEINE Rechte.
-- Hier erlauben wir angemeldeten Personen grundsätzlich Lesen/Schreiben.
-- Die Sicherheitsregeln aus Datei 01 ("eigene Daten") gelten weiterhin:
-- jede Person sieht und ändert trotzdem nur ihre EIGENEN Zeilen.

grant usage on schema public to authenticated;
grant select, insert, update, delete on folders, players, playbooks, playbook_roles, boards to authenticated;

-- Für später: Teilen per Link (nur ansehen) braucht die Funktion, nicht die Tabellen
grant usage on schema public to anon;
grant execute on function shared_board(text) to anon, authenticated;
