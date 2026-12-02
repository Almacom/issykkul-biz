-- Registration asks for a WhatsApp number: it arrives in the sign-up metadata ("phone") and is kept in profiles.phone
-- (prefilled when the user adds a listing; shown to admins with claims).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ph text := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '[^0-9+() -]', '', 'g'), '');
begin
  insert into public.profiles (id, full_name, email, role, phone)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 80),
    lower(new.email),
    coalesce(
      (select a.role from public.admin_emails a where a.email = lower(new.email)),
      case when new.raw_user_meta_data->>'role' in ('owner', 'driver') then new.raw_user_meta_data->>'role' end,
      'owner'
    ),
    left(ph, 30)
  );
  return new;
end $$;
