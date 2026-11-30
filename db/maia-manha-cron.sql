-- Maia: o pedido dos bolões às 7h45 (30/11, lib/maia/pedido-boloes.ts). A rotina de hora em hora roda aos 5 min (maia-cron.sql);
-- este agendador chama a rota leve /api/maia/manha aos 45 min das 6h às 12h (horário de Brasília = 9h às 15h UTC), segunda a sábado.
-- A rota só faz alguma coisa no negócio com meta.manha.bolao = true e na hora certa do fuso dele. Sem este agendador o pedido sai às 8h05.
-- Troca COLOCA_A_CHAVE pela chave (MAIA_ROTINA_CHAVE) antes de rodar no editor SQL do Supabase. Pra parar: select cron.unschedule('maia-manha');
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('maia-manha') where exists (select 1 from cron.job where jobname = 'maia-manha');
select cron.schedule('maia-manha', '45 9-15 * * 1-6', $$
  select net.http_get(
    url := 'https://www.carreiranodigital.com/api/maia/manha',
    headers := jsonb_build_object('x-chave', 'COLOCA_A_CHAVE'),
    timeout_milliseconds := 60000
  )
$$);
