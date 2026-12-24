-- Allow an approved payroll's payment status/date to be recorded without unlocking salary data.
create or replace function public.vvhr_guard_payroll_item_lock()
returns trigger
language plpgsql
set search_path to 'public','pg_temp'
as $function$
declare
  v_period_id uuid;
  v_status text;
  v_old_period_status text;
begin
  v_period_id := case when tg_op='DELETE' then old.payroll_period_id else new.payroll_period_id end;
  select status into v_status
  from public.vvhr_payroll_periods
  where id = v_period_id;

  if v_status = 'approved' and tg_op = 'UPDATE' then
    if (to_jsonb(old) - 'payment_status' - 'payment_date')
       is distinct from
       (to_jsonb(new) - 'payment_status' - 'payment_date') then
      raise exception 'Payroll period is approved; only payment status and payment date can be updated';
    end if;
    if old.payroll_period_id is distinct from new.payroll_period_id then
      raise exception 'Approved payroll items cannot be moved';
    end if;
    if new.payment_status not in ('pending','paid') then
      raise exception 'Invalid payment status for approved payroll';
    end if;
    return new;
  end if;

  if v_status in ('approved','paid','locked') then
    raise exception 'Payroll period is %, payroll items cannot be changed', v_status;
  end if;

  if tg_op='UPDATE' and old.payroll_period_id is distinct from new.payroll_period_id then
    select status into v_old_period_status
    from public.vvhr_payroll_periods
    where id = old.payroll_period_id;
    if v_old_period_status in ('approved','paid','locked') then
      raise exception 'Source payroll period is %, payroll items cannot be moved', v_old_period_status;
    end if;
  end if;

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;