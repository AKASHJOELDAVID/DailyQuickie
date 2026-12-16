-- DailyQuickie: optional anonymous lifetime Quickies and recovery.
-- No changes to notes, replies, nickname ownership, or existing RLS policies.
create schema if not exists dq_quickies_private;
revoke all on schema dq_quickies_private from public;
grant usage on schema dq_quickies_private to anon, authenticated;

create table if not exists dq_quickies_private.counts (
  key_hash bytea primary key,
  total bigint not null default 0 check (total >= 0),
  last_post_at timestamptz
);
alter table dq_quickies_private.counts enable row level security;
revoke all on table dq_quickies_private.counts from public, anon, authenticated;

-- Keys are 128-bit cryptographically random values. Store only SHA-256 digests.
-- These privileged helpers are in a schema which is not exposed through PostgREST.
create or replace function dq_quickies_private.key_hash(p_key text)
returns bytea language plpgsql immutable strict set search_path = '' as $$
begin
  if p_key !~ '^[0-9A-F]{32}$' then
    raise exception 'invalid_recovery_key' using errcode = '22023';
  end if;
  return extensions.digest(p_key, 'sha256');
end;
$$;
revoke all on function dq_quickies_private.key_hash(text) from public, anon, authenticated;

create or replace function dq_quickies_private.get_count(p_key text, p_register boolean)
returns bigint language plpgsql security definer set search_path = '' as $$
declare h bytea; result bigint;
begin
  h := dq_quickies_private.key_hash(p_key);
  if h is null then raise exception 'invalid_recovery_key' using errcode = '22023'; end if;
  if p_register is true then
    insert into dq_quickies_private.counts(key_hash) values (h)
    on conflict (key_hash) do nothing;
  end if;
  select total into result from dq_quickies_private.counts where key_hash = h;
  return result; -- NULL = unknown key; 0 = known key with no notes.
end;
$$;
revoke all on function dq_quickies_private.get_count(text,boolean) from public, anon, authenticated;
grant execute on function dq_quickies_private.get_count(text,boolean) to anon, authenticated;

create or replace function dq_quickies_private.credit(p_key text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare h bytea; result bigint;
begin
  h := dq_quickies_private.key_hash(p_key);
  if h is null then raise exception 'invalid_recovery_key' using errcode = '22023'; end if;
  insert into dq_quickies_private.counts(key_hash) values (h)
  on conflict (key_hash) do nothing;
  -- Same 5-second limit as the existing device rate-limit trigger; serializes
  -- simultaneous posts from restored devices. No credit if the note insert fails.
  update dq_quickies_private.counts
      set total = total + 1, last_post_at = pg_catalog.now()
    where key_hash = h and
      (last_post_at is null or last_post_at <= pg_catalog.now() - interval '5 seconds')
    returning total into result;
  if not found then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  return result;
end;
$$;
revoke all on function dq_quickies_private.credit(text) from public, anon, authenticated;
grant execute on function dq_quickies_private.credit(text) to anon, authenticated;

-- Public API wrappers are SECURITY INVOKER. No direct count-table permissions,
-- no recovery key or profile identifier is stored on a public note.
create or replace function public.dq_quickies_count(p_key text, p_register boolean default false)
returns bigint language sql security invoker set search_path = '' as $$
  select dq_quickies_private.get_count(p_key, p_register);
$$;
revoke all on function public.dq_quickies_count(text,boolean) from public, anon, authenticated;
grant execute on function public.dq_quickies_count(text,boolean) to anon, authenticated;

create or replace function public.dq_quickies_post(
  p_key text, p_nickname text, p_body text, p_city text, p_country text,
  p_on_prompt boolean, p_device_id text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare result bigint; posted public.notes%rowtype;
begin
  if p_body is null or pg_catalog.length(pg_catalog.btrim(p_body)) = 0 or pg_catalog.length(p_body) > 200 then
    raise exception 'invalid_note' using errcode = '22023';
  end if;
  result := dq_quickies_private.credit(p_key);
  insert into public.notes (nickname, body, city, country, on_prompt, device_id)
  values (p_nickname, p_body, p_city, p_country, p_on_prompt, p_device_id)
  returning * into posted;
  return pg_catalog.jsonb_build_object('note', pg_catalog.to_jsonb(posted), 'quickies', result);
end;
$$;
revoke all on function public.dq_quickies_post(text,text,text,text,text,boolean,text) from public, anon, authenticated;
grant execute on function public.dq_quickies_post(text,text,text,text,text,boolean,text) to anon, authenticated;
