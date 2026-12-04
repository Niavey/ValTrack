-- ValTrack — IGL de tournoi
-- ------------------------------------------------------------------
-- À exécuter une fois dans Supabase → SQL Editor. Ce script AJOUTE une colonne ;
-- il ne supprime ni ne modifie aucune donnée existante. Il peut être exécuté plusieurs fois.
--
-- Chaque équipe d'un tournoi peut avoir un IGL pour tout le tournoi. Il compte pour chaque
-- match où l'IGL de l'équipe n'a pas été coché ; un IGL coché dans un match reste prioritaire.
-- Les droits d'accès de la table tournament_teams s'appliquent à la nouvelle colonne :
-- rien d'autre à configurer.
-- Après l'avoir exécuté : recharge la page de l'appli. Le champ « IGL du tournoi » apparaît
-- dans la fenêtre d'une équipe (Tournois → un tournoi → modifier une équipe).

alter table public.tournament_teams
  add column if not exists igl_id text;
