create table public.nuvem (
  i text primary key,
  m bigint not null,
  c text not null,
  v bigint not null
);
comment on table public.nuvem is 'Modelos e ajustes do aplicativo, cifrados no aparelho antes do envio. i = resumo do identificador, m = hora da mudança, v = ordem de chegada.';
create index nuvem_v_idx on public.nuvem (v);
create sequence public.nuvem_ordem;
alter table public.nuvem enable row level security;
revoke all on public.nuvem from anon, authenticated;
revoke all on sequence public.nuvem_ordem from anon, authenticated;

create function public.nuvem_troca(desde bigint, itens jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7301);
  insert into public.nuvem (i, m, c, v)
    select x.i, x.m, x.c, nextval('public.nuvem_ordem')
    from jsonb_to_recordset(itens) as x(i text, m bigint, c text)
  on conflict (i) do update set m = excluded.m, c = excluded.c, v = excluded.v
    where public.nuvem.m < excluded.m;
  if (select count(*) > 5000 or coalesce(sum(length(n.c)), 0) > 100000000 from public.nuvem n) then
    raise exception 'nuvem cheia';
  end if;
  return jsonb_build_object(
    'v', greatest(desde, coalesce((select max(n.v) from public.nuvem n), 0)),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('i', n.i, 'm', n.m, 'c', n.c) order by n.v) from public.nuvem n where n.v > desde), '[]'::jsonb));
end $$;
revoke all on function public.nuvem_troca(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.nuvem_troca(bigint, jsonb) to service_role;
grant select, insert, update on public.nuvem to service_role;
grant usage on sequence public.nuvem_ordem to service_role;
