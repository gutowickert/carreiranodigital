-- Agendador do Instagram da Wood (02/12/2026): de 15 em 15 min o banco chama /api/wood/agenda, que publica no Instagram da Wood
-- os posts da agenda (bucket privado "wood") que já chegaram na hora. Separado da Maia. Pra parar: select cron.unschedule('wood-agenda');
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('wood-agenda') where exists (select 1 from cron.job where jobname = 'wood-agenda');
select cron.schedule('wood-agenda', '*/15 * * * *', $$
  select net.http_get(url := 'https://carreiranodigital.vercel.app/api/wood/agenda', timeout_milliseconds := 290000)
$$);
