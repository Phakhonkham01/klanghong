-- 0011 · Automatic QR payments through the merchant payment API.
--  * pay_orders: one row per QR. Server-only (RLS on, no policies, no grants).
--  * payments.source gains 'auto': approved by the bank's confirmation, no slip.
--  * settle_pay_order: turns a confirmed order into paid weeks, exactly once.

create table if not exists public.pay_orders (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete restrict,
  week_count int not null check (week_count between 1 and 7),
  weekly_amount bigint not null check (weekly_amount > 0),
  -- What the QR asks for: week_count × weekly_amount, plus a few kip when that sum is taken.
  amount bigint not null check (amount > 0),
  gateway_id text null unique,
  qr_image text null,
  status text not null default 'creating'
    check (status in ('creating', 'pending', 'success', 'expired', 'cancelled', 'failed')),
  expires_at timestamptz null,
  settled_at timestamptz null,
  created_at timestamptz not null default now()
);
create index if not exists pay_orders_student_status on public.pay_orders (student_id, status);
alter table public.pay_orders enable row level security;
revoke all on public.pay_orders from anon, authenticated;

-- Students still cannot create 'auto' rows themselves: payments_before_insert rewrites any
-- signed-in caller's source to 'transfer' (or 'cash' for the committee).
alter table public.payments drop constraint if exists payments_source_check;
alter table public.payments add constraint payments_source_check
  check (source in ('transfer', 'cash', 'auto'));
alter table public.payments drop constraint if exists payments_slip_required;
alter table public.payments add constraint payments_slip_required check (
  source in ('cash', 'auto') or (slip_path is not null and slip_sha256 is not null)
);

create or replace function public.settle_pay_order(p_order uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  o public.pay_orders;
  w date;
  last_week date := public.week_monday(public.vientiane_today()) + 42;
  filled int := 0;
  credited bigint := 0;
  part bigint;
begin
  select * into o from public.pay_orders where id = p_order for update;
  if not found then return 'missing'; end if;
  if o.settled_at is not null then return 'already'; end if;
  -- Two orders of one student settle one after the other.
  perform 1 from public.profiles where id = o.student_id for update;

  -- Oldest open weeks first, as for any payment.
  select public.week_monday(start_date) into w from public.settings where id = 1;
  while w <= last_week and filled < o.week_count loop
    if not exists (
      select 1 from public.payments
      where student_id = o.student_id and week_start = w and status in ('pending', 'approved')
    ) then
      -- The few extra kip go on the first week, so the fund matches the bank.
      part := o.weekly_amount
        + case when filled = 0 then o.amount - o.weekly_amount * o.week_count else 0 end;
      insert into public.payments
        (student_id, week_start, amount, source, status, transfer_ref, reviewed_at)
      values (o.student_id, w, part, 'auto', 'approved', left(o.gateway_id, 64), now());
      filled := filled + 1;
      credited := credited + part;
    end if;
    w := w + 7;
  end loop;

  update public.pay_orders set status = 'success', settled_at = now() where id = o.id;
  -- "unallocated" above zero means money arrived with no open week left for it.
  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (null, 'auto_payment', 'pay_order', o.id::text, jsonb_build_object(
    'student_id', o.student_id, 'amount', o.amount, 'weeks', filled,
    'unallocated', o.amount - credited));
  return 'settled';
end
$$;

revoke all on function public.settle_pay_order(uuid) from public, anon, authenticated;
grant execute on function public.settle_pay_order(uuid) to service_role;
