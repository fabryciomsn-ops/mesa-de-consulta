-- Avisos agendados. O conteúdo chega já cifrado para o aparelho (Web Push, RFC 8291): aqui só se sabe a hora e o endereço de entrega.
create extension if not exists pg_cron;
create table public.avisos (
  id bigint generated always as identity primary key,
  quando timestamptz not null,
  ep text not null,
  c text not null,
  t smallint not null default 0
);
comment on table public.avisos is 'Avisos a enviar. ep = endereço de entrega do aparelho, c = conteúdo cifrado no aparelho, t = tentativas.';
create index avisos_quando_idx on public.avisos (quando);
create table public.avisos_cfg (um boolean primary key default true check (um), pub text, priv jsonb, ronda text not null);
comment on table public.avisos_cfg is 'Chave que identifica o servidor nos avisos e código da ronda. Só a função lê.';
insert into public.avisos_cfg (ronda) values (encode(extensions.gen_random_bytes(32), 'hex'));
create table public.avisos_mortos (ep text primary key, em timestamptz not null default now());
comment on table public.avisos_mortos is 'Aparelhos que deixaram de aceitar avisos.';
alter table public.avisos enable row level security;
alter table public.avisos_cfg enable row level security;
alter table public.avisos_mortos enable row level security;
revoke all on public.avisos, public.avisos_cfg, public.avisos_mortos from anon, authenticated;
grant select, insert, delete on public.avisos to service_role;
grant select, update on public.avisos_cfg to service_role;
grant select, insert, delete on public.avisos_mortos to service_role;

-- troca a lista inteira de uma vez e devolve os aparelhos que não aceitam mais
create function public.avisos_troca(itens jsonb) returns jsonb language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7302);
  -- o que já venceu e ainda não saiu fica para a ronda
  delete from public.avisos where quando > now();
  insert into public.avisos (quando, ep, c)
    select to_timestamp(x.q / 1000.0), x.ep, x.c from jsonb_to_recordset(itens) as x(q bigint, ep text, c text)
    where not exists (select 1 from public.avisos_mortos m where m.ep = x.ep);
  delete from public.avisos_mortos where em < now() - interval '60 days';
  return coalesce((select jsonb_agg(m.ep) from public.avisos_mortos m), '[]'::jsonb);
end $$;
-- retira da fila o que já venceu; aviso com mais de 6 horas de atraso não sai
create function public.avisos_pega() returns setof public.avisos language sql set search_path = '' as $$
  with v as (delete from public.avisos where id in (select id from public.avisos where quando <= now() order by quando limit 50 for update skip locked) returning *)
  select * from v where quando > now() - interval '6 hours';
$$;
revoke all on function public.avisos_troca(jsonb), public.avisos_pega() from public, anon, authenticated;
grant execute on function public.avisos_troca(jsonb), public.avisos_pega() to service_role;

select cron.schedule('avisos-ronda', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://mqcxyxtyxiommkffsowi.supabase.co/functions/v1/avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ronda', (select ronda from public.avisos_cfg)),
    body := '{"acao":"ronda"}'::jsonb)
  where exists (select 1 from public.avisos where quando <= now());
$$);
