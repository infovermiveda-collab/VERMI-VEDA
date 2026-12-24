-- Backfill historical delivered-order incentives for currently mapped active FEs.
-- Idempotent: one incentive and one system expense per order.
insert into public.oms_fe_delivery_incentives(order_id,assigned_fe,employee_id,amount,earned_at,status)
select o.id,o.assigned_fe,e.id,50,coalesce(o.delivered_at,o.updated_at),'earned'
from public.oms_orders o
join public.oms_profiles p on p.user_id=o.assigned_fe and p.role='fe' and p.active=true
join public.vvhr_employees e on e.auth_user_id=o.assigned_fe
where o.delivery_status='Delivered'
  and coalesce(o.delivered_at,o.updated_at) is not null
  and e.employment_status in ('active','probation')
  and lower(coalesce(e.designation,'')) in ('field executive','fe')
  and not exists(select 1 from public.oms_fe_delivery_incentives i where i.order_id=o.id);

insert into public.oms_expenses(
  expense_date,category,amount,base_amount,description,order_id,vendor_name,
  payment_status,paid_amount,gst_rate,gst_amount,cgst_amount,sgst_amount,igst_amount,
  itc_eligible,gst_type,updated_at
)
select coalesce((coalesce(o.delivered_at,o.updated_at) at time zone 'Asia/Kolkata')::date,o.order_date),
       'FE Delivery Charges',i.amount,i.amount,
       'Historical FE delivery incentive @ ₹50 per delivered order',
       o.id,'SYSTEM: FE Delivery Incentive','Pending',0,0,0,0,0,0,false,'None',now()
from public.oms_fe_delivery_incentives i
join public.oms_orders o on o.id=i.order_id
where i.status='earned'
  and not exists(select 1 from public.oms_expenses x where x.order_id=o.id and x.vendor_name='SYSTEM: FE Delivery Incentive');
