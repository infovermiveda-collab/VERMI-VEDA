alter table public.oms_expenses add column if not exists payroll_month date;
create unique index if not exists oms_expenses_fe_salary_month_uidx
  on public.oms_expenses(payroll_month)
  where vendor_name='SYSTEM: FE Salary Paid' and payroll_month is not null;

create or replace function public.sync_monthly_salary_paid_expense(p_payroll_period_id uuid)
returns void language plpgsql security definer
set search_path to 'public','pg_temp'
as $function$
declare v_month date; v_total numeric(12,2); v_paid_count integer; v_paid_date date; v_label text;
begin
  if p_payroll_period_id is null then return; end if;
  select date_trunc('month',p.payroll_month)::date into v_month
  from public.vvhr_payroll_periods p where p.id=p_payroll_period_id;
  if v_month is null then return; end if;
  select coalesce(sum(pi.net_payable),0),count(*),max(pi.payment_date)
    into v_total,v_paid_count,v_paid_date
  from public.vvhr_payroll_items pi
  where pi.payroll_period_id=p_payroll_period_id and pi.payment_status='paid';
  if v_paid_count=0 or v_total<=0 then
    delete from public.oms_expenses where vendor_name='SYSTEM: FE Salary Paid' and payroll_month=v_month;
    return;
  end if;
  v_label:='Salary '||to_char(v_month,'Mon-YYYY')||' Total Salary Paid';
  insert into public.oms_expenses(expense_date,category,amount,base_amount,description,vendor_name,payment_status,paid_amount,paid_date,gst_rate,gst_amount,cgst_amount,sgst_amount,igst_amount,itc_eligible,gst_type,updated_at,payroll_month)
  values(coalesce(v_paid_date,v_month),'Salary',v_total,v_total,v_label,'SYSTEM: FE Salary Paid','Paid',v_total,coalesce(v_paid_date,current_date),0,0,0,0,0,false,'None',now(),v_month)
  on conflict(payroll_month) where vendor_name='SYSTEM: FE Salary Paid' and payroll_month is not null
  do update set expense_date=excluded.expense_date,category=excluded.category,amount=excluded.amount,base_amount=excluded.base_amount,description=excluded.description,payment_status='Paid',paid_amount=excluded.paid_amount,paid_date=excluded.paid_date,updated_at=now();
end;
$function$;

create or replace function public.sync_salary_paid_expense_from_payroll_item()
returns trigger language plpgsql security definer
set search_path to 'public','pg_temp'
as $function$
begin
  if tg_op='DELETE' then
    perform public.sync_monthly_salary_paid_expense(old.payroll_period_id);
    return old;
  end if;
  if tg_op='UPDATE' and old.payroll_period_id is distinct from new.payroll_period_id then
    perform public.sync_monthly_salary_paid_expense(old.payroll_period_id);
  end if;
  perform public.sync_monthly_salary_paid_expense(new.payroll_period_id);
  return new;
end;
$function$;

drop trigger if exists trg_sync_salary_paid_expense on public.vvhr_payroll_items;
create trigger trg_sync_salary_paid_expense after insert or update or delete
on public.vvhr_payroll_items for each row
execute function public.sync_salary_paid_expense_from_payroll_item();

do $backfill$
declare r record;
begin
  for r in select distinct payroll_period_id from public.vvhr_payroll_items where payment_status='paid'
  loop perform public.sync_monthly_salary_paid_expense(r.payroll_period_id); end loop;
end;
$backfill$;
