-- New-driver e-mails link to the separate «Новые водители» tab in /admin.
create or replace function public.mail_on_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text; d jsonb := coalesce(new.data, '{}'::jsonb);
begin
  if new.status <> 'pending' then return new; end if;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = new.owner_id;
  perform public.notify_email(
    (case when new.kind = 'driver' then 'Новый водитель: ' else 'Новый объект: ' end) || new.name,
    (case when new.kind = 'driver' then 'Анкета водителя ждёт проверки.' else 'Новый объект ждёт проверки.' end) || chr(10) || chr(10) ||
    'Название / имя: ' || new.name || chr(10) ||
    coalesce('WhatsApp: ' || new.whatsapp || chr(10), '') ||
    coalesce('E-mail: ' || (d->>'email') || chr(10), '') ||
    coalesce('Владелец в кабинете: ' || who || chr(10), '') ||
    coalesce('Посёлок: ' || (d->>'village') || chr(10), '') ||
    coalesce('Машина: ' || nullif(concat_ws(', ', d->>'vehicle', d->>'car', nullif(d->>'seats', '') || ' мест', d->>'plate'), '') || chr(10), '') ||
    coalesce('Где работает: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(d->'cities') x) || chr(10), '') ||
    coalesce('Описание: ' || left(d->>'description', 500) || chr(10), '') || chr(10) ||
    'Проверить: ' || public.site() || '/admin#' || (case when new.kind = 'driver' then 'drivers' else 'pending' end));
  return new;
exception when others then return new;
end $$;
