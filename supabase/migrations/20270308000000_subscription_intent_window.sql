-- A purchase intent is only checked when a subscription is FIRST seen (a renewal or
-- restore of a known subscription never re-checks expiry). The first sighting can be
-- hours or days after the intent when Apple asks a parent to approve the purchase (Ask to
-- Buy) or the payment is pending, so a 30 minute window would silently drop a real,
-- paid purchase. Widen the default to 3 days. Additive: existing intents keep their
-- stored expiry; nothing is granted by an intent on its own.
alter table public.subscription_purchase_intents
  alter column expires_at set default now() + interval '3 days';
