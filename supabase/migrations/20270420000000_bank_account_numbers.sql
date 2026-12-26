-- The number of a person's own bank account, kept with the wallet.
--
-- Two uses, two values:
--   * the full number, so the owner can pick "my Equity account" when sending
--     money and have the number filled in. It lives in its own table because
--     everyone in a Space can read public.accounts and public.trusted_recipients;
--     only the person who owns the account may read this.
--   * its last four digits, in financial_sources.masked_identifier (which never
--     holds a full number), so a bank message that quotes them reaches the right
--     one of two accounts at the same bank.
--
-- create_supported_wallet keeps its four arguments: the released app calls it.

create table public.wallet_account_numbers (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  -- Spaces removed, otherwise as typed: leading zeroes and separators matter.
  account_number text not null
    check (account_number ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{2,62}[A-Za-z0-9]$'
           and account_number ~ '[0-9]'),
  updated_at timestamptz not null default now()
);
comment on table public.wallet_account_numbers is
  'The full number of a bank account, readable only by the person who owns that account. Written only through set_wallet_account_number and create_bank_wallet. Never log it.';

create index wallet_account_numbers_owner on public.wallet_account_numbers (owner_user_id, workspace_id);
create index wallet_account_numbers_workspace on public.wallet_account_numbers (workspace_id);

alter table public.wallet_account_numbers enable row level security;
revoke all on public.wallet_account_numbers from public, anon, authenticated;
grant select on public.wallet_account_numbers to authenticated;
grant all on public.wallet_account_numbers to service_role;

create policy wallet_account_numbers_select_own on public.wallet_account_numbers
  for select to authenticated
  using (owner_user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

select public.enforce_session_assurance_on('public.wallet_account_numbers');

-- Saves, changes or (with an empty number) removes the number of one's own bank account.
create function public.set_wallet_account_number(p_workspace_id uuid, p_account_id uuid, p_number text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source uuid;
  v_number text := nullif(regexp_replace(coalesce(p_number, ''), '\s', '', 'g'), '');
  v_digits text := regexp_replace(coalesce(p_number, ''), '[^0-9]', '', 'g');
begin
  perform public.require_sensitive_assurance();
  select s.id into v_source
  from public.accounts a
  join public.financial_sources s on s.id = a.financial_source_id
  where a.id = p_account_id and a.workspace_id = p_workspace_id
    and a.provider = 'bank' and a.archived_at is null
    and s.owner_user_id = auth.uid()
    and public.is_workspace_member(p_workspace_id, 'member')
  for update of a, s;
  if not found then
    raise exception 'wallet_not_found' using errcode = 'P0002';
  end if;

  if v_number is null then
    delete from public.wallet_account_numbers where account_id = p_account_id;
    update public.financial_sources set masked_identifier = null where id = v_source;
    return;
  end if;
  if v_number !~ '^[A-Za-z0-9][A-Za-z0-9./_-]{2,62}[A-Za-z0-9]$' or length(v_digits) < 4 then
    raise exception 'invalid_account_number' using errcode = '22023';
  end if;

  insert into public.wallet_account_numbers (account_id, workspace_id, owner_user_id, account_number)
  values (p_account_id, p_workspace_id, auth.uid(), v_number)
  on conflict (account_id) do update
    set account_number = excluded.account_number, owner_user_id = excluded.owner_user_id, updated_at = now();
  update public.financial_sources set masked_identifier = '•••• ' || right(v_digits, 4) where id = v_source;
end;
$$;
revoke all on function public.set_wallet_account_number(uuid, uuid, text) from public, anon;
grant execute on function public.set_wallet_account_number(uuid, uuid, text) to authenticated;

-- A bank account and its number in one step: neither is kept if the other is refused.
create function public.create_bank_wallet(p_workspace_id uuid, p_name text, p_currency text, p_number text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  v_account := public.create_supported_wallet(p_workspace_id, p_name, 'bank', p_currency);
  perform public.set_wallet_account_number(p_workspace_id, v_account, p_number);
  return v_account;
end;
$$;
revoke all on function public.create_bank_wallet(uuid, text, text, text) from public, anon;
grant execute on function public.create_bank_wallet(uuid, text, text, text) to authenticated;

-- Sign-up and the website add an account without the record that says whose it
-- is. Bank messages are only sent to a wallet whose owner is known, so a bank
-- account added there received none, and could not hold a number. Give it that
-- record as it is added, the way create_supported_wallet and pairing do.
create function public.trg_bank_account_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and exists (select 1 from public.workspaces w where w.id = new.workspace_id and w.kind in ('personal', 'organization'))
    and public.is_workspace_member(new.workspace_id, 'owner') then
    perform public._ensure_account_financial_source(auth.uid(), new.workspace_id, new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.trg_bank_account_source() from public, anon, authenticated;
create trigger bank_account_source after insert on public.accounts
  for each row when (new.provider = 'bank' and new.financial_source_id is null)
  execute function public.trg_bank_account_source();
