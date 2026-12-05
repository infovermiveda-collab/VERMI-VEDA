alter table public.oms_expenses
  add column if not exists gst_type text not null default 'None',
  add column if not exists paid_amount numeric(12,2) not null default 0;
alter table public.oms_finance_income
  add column if not exists gst_type text not null default 'None';

drop policy if exists "oms active users write finance audit" on public.oms_finance_audit;
create policy "oms active users write finance audit"
  on public.oms_finance_audit for insert to authenticated
  with check (changed_by = (select auth.uid()) and (select public.oms_current_user_active()));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('finance-documents','finance-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists "finance admins read finance documents" on storage.objects;
create policy "finance admins read finance documents" on storage.objects
for select to authenticated using (bucket_id='finance-documents' and (select public.oms_current_user_admin()));
drop policy if exists "finance admins upload finance documents" on storage.objects;
create policy "finance admins upload finance documents" on storage.objects
for insert to authenticated with check (bucket_id='finance-documents' and (select public.oms_current_user_admin()));
drop policy if exists "finance admins update finance documents" on storage.objects;
create policy "finance admins update finance documents" on storage.objects
for update to authenticated using (bucket_id='finance-documents' and (select public.oms_current_user_admin()))
with check (bucket_id='finance-documents' and (select public.oms_current_user_admin()));
drop policy if exists "finance admins delete finance documents" on storage.objects;
create policy "finance admins delete finance documents" on storage.objects
for delete to authenticated using (bucket_id='finance-documents' and (select public.oms_current_user_admin()));
