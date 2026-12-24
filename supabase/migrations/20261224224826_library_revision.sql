-- One account's list changes far less often than the whole catalogue. This revision covers only
-- the caller's own shelf, settings and saved films, plus the release-market day.
create function public.a_list_library_revision() returns text
 language sql stable security invoker set search_path='' as $$
 select md5(coalesce((select calendar_revision::text from public.a_list_accounts where id=(select auth.uid())),'')||':'||
  coalesce((select string_agg(jsonb_build_array(l.movie_id,extract(epoch from m.calendar_updated_at),
    m.movie->>'year',m.movie->>'poster',m.movie->>'rating',m.movie->>'theatrical')::text,',' order by l.movie_id collate "C")
   from public.a_list_library l left join public.a_list_movies m on m.id=l.movie_id
   where l.user_id=(select auth.uid())),'')||':'||
  (now() at time zone 'America/New_York')::date::text)
 where (select auth.uid()) is not null;
$$;

-- Both revisions and the catalogue cache version, read from one snapshot.
create function public.a_list_collection_revisions() returns jsonb
 language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('library',public.a_list_library_revision(),
  'catalogue',public.a_list_collection_revision(),
  'catalogueVersion',(select catalogue_version from public.a_list_source_status where id))
 where (select auth.uid()) is not null;
$$;

-- A page and the revision it was read at, so a browser can tell later whether it is still current.
create function public.a_list_library_view(p_sort text default 'release',p_filter text default 'all',p_offset integer default 0,p_limit integer default 25,p_tracked boolean default false)
 returns jsonb language sql stable security invoker set search_path='' as $$
 select public.a_list_library_page(p_sort,p_filter,p_offset,p_limit,p_tracked)||jsonb_build_object('revision',public.a_list_library_revision());
$$;

-- The offline copy, or only its revision when the caller already holds that one.
create function public.a_list_offline_library(p_revision text default null) returns jsonb
 language sql stable security invoker set search_path='' as $$
 with current as materialized (select public.a_list_library_revision() as revision)
 select jsonb_build_object('revision',revision)||case when revision=p_revision then '{}'::jsonb
  else jsonb_build_object('library',public.a_list_export_library()->'library') end
 from current where revision is not null;
$$;

revoke all on function public.a_list_library_revision(),public.a_list_collection_revisions(),
 public.a_list_library_view(text,text,integer,integer,boolean),public.a_list_offline_library(text) from public,anon,authenticated;
grant execute on function public.a_list_library_revision(),public.a_list_collection_revisions(),
 public.a_list_library_view(text,text,integer,integer,boolean),public.a_list_offline_library(text) to authenticated;
