-- Registration page (/register): the user picks "owner" (host) or "driver"; it arrives in the sign-up metadata.
-- Admin roles still come only from admin_emails; any other value falls back to "owner".
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 80),
    lower(new.email),
    coalesce(
      (select a.role from public.admin_emails a where a.email = lower(new.email)),
      case when new.raw_user_meta_data->>'role' in ('owner', 'driver') then new.raw_user_meta_data->>'role' end,
      'owner'
    )
  );
  return new;
end $$;
