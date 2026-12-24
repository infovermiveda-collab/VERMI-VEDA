alter table public.vvhr_payroll_items
  add column if not exists paid_days_override boolean not null default false;
