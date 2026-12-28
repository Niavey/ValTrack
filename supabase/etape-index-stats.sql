-- Index des stats de match : sans lui, enregistrer un match oblige Postgres à parcourir toute la
-- table match_player_stats, ce qui peut dépasser le délai de Supabase (« statement timeout »).
-- À exécuter une fois dans Supabase → SQL Editor. Il ne touche à aucune donnée et peut être
-- exécuté plusieurs fois sans risque.
create index if not exists match_player_stats_match_id
  on public.match_player_stats (match_id);
