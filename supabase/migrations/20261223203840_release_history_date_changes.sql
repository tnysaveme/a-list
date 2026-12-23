-- "Date changes" records what a viewer would notice: a date, its certainty or its service.
-- The page that supplied an identical window is provenance, so swapping it is not a change.
create or replace function a_list_private.record_release_history() returns trigger language plpgsql security invoker set search_path='' as $$
declare kind_value text; before_value jsonb; after_value jsonb; before_release jsonb; after_release jsonb; why text; revision_value text;
begin
 foreach kind_value in array array['Digital','PVOD','Subscription'] loop
  before_release:=null;
  if tg_op='UPDATE' then select r into before_release from jsonb_array_elements(a_list_private.verified_movie(old.movie)->'releases') r where r->>'kind'=kind_value limit 1; end if;
  select r into after_release from jsonb_array_elements(a_list_private.verified_movie(new.movie)->'releases') r where r->>'kind'=kind_value limit 1;
  before_value:=a_list_private.release_history_value(before_release);after_value:=a_list_private.release_history_value(after_release);
  if (before_value-array['checkedAt','identityMethod','source','sourceName']) is not distinct from (after_value-array['checkedAt','identityMethod','source','sourceName']) then continue; end if;
  why:=case when before_value is null then 'listed' when after_value is null then 'withdrawn'
   when before_value->>'date' is distinct from after_value->>'date' then 'date_changed'
   when before_value->>'confidence' is distinct from after_value->>'confidence' then 'confidence_changed' else 'platform_changed' end;
  select p.modified_at::text into revision_value from public.a_list_wts_profiles p
   where p.source=coalesce(after_release,before_release)->>'source' or p.source=coalesce(after_release,before_release)->>'filmIdentitySource' order by p.modified_at desc limit 1;
  insert into public.a_list_release_history(movie_id,kind,previous,current,reason,source_revision) values(new.id,kind_value,before_value,after_value,why,revision_value);
 end loop;
 delete from public.a_list_release_history h where h.movie_id=new.id and
  (h.changed_at<now()-interval '180 days' or h.id not in(select id from public.a_list_release_history where movie_id=new.id order by changed_at desc,id desc limit 50));
 return null;
end;
$$;
revoke all on function a_list_private.record_release_history() from public,anon,authenticated;
grant execute on function a_list_private.record_release_history() to service_role;

-- Rows written before this migration stay stored and age out; the page leaves out source-only
-- swaps, and the back-and-forth between a film's page and an announcement about it.
create or replace function public.a_list_release_history_page(p_id text) returns jsonb language sql stable security invoker set search_path='' as $$
 with recent as (
  select h.* from public.a_list_release_history h join public.a_list_movies m on m.id=h.movie_id
  where h.movie_id=p_id and h.changed_at>=now()-interval '180 days' and m.movie->>'mediaType' is distinct from 'series'
 ), shown as (
  select h.*,case when h.reason='source_changed' and h.previous->>'confidence' is distinct from h.current->>'confidence' then 'confidence_changed' else h.reason end why
  from recent h
  where (h.previous-array['checkedAt','identityMethod','source','sourceName']) is distinct from (h.current-array['checkedAt','identityMethod','source','sourceName'])
  and not (h.previous->>'sourceName'='When To Stream' and h.current->>'sourceName'='When To Stream' and h.previous->>'source'<>h.current->>'source'
   and exists(select 1 from recent back where back.kind=h.kind and back.previous->>'source'=h.current->>'source' and back.current->>'source'=h.previous->>'source'))
  order by h.changed_at desc,h.id desc limit 12
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'kind',kind,'previous',previous,'current',current,'changedAt',changed_at,'reason',why,'sourceRevision',source_revision) order by changed_at desc,id desc),'[]'::jsonb) from shown;
$$;
revoke all on function public.a_list_release_history_page(text) from public,anon;
grant execute on function public.a_list_release_history_page(text) to authenticated,service_role;
