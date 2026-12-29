-- ValTrack — plusieurs vainqueurs par tournoi
-- ------------------------------------------------------------------
-- Ex. qualifiers en deux groupes : un gagnant par groupe. La liste des vainqueurs est rangée dans
-- tournaments.winner_team_ids (tableau JSON d'identifiants d'équipes) ; l'ancienne colonne
-- winner_team_id garde le premier vainqueur.
--   null : ancien tournoi, son vainqueur reste celui de winner_team_id.
-- À exécuter une fois dans Supabase → SQL Editor. Il ne touche à aucune donnée existante et peut
-- être exécuté plusieurs fois sans risque. Sans ce script, l'appli continue de fonctionner avec
-- un seul vainqueur par tournoi.
alter table public.tournaments add column if not exists winner_team_ids jsonb;

-- PostgREST (l'API de Supabase) recharge la liste des colonnes
notify pgrst, 'reload schema';
