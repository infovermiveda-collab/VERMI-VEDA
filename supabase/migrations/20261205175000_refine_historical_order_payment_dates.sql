-- Historical OMS rows only stored the latest paid_amount, not a separate payment timestamp.
-- Use the last OMS history event as the best available date for the opening collection.
-- New collections are timestamped precisely by the trigger going forward.
update public.oms_order_payments p
set payment_date = coalesce(
  nullif(o.history -> -1 ->> 'date','')::timestamptz,
  o.updated_at,
  o.created_at
)
from public.oms_orders o
where o.id = p.order_id
  and p.recorded_at <= now()
  and coalesce(o.paid_amount,0) > 0;