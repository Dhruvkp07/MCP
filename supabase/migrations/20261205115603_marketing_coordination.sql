begin;

create schema relay_private;
revoke all on schema relay_private from public, anon, authenticated;

create table relay_private.members (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'admin')),
  active boolean not null default true
);

create type relay_private.stage as enum (
  'Available', 'Assigned', 'Contacted', 'Awaiting Response', 'In Discussion',
  'Negotiation', 'Deal Finalized', 'Closed'
);

create function relay_private.company_key(value text) returns text
language sql immutable strict set search_path = '' as $$
  select regexp_replace(
    regexp_replace(lower(btrim(value)), '[[:space:],]+(incorporated|inc|limited|ltd|llc|llp|corp|corporation|gmbh|plc|pvt[[:space:]]+ltd)\.?$', ''),
    '[^[:alnum:]]', '', 'g')
$$;

create function relay_private.domain_key(value text) returns text
language sql immutable strict set search_path = '' as $$
  select case when host ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$'
    and length(host) <= 253 then host end
  from (select regexp_replace(
    rtrim((regexp_split_to_array(regexp_replace(lower(btrim(value)), '^(https?://|//)', ''), '[/?#]'))[1], '.'),
    '^www\.', '') as host) normalized
$$;

create function relay_private.email_domain(value text) returns text
language sql immutable strict set search_path = '' as $$
  select case when host <> all (array['gmail.com', 'googlemail.com', 'outlook.com',
    'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'yahoo.co.uk', 'icloud.com',
    'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com',
    'yandex.com', 'qq.com', '163.com', 'fastmail.com']) then host end
  from (select relay_private.domain_key(split_part(value, '@', 2)) as host) normalized
$$;

create function relay_private.phone_key(value text) returns text
language sql immutable strict set search_path = '' as $$
  select case when digits ~ '^[0-9]{7,15}$' then regexp_replace(digits, '^00', '') end
  from (select regexp_replace(value, '[^0-9]', '', 'g') as digits) normalized
  where value ~ '^[+0-9().[:space:]-]+$'
$$;

create function relay_private.same_domain(a text, b text) returns boolean
language sql immutable strict set search_path = '' as $$
  select a = b or right(a, length(b) + 1) = '.' || b or right(b, length(a) + 1) = '.' || a
$$;

create table relay_private.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 160),
  name_key text generated always as (relay_private.company_key(name)) stored unique
    check (length(name_key) >= 2),
  domain text unique,
  owner_id uuid references relay_private.members(id) on delete restrict,
  status relay_private.stage not null,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((owner_id is null) = (status = 'Available')),
  check (domain is null or domain = relay_private.domain_key(domain))
);

create table relay_private.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references relay_private.companies(id),
  name text check (length(name) <= 160),
  email text unique check (length(email) <= 254),
  email_domain text generated always as (relay_private.email_domain(email)) stored,
  phone text,
  phone_key text generated always as (relay_private.phone_key(phone)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email is not null or phone_key is not null)
);

create table relay_private.history (
  id bigint generated always as identity primary key,
  company_id uuid not null references relay_private.companies(id),
  previous_status relay_private.stage,
  status relay_private.stage not null,
  event text not null check (event in ('Registered', 'Status changed', 'Claimed', 'Released', 'Reassigned', 'Outreach recorded')),
  occurred_at timestamptz not null default clock_timestamp()
);

create index company_owner_idx on relay_private.companies (owner_id, updated_at desc);
create index company_recent_idx on relay_private.companies (updated_at desc);
create index contact_company_idx on relay_private.contacts (company_id);
create index contact_phone_idx on relay_private.contacts (phone_key);
create index contact_email_domain_idx on relay_private.contacts (email_domain);
create index history_company_idx on relay_private.history (company_id, id desc);

alter table relay_private.members enable row level security;
alter table relay_private.companies enable row level security;
alter table relay_private.contacts enable row level security;
alter table relay_private.history enable row level security;
revoke all on all tables in schema relay_private from public, anon, authenticated;

create function relay_private.record_history() returns trigger
language plpgsql set search_path = '' as $$
declare event_name text;
begin
  if tg_op = 'INSERT' then
    insert into relay_private.history(company_id, status, event) values(new.id, new.status, 'Registered');
    return new;
  end if;
  event_name := case
    when old.owner_id is null and new.owner_id is not null then 'Claimed'
    when old.owner_id is not null and new.owner_id is null then 'Released'
    when old.owner_id is distinct from new.owner_id then 'Reassigned'
    when old.status is distinct from new.status then 'Status changed'
    when old.last_contacted_at is distinct from new.last_contacted_at then 'Outreach recorded'
  end;
  if event_name is not null then
    insert into relay_private.history(company_id, previous_status, status, event)
    values(new.id, old.status, new.status, event_name);
  end if;
  return new;
