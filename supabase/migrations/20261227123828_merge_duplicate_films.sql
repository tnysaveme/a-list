-- One film can be stored twice: search saves it under its IMDb number before the main source's
-- own record of it has a verified IMDb number. Once both identities are verified, the main
-- source's record absorbs the copy, with everyone's saves. The copy's number keeps working:
-- the app looks a missing IMDb number up in movie->>'imdbId'.
create function public.a_list_merge_duplicate_films(p_limit integer default 25) returns integer
language plpgsql set search_path='' as $$
declare pair record; film public.a_list_movies%rowtype; twin public.a_list_movies%rowtype;
 merged jsonb; missing jsonb; newest bigint; moved integer; merges integer:=0; stamp timestamptz;
begin
 perform pg_advisory_xact_lock(hashtext('a_list_release_review'));
 for pair in
  select t.id as twin_id,min(n.id) as film_id
  from public.a_list_movies t join public.a_list_movies n on n.movie->>'imdbId'=t.id and n.id<>t.id
  where t.id like 'tt%' and a_list_private.verified_identity(t.movie)=t.id
   and a_list_private.verified_identity(n.movie)=t.id
   and (t.movie->>'mediaType' is null or n.movie->>'mediaType' is null or t.movie->>'mediaType'=n.movie->>'mediaType')
  -- Two main-source records with one IMDb number need a person to look.
  group by t.id having count(*)=1 order by t.id limit greatest(1,least(p_limit,100))
 loop
  stamp:=clock_timestamp();
  select * into film from public.a_list_movies where id=pair.film_id for update;
  select * into twin from public.a_list_movies where id=pair.twin_id for update;
  -- The film's own values win. The copy only fills gaps.
  merged:=film.movie||coalesce((select jsonb_object_agg(key,value) from jsonb_each(twin.movie)
   where key in('year','poster','theatrical','discoveredFrom','mediaType') and coalesce(value #>> '{}','')<>''
   and coalesce(film.movie->>key,'')=''),'{}'::jsonb);
  if coalesce(film.movie->>'overview','')='' and coalesce(twin.movie->>'overview','')<>'' then
   merged:=(merged-array['overviewSource','synopsisCheckedAt'])||jsonb_strip_nulls(jsonb_build_object('overview',twin.movie->'overview',
    'overviewSource',twin.movie->'overviewSource','synopsisCheckedAt',twin.movie->'synopsisCheckedAt'));
  end if;
  -- A kind the film lacks is taken only from a more recent check, never over a later withdrawal.
  if coalesce(twin.movie->>'releaseCheckedAt','')>coalesce(film.movie->>'releaseCheckedAt','') then
   select jsonb_agg(r) into missing from jsonb_array_elements(a_list_private.verified_movie(twin.movie)->'releases') r
    where not exists(select 1 from jsonb_array_elements(film.movie->'releases') own where own->>'kind'=r->>'kind');
   if missing is not null then merged:=jsonb_set(merged,'{releases}',coalesce(film.movie->'releases','[]'::jsonb)||missing); end if;
  end if;
  -- Past changes move only for the kinds of release the joined film still has.
  update public.a_list_release_history h set movie_id=film.id where h.movie_id=twin.id
   and exists(select 1 from jsonb_array_elements(merged->'releases') r where r->>'kind'=h.kind)
   and not exists(select 1 from public.a_list_release_history own where own.movie_id=film.id);
  select coalesce(max(id),0) into newest from public.a_list_release_history;
  update public.a_list_movies set movie=merged,updated_at=stamp where id=film.id;
  -- Joining two records is not a date change that anyone needs to hear about.
  delete from public.a_list_release_history h where h.movie_id=film.id and h.id>newest;
  insert into public.a_list_library as mine(user_id,movie_id,movie,tracked,added_at,watched_at,downloaded_at)
   select l.user_id,film.id,merged,l.tracked,l.added_at,l.watched_at,l.downloaded_at from public.a_list_library l where l.movie_id=twin.id
   on conflict(user_id,movie_id) do update set added_at=least(mine.added_at,excluded.added_at),
    watched_at=least(mine.watched_at,excluded.watched_at),downloaded_at=least(mine.downloaded_at,excluded.downloaded_at);
  get diagnostics moved=row_count;
  delete from public.a_list_library where movie_id=twin.id;
  if moved>0 then update public.a_list_movies set refresh_after=least(refresh_after,now()) where id=film.id; end if;
  update public.a_list_release_candidates set movie_id=film.id where movie_id=twin.id;
  update public.a_list_wts_profiles set movie_id=film.id where movie_id=twin.id;
  update public.a_list_source_status s set catalogue=(
   select coalesce(jsonb_agg(case when entry->>'id'=twin.id then merged else entry end order by position),'[]'::jsonb)
   from jsonb_array_elements(s.catalogue) with ordinality as entries(entry,position)
   where entry->>'id'<>twin.id or not exists(select 1 from jsonb_array_elements(s.catalogue) e where e->>'id'=film.id))
  where s.id and exists(select 1 from jsonb_array_elements(s.catalogue) e where e->>'id'=twin.id);
  delete from public.a_list_movies where id=twin.id;
  merges:=merges+1;
 end loop;
 return merges;
end;
$$;
revoke all on function public.a_list_merge_duplicate_films(integer) from public,anon,authenticated;
grant execute on function public.a_list_merge_duplicate_films(integer) to service_role;
