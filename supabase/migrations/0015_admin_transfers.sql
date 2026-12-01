-- /admin → «Трансферы»: admins see every request with drivers' prices (read policies in 0007) and may cancel one.
drop policy if exists "admin updates requests" on public.transfer_requests;
create policy "admin updates requests" on public.transfer_requests for update using (public.is_admin()) with check (public.is_admin());
