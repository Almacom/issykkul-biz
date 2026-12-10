-- Start plan: the "ask about free rooms" form opens a chat on the site (like Airbnb) instead of handing the host
-- the tourist's WhatsApp. The host answers only in the chat (/chat?id=, from /cabinet) and sees the tourist's
-- contacts once the tourist presses «Бронирую» — or at once if the stay has an active paid plan (the upsell).
-- Before that, phone numbers, e-mails, links and @handles in messages are hidden (mask_contacts()).
-- The tourist opens the chat by a private link (/chat?t=<token>, also sent by e-mail) or from /cabinet when signed in.
-- Stays without a host account: info@ gets every message with the tourist's contacts, admins answer as the service.
-- Paid-plan stays keep the old form (create_inquiry, the host sees the WhatsApp at once).

alter table public.inquiries
  add column if not exists chat boolean not null default false,
  add column if not exists token uuid not null default gen_random_uuid(),
  add column if not exists email text check (char_length(email) <= 120),
  add column if not exists tourist_id uuid references public.profiles(id) on delete set null,
  add column if not exists booked_at timestamptz,
  add column if not exists host_read_at timestamptz,
  add column if not exists tourist_read_at timestamptz,
  add column if not exists last_msg_at timestamptz;
create unique index if not exists inquiries_token_idx on public.inquiries (token);
create index if not exists inquiries_tourist_idx on public.inquiries (tourist_id) where tourist_id is not null;
alter table public.inquiries drop constraint if exists inquiries_status_check;
alter table public.inquiries add constraint inquiries_status_check check (status in ('new', 'answered', 'booked', 'closed'));