end;
$$;

create trigger company_history after insert or update on relay_private.companies
for each row execute function relay_private.record_history();

create function relay_private.find_companies(name_key text, site text, email text, phone text)
returns setof uuid language sql stable set search_path = '' as $$
  select c.id from relay_private.companies c
  where c.name_key = $1 or relay_private.same_domain(c.domain, $2)
    or relay_private.same_domain(c.domain, relay_private.email_domain($3))
  union
  select c.company_id from relay_private.contacts c
  where c.email = $3 or c.phone_key = $4 or relay_private.same_domain(c.email_domain, $2)
    or relay_private.same_domain(c.email_domain, relay_private.email_domain($3))
$$;

create function relay_private.search(query text) returns jsonb
language sql stable set search_path = '' as $$
  with input as (
    select btrim(coalesce(query, '')) as value,
      relay_private.company_key(coalesce(query, '')) as name,
      relay_private.domain_key(query) as site,
      case when strpos(query, '@') > 1 then lower(btrim(query)) end as email,
      relay_private.phone_key(query) as phone
  ),
  matches as (
    select c.id from input i cross join lateral
      relay_private.find_companies(i.name, i.site, i.email, i.phone) c(id)
  )
  select coalesce(jsonb_agg(to_jsonb(result)), '[]'::jsonb)
  from (
    select c.name as company_name, (c.owner_id is null) as available, c.status,
      (c.last_contacted_at at time zone 'UTC')::date as last_contacted
    from relay_private.companies c cross join input i
    where i.value = '' or c.id in (select id from matches)
      or (i.email is null and i.phone is null and i.site is null and length(i.name) >= 2
        and strpos(c.name_key, i.name) > 0)
    order by case when i.value = '' then c.updated_at end desc, c.name, c.id
    limit case when btrim(coalesce(query, '')) = '' then 6 else 60 end
  ) result
$$;

create function relay_private.register(actor uuid, payload jsonb) returns text
language plpgsql set search_path = '' as $$
declare
  company_name text := btrim(coalesce(payload->>'company_name', ''));
  raw_site text := nullif(btrim(payload->>'domain'), '');
  site text := relay_private.domain_key(raw_site);
  contact_name text := nullif(btrim(payload->>'contact_name'), '');
  contact_email text := lower(nullif(btrim(payload->>'email'), ''));
  phone text := nullif(btrim(payload->>'phone'), '');
  phone_number text := relay_private.phone_key(phone);
  current_company relay_private.companies%rowtype;
  matches uuid[];
  company uuid;
  result text;
begin
  if length(company_name) not between 2 and 160
    or length(relay_private.company_key(company_name)) < 2
    or length(contact_name) > 160 or length(contact_email) > 254 or length(phone) > 50
    or (raw_site is not null and (site is null or length(raw_site) > 512))
    or (contact_email is not null and (contact_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
      or relay_private.domain_key(split_part(contact_email, '@', 2)) is null))
    or (phone is not null and phone_number is null)
    or (contact_name is not null and contact_email is null and phone is null) then
    return 'Invalid';
  end if;

  select array_agg(id) into matches from relay_private.find_companies(
    relay_private.company_key(company_name), site, contact_email, phone_number) ids(id);
  if cardinality(matches) > 1 then
    return 'Conflict';
  elsif cardinality(matches) = 1 then
    select * into strict current_company from relay_private.companies c where c.id = matches[1];
    company := current_company.id;
    if current_company.owner_id is not null and current_company.owner_id <> actor then
      return 'Already handled';
    end if;
    if current_company.owner_id is null then
      update relay_private.companies set owner_id = actor, status = 'Assigned', updated_at = clock_timestamp()
        where id = company;
      result := 'Claimed';
    else
      result := 'Duplicate';
    end if;
  else
    insert into relay_private.companies(name, domain, owner_id, status)
      values(company_name, coalesce(site, relay_private.email_domain(contact_email)), actor, 'Assigned')
      returning id into company;
    result := 'Registered';
  end if;

  if (contact_email is not null or phone is not null) and not exists (
    select 1 from relay_private.contacts c where c.company_id = company
      and (c.email = contact_email or (c.phone_key = phone_number and (contact_email is null or c.email is null)))
  ) then
    insert into relay_private.contacts(company_id, name, email, phone)
      values(company, contact_name, contact_email, phone);
    update relay_private.companies set updated_at = clock_timestamp() where id = company;
    if result = 'Duplicate' then result := 'Contact added'; end if;
  end if;
  if current_company.domain is null and site is not null and cardinality(matches) = 1 then
    update relay_private.companies set domain = site, updated_at = clock_timestamp() where id = company;
    if result = 'Duplicate' then result := 'Saved'; end if;
  end if;
  return result;
