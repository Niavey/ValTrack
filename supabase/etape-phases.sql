-- Phase d'un match : identifiant permanent de la phase du tournoi (tournaments.format.phases[i].id)
-- à laquelle le match appartient. Renommer, déplacer ou dupliquer le nom d'une phase ne change
-- plus le rangement de ses matchs ; un match d'une phase supprimée apparaît dans « Matchs non classés ».
--   null  : match rattaché comme avant, d'après son étiquette (« Phase 2 — Demi-finale 1 »).
-- À exécuter une fois dans Supabase → SQL Editor. Il ne touche à aucune donnée existante et peut
-- être exécuté plusieurs fois sans risque. Sans ce script, l'appli continue de fonctionner :
-- les matchs restent rattachés d'après leur étiquette.
alter table public.matches add column if not exists phase_id text;
