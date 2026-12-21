-- Shared, database-backed rate limiter for public abuse-prone endpoints
-- (signup, login, password reset, verification resend).
--
-- Why not in memory: web runs on serverless, so a per-instance Map gives each
-- instance its own counter and resets on deploy; a burst spread over instances
-- is barely limited. One atomic upsert per call here is shared by all of them.
--
-- Fixed windows. `bucket` is a caller-built key that must never contain a raw
-- address or email (the web helper salts and hashes them).
create table public.rate_limit_buckets (
  bucket text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (bucket, window_start)
);

alter table public.rate_limit_buckets enable row level security;
revoke all on public.rate_limit_buckets from anon, authenticated;
grant select, insert, update, delete on public.rate_limit_buckets to service_role;
-- Every RLS table carries the two-step policy (docs/mfa-database-enforcement.md).
select public.enforce_session_assurance_on('public.rate_limit_buckets');

-- True = allowed, false = over the limit. Service role only.
create function public.consume_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
  returns boolean
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_bucket is null or length(p_bucket) = 0 or length(p_bucket) > 200
     or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate limit arguments';
  end if;

  v_window := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  -- Occasional sweep (about 1 call in 100) so a burst never queues on a delete.
  if random() < 0.01 then
    delete from public.rate_limit_buckets where window_start < now() - interval '1 day';
  end if;

  insert into public.rate_limit_buckets (bucket, window_start, request_count)
  values (p_bucket, v_window, 1)
  on conflict (bucket, window_start)
  do update set request_count = public.rate_limit_buckets.request_count + 1
  returning request_count into v_count;

  return v_count <= p_limit;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
