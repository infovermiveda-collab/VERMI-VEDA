-- Track every real OMS order payment collection as a separate dated finance event.
-- Positive amounts are collections; negative amounts are reversals/refunds.
create table if not exists public.oms_order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.oms_orders(id) on delete cascade,
  order_no text not null,
  customer text,
  payment_date timestamptz not null default now(),
  amount_delta numeric(12,2) not null check (amount_delta <> 0),
  payment_method text,
  recorded_at timestamptz not null default now()
);

create index if not exists oms_order_payments_date_idx
  on public.oms_order_payments(payment_date desc);
create index if not exists oms_order_payments_order_idx
  on public.oms_order_payments(order_id, payment_date);

alter table public.oms_order_payments enable row level security;
drop policy if exists "oms finance admins read order payments" on public.oms_order_payments;
create policy "oms finance admins read order payments"
  on public.oms_order_payments for select to authenticated
  using ((select public.oms_current_user_admin()));
grant select on public.oms_order_payments to authenticated;

-- This trigger is the only writer. It records the delta, so partial collections
-- and later refunds are represented without duplicating the order's full value.
create or replace function public.oms_record_order_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delta numeric(12,2);
begin
  if tg_op = 'INSERT' then
    v_delta := coalesce(new.paid_amount, 0);
  else
    v_delta := coalesce(new.paid_amount, 0) - coalesce(old.paid_amount, 0);
  end if;

  if v_delta <> 0 then
    insert into public.oms_order_payments
      (order_id, order_no, customer, payment_date, amount_delta, payment_method)
    values
      (new.id, new.order_no, new.customer, now(), v_delta, new.payment_method);
  end if;
  return new;
end;
$$;

drop trigger if exists oms_orders_record_payment_insert on public.oms_orders;
create trigger oms_orders_record_payment_insert
after insert on public.oms_orders
for each row execute function public.oms_record_order_payment();

drop trigger if exists oms_orders_record_payment_update on public.oms_orders;
create trigger oms_orders_record_payment_update
after update of paid_amount on public.oms_orders
for each row
when (old.paid_amount is distinct from new.paid_amount)
execute function public.oms_record_order_payment();

-- One opening collection per existing order. Use the latest recorded payment
-- event from OMS history where possible; otherwise fall back to updated_at.
insert into public.oms_order_payments
  (order_id, order_no, customer, payment_date, amount_delta, payment_method)
select
  o.id,
  o.order_no,
  o.customer,
  coalesce(
    (
      select max(nullif(h.item->>'date','')::timestamptz)
      from jsonb_array_elements(coalesce(o.history, '[]'::jsonb)) as h(item)
      where coalesce(h.item->>'text','') ilike '%payment%'
         or coalesce(h.item->>'text','') = 'Order created'
    ),
    o.updated_at,
    o.created_at
  ),
  o.paid_amount,
  o.payment_method
from public.oms_orders o
where coalesce(o.paid_amount,0) > 0
  and not exists (
    select 1 from public.oms_order_payments p where p.order_id = o.id
  );
