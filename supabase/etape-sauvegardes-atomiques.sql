-- ValTrack — sauvegardes atomiques
-- ------------------------------------------------------------------
-- À exécuter une fois dans Supabase → SQL Editor (de préférence après une sauvegarde :
-- Database → Backups). Ce script ne crée que deux fonctions : il ne touche à AUCUNE donnée
-- ni aux règles d'accès. Il peut être exécuté plusieurs fois sans risque.
--
-- Avant : une action (enregistrer un match, terminer un tournoi, inscrire une équipe…)
-- envoyait plusieurs écritures séparées. Si l'une échouait, la base restait à moitié à jour
-- (ex. le match enregistré mais pas les stats carrière des joueurs).
-- Après : l'appli envoie tout d'un coup à valtrack_save, qui écrit tout dans une seule
-- transaction : soit tout est enregistré, soit rien.
--
-- Les fonctions s'exécutent avec les droits de l'utilisateur connecté (security invoker) :
-- les règles RLS actuelles s'appliquent (lecture seule pour les visiteurs non connectés).
-- Sans ce script, l'appli continue de fonctionner comme avant (écritures séparées).
-- Pour revenir en arrière : drop function public.valtrack_save(jsonb);
--                           drop function public.valtrack_upsert(text, jsonb, text[]);

-- Insère ou met à jour des lignes envoyées en JSON. Seules les colonnes présentes dans le
-- JSON sont écrites : une colonne facultative absente (ex. organization_id avant l'étape C)
-- n'est jamais touchée. p_conflict vide = simple insertion.
create or replace function public.valtrack_upsert(p_table text, p_rows jsonb, p_conflict text[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  cols text;
  upd text;
begin
  if p_table not in ('organizations', 'players', 'tournaments', 'tournament_teams', 'matches', 'match_player_stats') then
    raise exception 'valtrack_upsert : table % non autorisée', p_table;
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    return;
  end if;

  -- colonnes envoyées qui existent vraiment dans la table
  select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position),
         string_agg(format('%I = excluded.%I', c.column_name, c.column_name), ', ' order by c.ordinal_position)
           filter (where c.column_name <> all (coalesce(p_conflict, '{}')))
    into cols, upd
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = p_table
     and exists (select 1 from jsonb_array_elements(p_rows) r where r ? c.column_name);

  if cols is null then return; end if;

  if coalesce(array_length(p_conflict, 1), 0) = 0 then
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)',
                   p_table, cols, cols, p_table) using p_rows;
  elsif upd is null then
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (%s) do nothing',
                   p_table, cols, cols, p_table,
                   (select string_agg(format('%I', k), ', ') from unnest(p_conflict) k)) using p_rows;
  else
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (%s) do update set %s',
                   p_table, cols, cols, p_table,
                   (select string_agg(format('%I', k), ', ') from unnest(p_conflict) k), upd) using p_rows;
  end if;
end;
$$;

-- Une action complète, dans une seule transaction. payload :
--   organizations, players, tournaments, teams : lignes à insérer ou mettre à jour ;
--   matches : [{ "row": {…ligne du match…}, "stats": [{…lignes de stats…}] }]
--             les stats du match sont remplacées (supprimées puis réécrites, sans risque :
--             en cas d'erreur, toute la transaction est annulée) ;
--   match_updates : [{ "id": …, "applied_to_stats": …, "sort_order": … }] mises à jour partielles.
create or replace function public.valtrack_save(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  m jsonb;
  u jsonb;
  sets text;
begin
  -- dans l'ordre des références : une organisation avant ses équipes, un tournoi avant ses matchs
  perform public.valtrack_upsert('organizations', payload -> 'organizations', array['id']);
  perform public.valtrack_upsert('players', payload -> 'players', array['id']);
  perform public.valtrack_upsert('tournaments', payload -> 'tournaments', array['id']);
  perform public.valtrack_upsert('tournament_teams', payload -> 'teams', array['id']);

  for m in select * from jsonb_array_elements(coalesce(payload -> 'matches', '[]'::jsonb)) loop
    perform public.valtrack_upsert('matches', jsonb_build_array(m -> 'row'), array['id']);
    delete from public.match_player_stats s
     using jsonb_populate_record(null::public.matches, m -> 'row') r
     where s.match_id = r.id;
    perform public.valtrack_upsert('match_player_stats', m -> 'stats', '{}');
  end loop;

  for u in select * from jsonb_array_elements(coalesce(payload -> 'match_updates', '[]'::jsonb)) loop
    select string_agg(format('%I = r.%I', c.column_name, c.column_name), ', ')
      into sets
      from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = 'matches'
       and c.column_name <> 'id' and u ? c.column_name;
    if sets is not null then
      execute format('update public.matches t set %s from jsonb_populate_record(null::public.matches, $1) r where t.id = r.id', sets)
        using u;
    end if;
  end loop;
end;
$$;

grant execute on function public.valtrack_save(jsonb) to authenticated;
grant execute on function public.valtrack_upsert(text, jsonb, text[]) to authenticated;
revoke execute on function public.valtrack_save(jsonb) from anon, public;
revoke execute on function public.valtrack_upsert(text, jsonb, text[]) from anon, public;

-- PostgREST (l'API de Supabase) recharge la liste des fonctions
notify pgrst, 'reload schema';
