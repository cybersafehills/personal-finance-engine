-- Allowances for the stored 'free' tier, owner-approved 2026-12-10.
--
-- Data only. Enforcement stays OFF (plan_enforcement_controls.enforce = false), so applying
-- this changes nothing for anyone. Free is deliberately below personal_plus (5/5/3), so
-- upgrading never reduces an allowance. When enforcement is turned on, a Free workspace
-- already above these keeps everything and only cannot add more.
insert into public.plan_limit_rules (plan, kind, max_count) values
  ('free', 'wallets', 2),
  ('free', 'budgets', 2),
  ('free', 'goals', 1);
