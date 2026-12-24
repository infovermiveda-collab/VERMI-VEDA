alter table public.oms_expenses
  add column if not exists fe_employee_id uuid references public.vvhr_employees(id),
  add column if not exists incentive_month date;

drop index if exists public.oms_expenses_system_fe_incentive_order_uidx;
create unique index if not exists oms_expenses_fe_month_uidx
  on public.oms_expenses(fe_employee_id, incentive_month)
  where vendor_name = 'SYSTEM: FE Delivery Incentive'
    and fe_employee_id is not null
    and incentive_month is not null;

create or replace function public.sync_fe_monthly_delivery_expense(p_employee_id uuid,p_month date)
returns void language plpgsql security definer
set search_path to 'public','pg_temp'
as $function$
declare v_total numeric(12,2); v_orders integer; v_name text;
begin
  if p_employee_id is null or p_month is null then return; end if;
  select coalesce(sum(i.amount),0),count(*) into v_total,v_orders
  from public.oms_fe_delivery_incentives i
  where i.employee_id=p_employee_id and i.status='earned'
    and date_trunc('month',i.earned_at at time zone 'Asia/Kolkata')::date=date_trunc('month',p_month)::date;
  if v_total<=0 or v_orders=0 then
    delete from public.oms_expenses where vendor_name='SYSTEM: FE Delivery Incentive'
      and fe_employee_id=p_employee_id and incentive_month=date_trunc('month',p_month)::date;
    return;
  end if;
  select e.full_name into v_name from public.vvhr_employees e where e.id=p_employee_id;
  insert into public.oms_expenses(expense_date,category,amount,base_amount,description,order_id,vendor_name,payment_status,paid_amount,gst_rate,gst_amount,cgst_amount,sgst_amount,igst_amount,itc_eligible,gst_type,updated_at,fe_employee_id,incentive_month)
  values(date_trunc('month',p_month)::date,'FE Delivery Charges',v_total,v_total,
    'Monthly FE delivery incentive - '||coalesce(v_name,'FE')||' - '||v_orders||' deliveries',
    null,'SYSTEM: FE Delivery Incentive','Pending',0,0,0,0,0,0,false,'None',now(),p_employee_id,date_trunc('month',p_month)::date)
  on conflict(fe_employee_id,incentive_month)
    where vendor_name='SYSTEM: FE Delivery Incentive' and fe_employee_id is not null and incentive_month is not null
  do update set expense_date=excluded.expense_date,category=excluded.category,amount=excluded.amount,
    base_amount=excluded.base_amount,description=excluded.description,updated_at=now();
end;
$function$;

create or replace function public.sync_fe_delivery_expense_from_ledger()
returns trigger language plpgsql security definer
set search_path to 'public','pg_temp'
as $function$
begin
  if tg_op='DELETE' then
    perform public.sync_fe_monthly_delivery_expense(old.employee_id,date_trunc('month',old.earned_at at time zone 'Asia/Kolkata')::date);
    return old;
  end if;
  if tg_op='UPDATE' and (old.employee_id is distinct from new.employee_id or
    date_trunc('month',old.earned_at at time zone 'Asia/Kolkata')::date is distinct from
    date_trunc('month',new.earned_at at time zone 'Asia/Kolkata')::date) then
    perform public.sync_fe_monthly_delivery_expense(old.employee_id,date_trunc('month',old.earned_at at time zone 'Asia/Kolkata')::date);
  end if;
  perform public.sync_fe_monthly_delivery_expense(new.employee_id,date_trunc('month',new.earned_at at time zone 'Asia/Kolkata')::date);
  return new;
end;
$function$;

drop trigger if exists trg_sync_fe_monthly_delivery_expense on public.oms_fe_delivery_incentives;
create trigger trg_sync_fe_monthly_delivery_expense after insert or update or delete
on public.oms_fe_delivery_incentives for each row execute function public.sync_fe_delivery_expense_from_ledger();

create or replace function public.sync_fe_delivery_incentive()
returns trigger language plpgsql security definer
set search_path to 'public'
as $function$
declare v_employee_id uuid; v_earned_at timestamptz;
begin
  if new.delivery_status='Delivered' and new.assigned_fe is not null then
    select e.id into v_employee_id from public.oms_profiles p
    join public.vvhr_employees e on e.auth_user_id=p.user_id
    where p.user_id=new.assigned_fe and p.role='fe' and p.active=true
      and e.employment_status in ('active','probation')
      and upper(trim(coalesce(e.designation,''))) in ('FE','FIELD EXECUTIVE') limit 1;
    if v_employee_id is not null then
      v_earned_at:=coalesce(new.delivered_at,now());
      insert into public.oms_fe_delivery_incentives(order_id,assigned_fe,employee_id,amount,earned_at,status,updated_at)
      values(new.id,new.assigned_fe,v_employee_id,50,v_earned_at,'earned',now())
      on conflict(order_id) do update set assigned_fe=excluded.assigned_fe,employee_id=excluded.employee_id,
        amount=50,
        earned_at=case when public.oms_fe_delivery_incentives.status='earned'
          and public.oms_fe_delivery_incentives.assigned_fe=excluded.assigned_fe
          then public.oms_fe_delivery_incentives.earned_at else excluded.earned_at end,
        status='earned',updated_at=now();
    else
      update public.oms_fe_delivery_incentives set status='reversed',updated_at=now() where order_id=new.id;
    end if;
  else
    update public.oms_fe_delivery_incentives set status='reversed',updated_at=now() where order_id=new.id;
  end if;
  return new;
end;
$function$;

delete from public.oms_expenses where vendor_name='SYSTEM: FE Delivery Incentive';
do $backfill$
declare r record;
begin
  for r in select distinct employee_id,date_trunc('month',earned_at at time zone 'Asia/Kolkata')::date as month_start
    from public.oms_fe_delivery_incentives where status='earned'
  loop
    perform public.sync_fe_monthly_delivery_expense(r.employee_id,r.month_start);
  end loop;
end;
$backfill$;
