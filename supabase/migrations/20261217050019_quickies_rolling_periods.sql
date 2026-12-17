-- One private rolling summary per anonymous key. No note IDs or posting history.
create table dq_quickies_private.periods (
  key_hash bytea primary key references dq_quickies_private.counts(key_hash) on delete cascade,
  previous_day date,
  last_day date not null,
  today bigint not null,
  week bigint not null,
  month bigint not null,
  year bigint not null
);
alter table dq_quickies_private.periods enable row level security;
revoke all on dq_quickies_private.periods from public, anon, authenticated;

-- Same transaction as lifetime credit. A rejected note rolls back both.
create function dq_quickies_private.track_periods() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d date := (new.last_post_at at time zone 'Australia/Melbourne')::date;
begin
  insert into dq_quickies_private.periods as p
    (key_hash, previous_day, last_day, today, week, month, year)
  values (new.key_hash, (old.last_post_at at time zone 'Australia/Melbourne')::date, d, 1, 1, 1, 1)
  on conflict (key_hash) do update set
    last_day = d,
    today = 1 + case when p.last_day = d then p.today else 0 end,
    week = 1 + case when p.last_day >= date_trunc('week', d::timestamp) then p.week else 0 end,
    month = 1 + case when p.last_day >= date_trunc('month', d::timestamp) then p.month else 0 end,
    year = 1 + case when p.last_day >= date_trunc('year', d::timestamp) then p.year else 0 end;
  return new;
end;
$$;
revoke all on function dq_quickies_private.track_periods() from public, anon, authenticated;
create trigger quickies_track_periods after update of total on dq_quickies_private.counts
for each row when (new.total = old.total + 1 and new.last_post_at is not null)
execute function dq_quickies_private.track_periods();

-- previous_day is the last pre-extension credit. Only overlapping periods are partial.
create function dq_quickies_private.stats(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select d, date_trunc('week', d::timestamp)::date as w,
      date_trunc('month', d::timestamp)::date as m, date_trunc('year', d::timestamp)::date as y
    from (select (now() at time zone 'Australia/Melbourne')::date d) t
  ), summary as (
    select c.total, p.*, case when p.key_hash is null
      then (c.last_post_at at time zone 'Australia/Melbourne')::date else p.previous_day end as prior
    from dq_quickies_private.counts c left join dq_quickies_private.periods p using(key_hash)
    where c.key_hash = dq_quickies_private.key_hash(p_key)
  )
  select jsonb_build_object('total', total,
    'today', case when last_day = d then today else 0 end,
    'week', case when last_day >= w then week else 0 end,
    'month', case when last_day >= m then month else 0 end,
    'year', case when last_day >= y then year else 0 end,
    'partial', array_remove(array[case when prior >= d then 'today' end,
      case when prior >= w then 'week' end, case when prior >= m then 'month' end,
      case when prior >= y then 'year' end], null))
  from summary cross join bounds;
$$;
revoke all on function dq_quickies_private.stats(text) from public, anon, authenticated;
grant execute on function dq_quickies_private.stats(text) to anon, authenticated;

create function public.dq_quickies_stats(p_key text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select dq_quickies_private.stats(p_key);
$$;
revoke all on function public.dq_quickies_stats(text) from public, anon, authenticated;
grant execute on function public.dq_quickies_stats(text) to anon, authenticated;
