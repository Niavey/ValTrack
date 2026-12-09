-- Match nul et forfait : résultat d'un match quand il n'y a pas simplement un vainqueur.
--   null       match normal (vainqueur choisi, sinon déduit du score des maps)
--   'draw'     match nul (ex. BO2 terminé 1-1)
--   'forfeit'  forfait ou abandon : winner_team_id = l'équipe qui n'a PAS abandonné.
--              Sans map jouée = forfait avant le match ; avec des maps = abandon en cours de match.
-- À exécuter une fois dans Supabase → SQL Editor. Il ne touche à aucune donnée existante et peut
-- être exécuté plusieurs fois sans risque. Sans ce script, l'appli continue de fonctionner :
-- l'éditeur de match ne propose simplement pas ces deux résultats.
alter table public.matches add column if not exists outcome text;
alter table public.matches drop constraint if exists matches_outcome_check;
alter table public.matches add constraint matches_outcome_check check (outcome is null or outcome in ('draw', 'forfeit'));
