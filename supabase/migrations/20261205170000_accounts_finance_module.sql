-- Vermi Veda Accounts & Finance module (additive; preserves existing OMS data)
alter table public.oms_expenses
  add column if not exists vendor_name text,
  add column if not exists invoice_no text,
  add column if not exists base_amount numeric(12,2) not null default 0,
  add column if not exists gst_rate numeric(5,2) not null default 0,
  add column if not exists gst_amount numeric(12,2) not null default 0,
  add column if not exists cgst_amount numeric(12,2) not null default 0,
  add column if not exists sgst_amount numeric(12,2) not null default 0,
  add column if not exists igst_amount numeric(12,2) not null default 0,
  add column if not exists supplier_gstin text,
  add column if not exists itc_eligible boolean not null default false,
  add column if not exists payment_mode text,
  add column if not exists payment_status text not null default 'Paid',
  add column if not exists paid_date date,
  add column if not exists attachment_url text,
  add column if not exists remarks text,
  add column if not exists updated_at timestamptz not null default now();

update public.oms_expenses
set base_amount = amount
where base_amount = 0 and amount > 0;

alter table public.oms_expenses
  drop constraint if exists oms_expenses_payment_status_check;
alter table public.oms_expenses
  add constraint oms_expenses_payment_status_check
  check (payment_status in ('Paid','Pending','Partially Paid'));

create table if not exists public.oms_finance_income (
  id uuid primary key default gen_random_uuid(),
  income_date date not null default current_date,
  source text not null check (source in ('Meesho','Flipkart','Amazon','Website','Other')),
  reference_no text,
  customer_name text,
  invoice_no text,
  gross_amount numeric(12,2) not null default 0 check (gross_amount >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  refund_amount numeric(12,2) not null default 0 check (refund_amount >= 0),
  taxable_amount numeric(12,2) not null default 0 check (taxable_amount >= 0),
  gst_rate numeric(5,2) not null default 0,
  gst_amount numeric(12,2) not null default 0 check (gst_amount >= 0),
  cgst_amount numeric(12,2) not null default 0,
  sgst_amount numeric(12,2) not null default 0,
  igst_amount numeric(12,2) not null default 0,
  marketplace_fee numeric(12,2) not null default 0,
  shipping_fee numeric(12,2) not null default 0,
  other_charges numeric(12,2) not null default 0,
  tds_amount numeric(12,2) not null default 0,
  tcs_amount numeric(12,2) not null default 0,
  net_settlement_amount numeric(12,2) not null default 0,
  amount_received numeric(12,2) not null default 0,
  pending_amount numeric(12,2) not null default 0,
  payment_status text not null default 'Pending' check (payment_status in ('Received','Pending','Partially Received')),
  payment_mode text,
  settlement_date date,
  remarks text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists oms_finance_income_source_reference_uidx
  on public.oms_finance_income(source, reference_no)
  where reference_no is not null and length(trim(reference_no)) > 0;
create index if not exists oms_finance_income_date_idx on public.oms_finance_income(income_date desc);
create index if not exists oms_expenses_date_idx on public.oms_expenses(expense_date desc);

alter table public.oms_finance_income enable row level security;
drop policy if exists "oms finance admin manages income" on public.oms_finance_income;
create policy "oms finance admin manages income"
  on public.oms_finance_income for all to authenticated
  using ((select public.oms_current_user_admin()))
  with check ((select public.oms_current_user_admin()));

drop policy if exists "oms finance admin manages audit" on public.oms_finance_audit;
create table if not exists public.oms_finance_audit (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data jsonb,
  new_data jsonb,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.oms_finance_audit enable row level security;
create policy "oms finance admin manages audit"
  on public.oms_finance_audit for all to authenticated
  using ((select public.oms_current_user_admin()))
  with check ((select public.oms_current_user_admin()));

create or replace function public.oms_finance_audit_row()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.oms_finance_audit(table_name,record_id,action,new_data,changed_by)
    values (tg_table_name,new.id,'INSERT',to_jsonb(new),auth.uid());
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.oms_finance_audit(table_name,record_id,action,old_data,new_data,changed_by)
    values (tg_table_name,new.id,'UPDATE',to_jsonb(old),to_jsonb(new),auth.uid());
    return new;
  else
    insert into public.oms_finance_audit(table_name,record_id,action,old_data,changed_by)
    values (tg_table_name,old.id,'DELETE',to_jsonb(old),auth.uid());
    return old;
  end if;
end;
$$;

drop trigger if exists oms_finance_income_audit on public.oms_finance_income;
create trigger oms_finance_income_audit
after insert or update or delete on public.oms_finance_income
for each row execute function public.oms_finance_audit_row();

drop trigger if exists oms_finance_expenses_audit on public.oms_expenses;
create trigger oms_finance_expenses_audit
after insert or update or delete on public.oms_expenses
for each row execute function public.oms_finance_audit_row();

grant select, insert, update, delete on public.oms_finance_income to authenticated;
grant select, insert, update, delete on public.oms_finance_audit to authenticated;