create table if not exists public.inquiry_messages (
  id bigint generated always as identity primary key,
  inquiry_id bigint not null references public.inquiries(id) on delete cascade,
  sender text not null check (sender in ('tourist', 'host', 'service')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists inquiry_messages_idx on public.inquiry_messages (inquiry_id, id);
alter table public.inquiry_messages enable row level security; -- no policies: only through the functions below

-- the stay has an active paid plan with the host's own number → the host sees tourists' contacts at once
create or replace function public.stay_paid(p_slug text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select l.plan in ('standard', 'premium') and (l.plan_until is null or l.plan_until >= current_date)
    and coalesce(public.phone_digits(l.whatsapp), '') <> '996709009004'
    from public.listings l where l.slug = p_slug), false)
$$;

-- hosts read chat rows of their stays from the table only once the contacts are open (else via stay_chat())
drop policy if exists "owner and admin read inquiries" on public.inquiries;
create policy "owner and admin read inquiries" on public.inquiries for select using (
  public.is_admin() or (exists (select 1 from public.listings l where l.slug = listing_slug and l.owner_id = auth.uid())
    and (not chat or booked_at is not null or public.stay_paid(listing_slug))));
drop policy if exists "owner and admin update inquiries" on public.inquiries;
create policy "owner and admin update inquiries" on public.inquiries for update using (
  public.is_admin() or (exists (select 1 from public.listings l where l.slug = listing_slug and l.owner_id = auth.uid()) and not chat));

-- hide contacts in a message: links, e-mails, phone numbers (7+ digits, not dates like 12.07.2026), @handles
create or replace function public.mask_contacts(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare t text := p;
begin
  t := regexp_replace(t, '(https?://|www\.)\S+', '[ссылка скрыта]', 'gi');
  t := regexp_replace(t, '\m(wa\.me|t\.me|telegram\.me|instagram\.com|vk\.com|ok\.ru)/?\S*', '[ссылка скрыта]', 'gi');
  t := regexp_replace(t, '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', '[e-mail скрыт]', 'g');
  t := regexp_replace(t, '\+?\d([ ()-]{0,2}\d){6,}', '[номер скрыт]', 'g');
  t := regexp_replace(t, '(^|\s)@[A-Za-z0-9_]{4,}', '\1[контакт скрыт]', 'g');
  return t;
end $$;

-- who is asking about this inquiry: 'tourist' (token or own account), 'host' (owner of the stay), 'service' (admin)
create or replace function public.stay_chat_role(i public.inquiries, p_token uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_token is not null and p_token = i.token then return 'tourist'; end if;
  if auth.uid() is null then return null; end if;
  if exists (select 1 from public.listings l where l.slug = i.listing_slug and l.owner_id = auth.uid()) then return 'host'; end if;
  if i.tourist_id = auth.uid() then return 'tourist'; end if;
  if public.is_admin() then return 'service'; end if;
  return null;
end $$;
revoke execute on function public.stay_chat_role(public.inquiries, uuid) from public, anon, authenticated;

create or replace function public.create_stay_chat(
  p_slug text, p_name text, p_email text, p_whatsapp text, p_from date, p_to date, p_guests text, p_message text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare tok uuid; iid bigint; msg text;
begin
  if not exists (select 1 from listings where slug = p_slug and status = 'published') then raise exception 'not_found'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'bad_name'; end if;
  if coalesce(trim(p_email), '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if coalesce(p_whatsapp, '') !~ '^\+?[0-9 ()-]{7,20}$' then raise exception 'bad_whatsapp'; end if;
  if p_from is not null and p_from < current_date then raise exception 'date_in_past'; end if;
  if p_from is not null and p_to is not null and p_to < p_from then raise exception 'bad_dates'; end if;
  if (select count(*) from inquiries where (regexp_replace(whatsapp, '\D', '', 'g') = regexp_replace(p_whatsapp, '\D', '', 'g')
        or lower(email) = lower(trim(p_email))) and created_at > now() - interval '1 day') >= 5 then raise exception 'too_many'; end if;
  msg := nullif(trim(coalesce(p_message, '')), '');
  insert into inquiries (listing_slug, name, whatsapp, email, date_from, date_to, guests, message, chat, tourist_id, last_msg_at, tourist_read_at)
  values (p_slug, left(trim(p_name), 60), trim(p_whatsapp), lower(trim(p_email)), p_from, p_to, left(nullif(trim(p_guests), ''), 40),
    left(case when stay_paid(p_slug) then msg else mask_contacts(msg) end, 1000), true, auth.uid(), now(), now())
  returning id, token into iid, tok;
  if msg is not null then
    insert into inquiry_messages (inquiry_id, sender, body)
    values (iid, 'tourist', left(case when stay_paid(p_slug) then msg else mask_contacts(msg) end, 2000));
  end if;
  return tok;
end $$;
revoke all on function public.create_stay_chat from public;
grant execute on function public.create_stay_chat to anon, authenticated;

-- the whole chat for its tourist (token / account), the host or an admin; marks it read for that side
create or replace function public.stay_chat(p_token uuid default null, p_id bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i inquiries; l listings; role text; paid boolean; open boolean; hp profiles;
begin
  if p_token is not null then select * into i from inquiries where token = p_token and chat;
  else select * into i from inquiries where id = p_id and chat; end if;
  if i.id is null then raise exception 'not_found'; end if;
  role := stay_chat_role(i, p_token);
  if role is null then raise exception 'not_found'; end if;
  select * into l from listings where slug = i.listing_slug;
  select * into hp from profiles where id = l.owner_id;
  paid := stay_paid(i.listing_slug);
  open := i.booked_at is not null or paid;
  if role = 'host' then update inquiries set host_read_at = now() where id = i.id;
  elsif role = 'tourist' then update inquiries set tourist_read_at = now() where id = i.id; end if;
  return jsonb_build_object(
    'id', i.id, 'slug', i.listing_slug, 'stay', l.name, 'cover', l.data->>'cover', 'role', role, 'status', i.status,
    'booked_at', i.booked_at, 'paid', paid, 'open', open, 'has_host', l.owner_id is not null,
    'name', i.name, 'date_from', i.date_from, 'date_to', i.date_to, 'guests', i.guests, 'created_at', i.created_at,
    'tourist', case when role = 'service' or (role = 'host' and open) then jsonb_build_object('whatsapp', i.whatsapp, 'email', i.email) end,
    'host', case when role = 'tourist' and i.booked_at is not null then jsonb_build_object(
        'name', nullif(hp.full_name, ''),
        'whatsapp', case when coalesce(phone_digits(l.whatsapp), '') <> '996709009004' then l.whatsapp end,
        'phone', case when coalesce(phone_digits(l.phone), '') <> '996709009004' then l.phone end,
        'telegram', l.telegram) end,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'sender', m.sender, 'body', m.body, 'at', m.created_at) order by m.id)
      from inquiry_messages m where m.inquiry_id = i.id), '[]'::jsonb));
end $$;
revoke all on function public.stay_chat from public;
grant execute on function public.stay_chat to anon, authenticated;

-- e-mails about a new message (at most one per side every 10 minutes, so a burst of short messages is one letter)
create or replace function public.stay_chat_notify(p_id bigint, p_sender text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare i inquiries; l listings; hp profiles; head text; link text; who text;
begin
  select * into i from inquiries where id = p_id;
  select * into l from listings where slug = i.listing_slug;
  select * into hp from profiles where id = l.owner_id;
  if (select count(*) from inquiry_messages where inquiry_id = p_id and sender = p_sender and created_at > now() - interval '10 minutes') > 1 then return; end if;
  head := coalesce(to_char(i.date_from, 'DD.MM') || coalesce(' — ' || to_char(i.date_to, 'DD.MM.YYYY'), '') || ', ', '') || coalesce(i.guests, '');
  if p_sender = 'tourist' then
    if hp.email is not null then
      perform notify_email_to(hp.email, 'Сообщение от туриста: ' || l.name,
        'Здравствуйте' || coalesce(', ' || nullif(hp.full_name, ''), '') || '!' || chr(10) || chr(10) ||
        i.name || ' пишет вам в чате Issykkul.Biz о «' || l.name || '»' || coalesce(' (' || nullif(head, '') || ')', '') || ':' || chr(10) || chr(10) ||
        p_body || chr(10) || chr(10) ||
        'Ответить можно только в чате на сайте: ' || site() || '/chat?id=' || i.id || chr(10) ||
        'Контакты туриста откроются, когда он подтвердит бронирование.' || chr(10) ||
        'На тарифе «Стандарт» вы сразу видите WhatsApp туриста, а гости пишут вам напрямую: ' || site() || '/cabinet/plan?listing=' || l.slug);
    else
      perform notify_email('Чат по жилью: ' || l.name,
        i.name || ' пишет о «' || l.name || '» (Старт, у объекта нет хозяина в кабинете)' || coalesce(' — ' || nullif(head, ''), '') || ':' || chr(10) || chr(10) ||
        p_body || chr(10) || chr(10) ||
        'Турист: ' || i.name || ', WhatsApp ' || i.whatsapp || ' (https://wa.me/' || phone_digits(i.whatsapp) || '), e-mail ' || coalesce(i.email, '—') || chr(10) ||
        'Хозяин: WhatsApp ' || coalesce(l.whatsapp, '—') || chr(10) ||
        'Ответить в чате от имени сервиса: ' || site() || '/chat?id=' || i.id);
    end if;
  elsif i.email is not null then
    who := case when p_sender = 'service' then 'Issykkul.Biz' else coalesce(nullif(hp.full_name, ''), 'Хозяин') || ' («' || l.name || '»)' end;
    perform notify_email_to(i.email, 'Ответ по жилью: ' || l.name,
      'Здравствуйте, ' || i.name || '!' || chr(10) || chr(10) ||
      who || ' ответил(а) на ваш вопрос:' || chr(10) || chr(10) || p_body || chr(10) || chr(10) ||
      'Открыть чат и ответить: ' || site() || '/chat?t=' || i.token || chr(10) ||
      'Когда договоритесь, нажмите в чате «Бронирую» — вы получите контакты хозяина.' || chr(10) ||
      'Issykkul.Biz не берёт комиссию и предоплату.');
  end if;
exception when others then null;
end $$;
revoke execute on function public.stay_chat_notify(bigint, text, text) from public, anon, authenticated;

create or replace function public.stay_chat_send(p_token uuid, p_id bigint, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i inquiries; role text; b text; open boolean;
begin
  if p_token is not null then select * into i from inquiries where token = p_token and chat;
  else select * into i from inquiries where id = p_id and chat; end if;
  if i.id is null then raise exception 'not_found'; end if;
  role := stay_chat_role(i, p_token);
  if role is null then raise exception 'not_found'; end if;
  if i.status = 'closed' then raise exception 'closed'; end if;
  b := left(trim(coalesce(p_body, '')), 2000);
  if b = '' then raise exception 'empty'; end if;
  if (select count(*) from inquiry_messages where inquiry_id = i.id and created_at > now() - interval '1 hour') >= 60 then raise exception 'too_many'; end if;
  open := i.booked_at is not null or stay_paid(i.listing_slug);
  if role <> 'service' and not open then b := mask_contacts(b); end if;
  insert into inquiry_messages (inquiry_id, sender, body) values (i.id, role, b);
  update inquiries set last_msg_at = now(),
    status = case when role <> 'tourist' and status = 'new' then 'answered' else status end,
    host_read_at = case when role = 'host' then now() else host_read_at end,
    tourist_read_at = case when role = 'tourist' then now() else tourist_read_at end
  where id = i.id;
  perform stay_chat_notify(i.id, role, b);
  return jsonb_build_object('masked', b <> left(trim(p_body), 2000));
end $$;
revoke all on function public.stay_chat_send from public;
grant execute on function public.stay_chat_send to anon, authenticated;

-- the tourist confirms the booking (after the host or the service has answered): both sides get the contacts
create or replace function public.stay_chat_book(p_token uuid default null, p_id bigint default null) returns void
language plpgsql security definer set search_path = public as $$
declare i inquiries; l listings; hp profiles; role text; hc text;
begin
  if p_token is not null then select * into i from inquiries where token = p_token and chat;
  else select * into i from inquiries where id = p_id and chat; end if;
  if i.id is null then raise exception 'not_found'; end if;
  role := stay_chat_role(i, p_token);
  if role is distinct from 'tourist' then raise exception 'not_found'; end if;
  if i.booked_at is not null then return; end if;
  if i.status = 'closed' then raise exception 'closed'; end if;
  if not exists (select 1 from inquiry_messages where inquiry_id = i.id and sender <> 'tourist') then raise exception 'no_answer'; end if;
  update inquiries set booked_at = now(), status = 'booked', last_msg_at = now() where id = i.id;
  insert into inquiry_messages (inquiry_id, sender, body) values (i.id, 'service',
    'Турист подтвердил бронирование. Контакты открыты: договоритесь о заезде напрямую. Issykkul.Biz не берёт комиссию.');
  select * into l from listings where slug = i.listing_slug;
  select * into hp from profiles where id = l.owner_id;
  hc := concat_ws(', ',
    case when coalesce(phone_digits(l.whatsapp), '') <> '996709009004' then 'WhatsApp ' || l.whatsapp || ' (https://wa.me/' || phone_digits(l.whatsapp) || ')' end,
    case when coalesce(phone_digits(l.phone), '') <> '996709009004' then 'телефон ' || l.phone end,
    case when nullif(l.telegram, '') is not null then 'Telegram ' || l.telegram end);
  begin
    perform notify_email_to(hp.email, 'Бронирование: ' || l.name,
      i.name || ' подтвердил(а) бронирование «' || l.name || '»' ||
      coalesce(' на ' || to_char(i.date_from, 'DD.MM') || coalesce(' — ' || to_char(i.date_to, 'DD.MM.YYYY'), ''), '') || '.' || chr(10) || chr(10) ||
      'Контакты туриста: WhatsApp ' || i.whatsapp || ' (https://wa.me/' || phone_digits(i.whatsapp) || '), e-mail ' || coalesce(i.email, '—') || chr(10) ||
      'Чат: ' || site() || '/chat?id=' || i.id);
    perform notify_email(case when hp.email is null then 'Бронирование (нет хозяина в кабинете): ' else 'Бронирование: ' end || l.name,
      i.name || ' подтвердил(а) бронирование «' || l.name || '».' || chr(10) ||
      'Турист: WhatsApp ' || i.whatsapp || ', e-mail ' || coalesce(i.email, '—') || chr(10) ||
      'Хозяин: ' || coalesce(nullif(hc, ''), 'контактов нет') || chr(10) ||
      'Чат: ' || site() || '/chat?id=' || i.id);
    perform notify_email_to(i.email, 'Контакты хозяина: ' || l.name,
      'Здравствуйте, ' || i.name || '!' || chr(10) || chr(10) ||
      'Вы подтвердили бронирование «' || l.name || '». Свяжитесь с хозяином напрямую: ' ||
      coalesce(nullif(hc, ''), 'хозяин или Issykkul.Biz напишет вам в WhatsApp') || '.' || chr(10) ||
      'Чат: ' || site() || '/chat?t=' || i.token || chr(10) || chr(10) ||
      'Не вносите предоплату незнакомым людям; Issykkul.Biz не берёт комиссию.');
  exception when others then null;
  end;
end $$;
revoke all on function public.stay_chat_book from public;
grant execute on function public.stay_chat_book to anon, authenticated;

-- host or admin closes the chat (no free rooms); the tourist can still read it
create or replace function public.stay_chat_close(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare i inquiries; role text;
begin
  select * into i from inquiries where id = p_id and chat;
  if i.id is null then raise exception 'not_found'; end if;
  role := stay_chat_role(i, null);
  if role not in ('host', 'service') then raise exception 'not_found'; end if;
  update inquiries set status = 'closed' where id = i.id;
end $$;
revoke all on function public.stay_chat_close from public;
grant execute on function public.stay_chat_close to authenticated;

-- the signed-in user's chats: as a host (own stays) and as a tourist (own account)
create or replace function public.my_stay_chats() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'last_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', i.id, 'slug', i.listing_slug, 'stay', l.name, 'name', i.name, 'status', i.status, 'booked', i.booked_at is not null,
      'role', case when l.owner_id = auth.uid() then 'host' else 'tourist' end,
      'date_from', i.date_from, 'date_to', i.date_to, 'guests', i.guests,
      'last_at', coalesce(i.last_msg_at, i.created_at),
      'last', (select m.body from inquiry_messages m where m.inquiry_id = i.id order by m.id desc limit 1),
      'unread', exists (select 1 from inquiry_messages m where m.inquiry_id = i.id
        and m.sender <> case when l.owner_id = auth.uid() then 'host' else 'tourist' end
        and m.created_at > coalesce(case when l.owner_id = auth.uid() then i.host_read_at else i.tourist_read_at end, 'epoch'))) x
    from inquiries i join listings l on l.slug = i.listing_slug
    where i.chat and auth.uid() is not null and (l.owner_id = auth.uid() or i.tourist_id = auth.uid())
    order by coalesce(i.last_msg_at, i.created_at) desc limit 100) s
$$;
revoke all on function public.my_stay_chats from public;
grant execute on function public.my_stay_chats to authenticated;

-- the first e-mail about a new chat: the host gets no contacts (only the link to the chat), info@ gets them
create or replace function public.mail_on_inquiry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l record; p record; body text; wa text; head text;
begin
  select name, plan, owner_id, whatsapp into l from public.listings where slug = new.listing_slug;
  select email, full_name into p from public.profiles where id = l.owner_id;
  wa := public.phone_digits(new.whatsapp);
  head :=
    coalesce('Даты: ' || to_char(new.date_from, 'DD.MM.YYYY') || coalesce(' — ' || to_char(new.date_to, 'DD.MM.YYYY'), '') || chr(10), '') ||
    coalesce('Гостей: ' || new.guests || chr(10), '') ||
    coalesce('Сообщение: ' || new.message || chr(10), '');
  if new.chat then
    if p.email is not null then
      perform public.notify_email_to(p.email,
        'Новый вопрос в чате: ' || coalesce(l.name, new.listing_slug),
        'Здравствуйте' || coalesce(', ' || nullif(p.full_name, ''), '') || '!' || chr(10) || chr(10) ||
        new.name || ' спрашивает о свободных местах в «' || coalesce(l.name, new.listing_slug) || '» на Issykkul.Biz.' || chr(10) || chr(10) ||
        head || chr(10) ||
        'Ответить можно в чате на сайте: ' || public.site() || '/chat?id=' || new.id || chr(10) ||
        'Контакты туриста откроются, когда он подтвердит бронирование.' || chr(10) ||
        'На тарифе «Стандарт» вы сразу видите WhatsApp туриста, а гости пишут вам напрямую: ' ||
        public.site() || '/cabinet/plan?listing=' || new.listing_slug);
    end if;
    perform public.notify_email(
      'Чат по жилью: ' || coalesce(l.name, new.listing_slug),
      new.name || ' спрашивает о свободных местах в «' || coalesce(l.name, new.listing_slug) || '» (тариф ' || coalesce(l.plan, '—') || ').' || chr(10) || chr(10) ||
      head || chr(10) ||
      'Турист: WhatsApp ' || new.whatsapp || ' (https://wa.me/' || wa || '), e-mail ' || coalesce(new.email, '—') || chr(10) ||
      case when p.email is not null then 'Хозяин в кабинете: ' || p.email || ' — он ответит в чате.' || chr(10)
           else 'У объекта нет хозяина в кабинете. Хозяин: WhatsApp ' || coalesce(l.whatsapp, '—') || '. Ответьте в чате от имени сервиса.' || chr(10) end ||
      'Чат: ' || public.site() || '/chat?id=' || new.id);
    return new;
  end if;
  body := 'Имя: ' || new.name || chr(10) || 'WhatsApp: ' || new.whatsapp || ' — написать: https://wa.me/' || wa || chr(10) || head;
  if p.email is not null then
    perform public.notify_email_to(p.email,
      'Новая заявка: ' || coalesce(l.name, new.listing_slug),
      'Здравствуйте' || coalesce(', ' || nullif(p.full_name, ''), '') || '!' || chr(10) || chr(10) ||
      'Турист спрашивает о свободных местах в «' || coalesce(l.name, new.listing_slug) || '» на Issykkul.Biz.' || chr(10) || chr(10) ||
      body || chr(10) ||
      'Ответьте туристу в WhatsApp. Все заявки: ' || public.site() || '/cabinet' || chr(10) ||
      'Issykkul.Biz не берёт комиссию — вы договариваетесь с гостем напрямую.');
  else
    perform public.notify_email(
      'Заявка на жильё: ' || coalesce(l.name, new.listing_slug),
      'Турист спрашивает о свободных местах в «' || coalesce(l.name, new.listing_slug) || '».' || chr(10) || chr(10) ||
      body || chr(10) ||
      'У объекта нет хозяина в кабинете — передайте заявку хозяину или ответьте туристу сами.' || chr(10) ||
      'Тариф объекта: ' || coalesce(l.plan, '—') || chr(10) ||
      'Страница: ' || public.site() || '/stays/' || new.listing_slug || chr(10) ||
      'Все заявки: ' || public.site() || '/admin#inquiries');
  end if;
  return new;
exception when others then return new;
end $$;
