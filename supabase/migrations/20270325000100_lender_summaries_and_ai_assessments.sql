-- Two services sold only through OneLedger Credits (owner, 18 December 2026). Both DARK.
--
--   lender_summaries  the "specialized financial report" (lender summary; cost in credit_costs): a factual summary for a
--                     loan or rental application over 3, 6 or 12 months, built only from the
--                     Space's recorded transactions. Rendered to PDF from the stored figures.
--   ai_assessments    the "AI financial assessment" (cost in credit_costs): an on-demand assessment written
--                     by the AI model from sanitized facts, stored only once it has passed
--                     validation.
--
-- Same RLS posture as statement_packs: authenticated may SELECT (and DELETE) rows of Spaces they
-- belong to; rows are written by the service role after the web server has checked membership and
-- the credit charge. Each row is keyed by (workspace_id, client_token), so a repeated request
-- returns the stored result and is never charged or generated twice.
--
-- What applying this changes for anyone today: NOTHING. Two empty tables; the web entry points are
-- behind LENDER_SUMMARY_ENABLED and AI_ASSESSMENT_ENABLED (both unset), and both services refuse to
-- run unless the credit charge succeeds (credits are off).
--
-- ROLLBACK: drop table public.ai_assessments; drop table public.lender_summaries;

create table public.lender_summaries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  client_token uuid not null,
  months integer not null check (months in (3, 6, 12)),
  period_start date not null,
  period_end date not null,
  timezone text not null check (length(timezone) between 1 and 64),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- The figures shown in the PDF, as computed when it was requested. The PDF is rendered from these,
  -- so a download always shows exactly what was charged for.
  figures jsonb not null,
  created_at timestamptz not null default now(),
  constraint lender_summaries_period check (period_end >= period_start),
  constraint lender_summaries_request_key unique (workspace_id, client_token)
);
comment on table public.lender_summaries is
  'Specialized financial report (credits service specialized_report): a factual lender summary. Written by the service role after membership and the credit charge are checked; members may read and delete.';
create index idx_lender_summaries_workspace_created on public.lender_summaries (workspace_id, created_at desc);

create table public.ai_assessments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  client_token uuid not null,
  period_start date not null,
  period_end date not null,
  -- The validated assessment (headline, observations), never the raw model output.
  assessment jsonb not null,
  provider text not null check (provider in ('anthropic', 'openai')),
  model text not null check (length(model) between 1 and 100),
  created_at timestamptz not null default now(),
  constraint ai_assessments_period check (period_end >= period_start),
  constraint ai_assessments_request_key unique (workspace_id, client_token)
);
comment on table public.ai_assessments is
  'AI financial assessment (credits service ai_assessment). Only validated assessments are stored. Written by the service role after membership and the credit charge are checked; members may read and delete.';
create index idx_ai_assessments_workspace_created on public.ai_assessments (workspace_id, created_at desc);

alter table public.lender_summaries enable row level security;
alter table public.ai_assessments enable row level security;

revoke all on public.lender_summaries, public.ai_assessments from anon, authenticated;
grant select, delete on public.lender_summaries, public.ai_assessments to authenticated;
grant select, insert, delete on public.lender_summaries, public.ai_assessments to service_role;

create policy lender_summaries_select_member on public.lender_summaries
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy lender_summaries_delete_member on public.lender_summaries
  for delete to authenticated using (public.is_workspace_member(workspace_id, 'member'));
create policy ai_assessments_select_member on public.ai_assessments
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy ai_assessments_delete_member on public.ai_assessments
  for delete to authenticated using (public.is_workspace_member(workspace_id, 'member'));

-- Same MFA assurance rule as every customer-readable table (docs/mfa-database-enforcement.md).
select public.enforce_session_assurance_on('public.lender_summaries');
select public.enforce_session_assurance_on('public.ai_assessments');
