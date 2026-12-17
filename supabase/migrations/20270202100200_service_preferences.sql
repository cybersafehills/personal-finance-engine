-- Extend existing favourites and moderated suggestion queue; no parallel directory.
alter table public.service_favourites add column sort_position integer check (sort_position between 0 and 49);
grant update(sort_position) on public.service_favourites to authenticated;

create function public.reorder_service_favourites(p_ids uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 50
     or cardinality(p_ids) <> (select count(distinct id) from unnest(p_ids) id) then
    raise exception 'invalid_favourites' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('service-favourites:' || auth.uid()::text, 0));
  if (select count(*) from public.service_favourites where user_id=auth.uid() and service_code_id=any(p_ids)) <> cardinality(p_ids) then
    raise exception 'invalid_favourites' using errcode = '22023';
  end if;
  update public.service_favourites f set sort_position = p.pos::integer - 1
  from unnest(p_ids) with ordinality p(id,pos)
  where f.user_id=auth.uid() and f.service_code_id=p.id;
end; $$;
revoke all on function public.reorder_service_favourites(uuid[]) from public;
grant execute on function public.reorder_service_favourites(uuid[]) to authenticated, service_role;


-- Reuse the existing moderated directory_suggestions queue and serialize its limit.
create or replace function public.enforce_directory_suggestion_rate_limit()
returns trigger
language plpgsql
as $$
declare
  recent_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('directory-suggestions:' || new.suggester_user_id::text, 0));
  select count(*) into recent_count
  from public.directory_suggestions
  where suggester_user_id = new.suggester_user_id
    and status = 'open'
    and created_at > now() - interval '1 hour';

  if recent_count >= 5 then
    raise exception 'rate_limited: too many open suggestions from this user in the last hour'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_directory_suggestion_rate_limit() from public;

