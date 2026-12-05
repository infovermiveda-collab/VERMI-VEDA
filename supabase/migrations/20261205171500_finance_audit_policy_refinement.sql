-- Keep finance audit inserts available to active OMS users for legacy expense-trigger compatibility,
-- while restricting audit reads and record changes to administrators.
drop policy if exists "oms finance admin manages audit" on public.oms_finance_audit;
drop policy if exists "oms active users write finance audit" on public.oms_finance_audit;
create policy "oms finance admins read audit"
  on public.oms_finance_audit for select to authenticated
  using ((select public.oms_current_user_admin()));
create policy "oms active users write finance audit"
  on public.oms_finance_audit for insert to authenticated
  with check (changed_by = (select auth.uid()) and (select public.oms_current_user_active()));
create policy "oms finance admins update audit"
  on public.oms_finance_audit for update to authenticated
  using ((select public.oms_current_user_admin()))
  with check ((select public.oms_current_user_admin()));
create policy "oms finance admins delete audit"
  on public.oms_finance_audit for delete to authenticated
  using ((select public.oms_current_user_admin()));

-- Preserve paid status for any pre-existing expense rows during migration.
update public.oms_expenses
set paid_amount = amount
where payment_status = 'Paid' and paid_amount = 0 and amount > 0;
