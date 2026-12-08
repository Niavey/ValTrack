-- Ordre réel des matchs : date du match (facultative, sinon celle du tournoi) et position
-- dans le tournoi (réglée avec les flèches de la liste des matchs).
-- À exécuter une fois dans Supabase → SQL Editor. Sans ce script, l'appli continue de
-- fonctionner : les matchs restent dans leur ordre de création.
alter table public.matches add column if not exists match_date date;
alter table public.matches add column if not exists sort_order integer;
