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
-- Mise à jour (décembre 2026) : liste des colonnes lue dans le catalogue pg_attribute au lieu
-- d'information_schema, et mises à jour partielles de matchs groupées en une requête. Un gros
-- lot (ex. rattacher 59 matchs à leurs phases) dépassait le délai d'une requête (« statement
-- timeout »). Si le script a déjà été exécuté, le réexécuter suffit.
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
  -- (catalogue pg_attribute : bien plus rapide qu'information_schema sur Supabase)
  select string_agg(format('%I', a.attname), ', ' order by a.attnum),
         string_agg(format('%I = excluded.%I', a.attname, a.attname), ', ' order by a.attnum)
           filter (where a.attname <> all (coalesce(p_conflict, '{}')))
    into cols, upd
    from pg_attribute a
   where a.attrelid = format('public.%I', p_table)::regclass
     and a.attnum > 0 and not a.attisdropped
     and exists (select 1 from jsonb_array_elements(p_rows) r where r ? a.attname::text);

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
  keyset text[];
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

  -- mises à jour partielles : groupées par liste de colonnes envoyées (en pratique une ou deux),
  -- une seule requête par groupe au lieu d'une par match
  for keyset in
    select distinct array(select k from jsonb_object_keys(e) k order by k)
      from jsonb_array_elements(coalesce(payload -> 'match_updates', '[]'::jsonb)) e
  loop
    select string_agg(format('%I = r.%I', a.attname, a.attname), ', ')
      into sets
      from pg_attribute a
     where a.attrelid = 'public.matches'::regclass
       and a.attnum > 0 and not a.attisdropped
       and a.attname <> 'id' and a.attname::text = any (keyset);
    if sets is not null then
      execute format('update public.matches t set %s from jsonb_populate_recordset(null::public.matches, $1) r where t.id = r.id', sets)
        using (select jsonb_agg(e)
                 from jsonb_array_elements(payload -> 'match_updates') e
                where array(select k from jsonb_object_keys(e) k order by k) = keyset);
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