end;
$$;

create function relay_private.workspace(actor uuid, include_all boolean, query text, page_number integer) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(record), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'domain', c.domain, 'status', c.status,
      'owner_id', case when include_all then c.owner_id end,
      'last_contacted', (c.last_contacted_at at time zone 'UTC')::date,
      'created_at', c.created_at, 'updated_at', c.updated_at,
      'contacts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'email', p.email, 'phone', p.phone,
        'created_at', p.created_at, 'updated_at', p.updated_at
      ) order by p.created_at, p.id) from relay_private.contacts p where p.company_id = c.id), '[]'::jsonb),
      'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.id desc) from (
        select h.id, h.previous_status, h.status, h.event, h.occurred_at
        from relay_private.history h where h.company_id = c.id
        order by h.id desc limit 50
      ) h), '[]'::jsonb)
    ) as record
    from relay_private.companies c
    where (include_all or c.owner_id = actor) and (coalesce(query, '') = ''
      or strpos(lower(c.name), lower(query)) > 0 or strpos(c.domain, lower(query)) > 0)
    order by c.updated_at desc, c.id
    limit 26 offset (greatest(0, least(page_number, 100000))::bigint * 25)
  ) records
$$;

create function relay_private.update_status(actor uuid, admin boolean, payload jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  company uuid := (payload->>'id')::uuid;
  next_stage relay_private.stage := (payload->>'status')::relay_private.stage;
begin
  if next_stage is null then return jsonb_build_object('result', 'Invalid'); end if;
  update relay_private.companies c
    set status = next_stage, owner_id = case when next_stage = 'Available' then null else c.owner_id end,
      last_contacted_at = case when coalesce((payload->>'outreach')::boolean, false)
        or (next_stage = 'Contacted' and next_stage <> c.status)
        then clock_timestamp() else c.last_contacted_at end,
      updated_at = clock_timestamp()
    where c.id = company and (admin or c.owner_id = actor)
      and (c.owner_id is not null or next_stage = 'Available');
  return jsonb_build_object('result', case when found then 'Saved' else 'Unavailable' end);
end;
$$;

create function relay_private.correct_record(payload jsonb) returns text
language plpgsql set search_path = '' as $$
declare
  company uuid := (payload->>'id')::uuid;
  contact uuid := (payload->>'contact_id')::uuid;
  display_name text := nullif(btrim(payload->>'name'), '');
  raw_site text := nullif(btrim(payload->>'domain'), '');
  site text := relay_private.domain_key(raw_site);
  contact_email text := lower(nullif(btrim(payload->>'email'), ''));
  contact_phone text := nullif(btrim(payload->>'phone'), '');
  phone_number text := relay_private.phone_key(contact_phone);
begin
  if length(display_name) > 160 then return 'Invalid'; end if;
  if contact is null then
    if display_name is null or length(relay_private.company_key(display_name)) < 2
      or (raw_site is not null and (site is null or length(raw_site) > 512)) then return 'Invalid'; end if;
    if exists (select 1 from relay_private.find_companies(relay_private.company_key(display_name), site, null, null) ids(id) where id <> company)
      then return 'Conflict'; end if;
    update relay_private.companies set name = display_name, domain = site, updated_at = clock_timestamp()
      where id = company;
  else
    if (contact_email is null and phone_number is null) or length(contact_email) > 254 or length(contact_phone) > 50
      or (contact_email is not null and (contact_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
        or relay_private.domain_key(split_part(contact_email, '@', 2)) is null))
      or (contact_phone is not null and phone_number is null) then return 'Invalid'; end if;
    if exists (select 1 from relay_private.find_companies(null, null, contact_email, phone_number) ids(id) where id <> company)
      or exists (select 1 from relay_private.contacts c where c.email = contact_email and c.id <> contact)
      then return 'Conflict'; end if;
    update relay_private.contacts set name = display_name, email = contact_email,
      phone = contact_phone, updated_at = clock_timestamp()
      where id = contact and company_id = company;
  end if;
  return case when found then 'Saved' else 'Unavailable' end;
end;
$$;

create function relay_private.dispatch(operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  team_role text;
  admin boolean;
  target uuid;
  item jsonb;
  outcomes jsonb := '[]'::jsonb;
  result text;
begin
  if actor is null then raise exception 'Access denied' using errcode = '42501'; end if;
  if operation in ('register', 'import', 'status', 'member', 'transfer', 'correct', 'edit_contact') then
    -- Coordinate identity checks, releases, transfers, and access changes in one transaction.
    perform pg_advisory_xact_lock(721194, 1);
  end if;
  select m.role into team_role from relay_private.members m where m.id = actor and m.active;
  if operation = 'profile' then return jsonb_build_object('role', team_role); end if;
  if team_role is null then raise exception 'Access denied' using errcode = '42501'; end if;
  admin := team_role = 'admin';
  if operation in ('admin_records', 'members', 'member', 'transfer', 'correct') and not admin then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  case operation
    when 'search' then
      return relay_private.search(left(payload->>'query', 512));
    when 'workspace', 'admin_records' then
      return relay_private.workspace(actor, operation = 'admin_records',
        left(btrim(payload->>'query'), 160), coalesce((payload->>'page')::integer, 0));
    when 'register' then
      return jsonb_build_object('result', relay_private.register(actor, payload));
    when 'import' then
      if jsonb_typeof(payload->'rows') is distinct from 'array' or jsonb_array_length(payload->'rows') not between 1 and 500 then
        raise exception 'Supply between 1 and 500 rows' using errcode = '22023';
      end if;
      for item in select value from jsonb_array_elements(payload->'rows') loop
        outcomes := outcomes || jsonb_build_array(relay_private.register(actor, item));
      end loop;
      return outcomes;
    when 'status' then
      return relay_private.update_status(actor, admin, payload);
    when 'edit_contact' then
      if payload->>'contact_id' is null or not exists (
        select 1 from relay_private.companies c where c.id = (payload->>'id')::uuid and c.owner_id = actor
      ) then return jsonb_build_object('result', 'Unavailable'); end if;
      return jsonb_build_object('result', relay_private.correct_record(payload));
    when 'correct' then
      return jsonb_build_object('result', relay_private.correct_record(payload));
    when 'members' then
      return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role,
          'active', m.active, 'email', u.email) order by u.email)
        from relay_private.members m join auth.users u on u.id = m.id), '[]'::jsonb);
    when 'member' then
      select u.id into target from auth.users u where lower(u.email) = lower(btrim(payload->>'email'));
      if target is null then return jsonb_build_object('result', 'Account required'); end if;
      if target = actor then return jsonb_build_object('result', 'Cannot change your own access'); end if;
      if coalesce(payload->>'role', '') not in ('admin', 'member') or payload->>'active' is null then
        return jsonb_build_object('result', 'Invalid');
      end if;
      insert into relay_private.members(id, role, active)
      values(target, payload->>'role', (payload->>'active')::boolean)
      on conflict (id) do update set role = excluded.role, active = excluded.active;
      return jsonb_build_object('result', 'Saved');
    when 'transfer' then
      target := (nullif(payload->>'owner_id', ''))::uuid;
      if target is not null and not exists (select 1 from relay_private.members where id = target and active) then
        return jsonb_build_object('result', 'Unavailable');
      end if;
      update relay_private.companies c set owner_id = target, status = case
          when target is null then 'Available'::relay_private.stage
          when c.status = 'Available' then 'Assigned'::relay_private.stage
          else c.status end, updated_at = clock_timestamp()
        where c.id = (payload->>'id')::uuid;
      result := case when found then 'Saved' else 'Unavailable' end;
      return jsonb_build_object('result', result);
    else
      raise exception 'Unknown operation' using errcode = '22023';
  end case;
end;
$$;

revoke all on all functions in schema relay_private from public, anon, authenticated;
grant usage on schema relay_private to authenticated;
grant execute on function relay_private.dispatch(text, jsonb) to authenticated;

create function public.relay(operation text, payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select relay_private.dispatch(operation, payload)
$$;
revoke all on function public.relay(text, jsonb) from public, anon, authenticated;
grant execute on function public.relay(text, jsonb) to authenticated;

commit;
