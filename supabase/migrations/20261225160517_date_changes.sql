-- When each account last dismissed its summary of changed dates. It opens with the past week for
-- accounts that already exist; new accounts start from the day they join.
alter table public.a_list_accounts add column date_changes_seen_at timestamptz not null default now()-interval '7 days';
alter table public.a_list_accounts alter column date_changes_seen_at set default now();

-- What moved for the caller's To Watch films since then: each release's date before and now, however
-- many times it changed in between. A date that moved and moved back is not a change, nor is a new
-- source or service, nor a date that had already passed and still has.
create function public.a_list_date_changes() returns jsonb
 language sql stable security invoker set search_path='' as $$
 with recent as (
  select h.id,h.movie_id,h.kind,h.changed_at,
   case when h.previous->>'confidence' in ('listed','rumored') then h.previous end as previous,
   case when h.current->>'confidence' in ('listed','rumored') then h.current end as current
  from public.a_list_accounts a
  join public.a_list_library l on l.user_id=a.id
  join public.a_list_release_history h on h.movie_id=l.movie_id
   and h.changed_at>greatest(a.date_changes_seen_at,l.added_at,now()-interval '30 days')
  where a.id=(select auth.uid()) and l.watched_at is null and l.downloaded_at is null
 ), net as (
  select movie_id,kind,max(changed_at) as changed_at,
   (array_agg(previous order by changed_at,id))[1] as previous,
   (array_agg(current order by changed_at desc,id desc))[1] as current
  from recent group by movie_id,kind
 ), shown as (
  select n.* from net n
  where (n.previous->>'date',n.previous->>'confidence') is distinct from (n.current->>'date',n.current->>'confidence')
   and (n.previous is null or greatest(n.previous->>'date',n.current->>'date')>=to_char(now() at time zone 'America/New_York','YYYY-MM-DD'))
 ), films as (
  select s.movie_id,max(s.changed_at) as changed_at,
   jsonb_agg(jsonb_build_object('kind',s.kind,
    'previous',case when s.previous is not null then jsonb_build_object('date',s.previous->>'date','confidence',s.previous->>'confidence') end,
    'current',case when s.current is not null then jsonb_build_object('date',s.current->>'date','confidence',s.current->>'confidence') end,
    'platform',coalesce(s.current,s.previous)->>'platform')
    order by coalesce(s.current,s.previous)->>'date',s.kind) as changes
  from shown s group by s.movie_id
 ), listed as (
  select f.changed_at,f.movie_id,f.changes,
   a_list_private.verified_movie(m.movie)||jsonb_build_object('tracked',l.tracked,'addedAt',l.added_at,'watchedAt',null,'downloadedAt',null,'saved',true) as movie
  from films f join public.a_list_movies m on m.id=f.movie_id
  join public.a_list_library l on l.movie_id=f.movie_id and l.user_id=(select auth.uid())
  where m.movie->>'mediaType' is distinct from 'series'
  order by f.changed_at desc,f.movie_id collate "C" limit 50
 )
 -- `through` covers every change this answer took into account, including those it left out.
 select jsonb_build_object(
  'through',(select to_char(max(changed_at) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') from recent),
  'films',coalesce((select jsonb_agg(jsonb_build_object('movie',movie,'changes',changes)
   order by changed_at desc,movie_id collate "C") from listed),'[]'::jsonb));
$$;

-- Dismissing never moves the time backwards, or past the present.
create function public.a_list_dismiss_date_changes(p_through timestamptz) returns void
 language sql volatile security invoker set search_path='' as $$
 update public.a_list_accounts set date_changes_seen_at=least(p_through,now())
 where id=(select auth.uid()) and date_changes_seen_at<least(p_through,now());
$$;

create or replace function public.a_list_library_view(p_sort text default 'release',p_filter text default 'all',p_offset integer default 0,p_limit integer default 25,p_tracked boolean default false)
 returns jsonb language sql stable security invoker set search_path='' as $$
 select public.a_list_library_page(p_sort,p_filter,p_offset,p_limit,p_tracked)
  ||jsonb_build_object('revision',public.a_list_library_revision(),'dateChanges',public.a_list_date_changes());
$$;

revoke all on function public.a_list_date_changes(),public.a_list_dismiss_date_changes(timestamptz) from public,anon,authenticated;
grant execute on function public.a_list_date_changes(),public.a_list_dismiss_date_changes(timestamptz) to authenticated;
