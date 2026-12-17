-- The last credit before rolling tracking is independently dated. It is never
-- included in the rolling counters. Count it once at read time, without backfilling
-- undated notes or altering lifetime totals. Keep partial for older clients.
create or replace function dq_quickies_private.stats(p_key text) returns jsonb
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
    'today', case when last_day = d then today else 0 end
      + case when prior >= d then 1 else 0 end,
    'week', case when last_day >= w then week else 0 end
      + case when prior >= w then 1 else 0 end,
    'month', case when last_day >= m then month else 0 end
      + case when prior >= m then 1 else 0 end,
    'year', case when last_day >= y then year else 0 end
      + case when prior >= y then 1 else 0 end,
    'partial', array_remove(array[case when prior >= d then 'today' end,
      case when prior >= w then 'week' end, case when prior >= m then 'month' end,
      case when prior >= y then 'year' end], null))
  from summary cross join bounds;
$$;
