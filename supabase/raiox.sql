-- Raio-X do Negócio com a Maia (14/12/2026): produto digital de R$ 90 da escola. Prefixo rx_.
-- AINDA NÃO RODADO: o Guto revisa e roda no Supabase da escola. Só cria coisa nova: não mexe em tabela existente.
-- (Não confundir com a tabela antiga raiox_diagnosticos, do "Raio-x das vendas no WhatsApp" de 06/12: são produtos diferentes.)
-- Acesso só pelo servidor (chave de serviço): RLS ligado e nenhuma política = ninguém de fora lê nem grava.

create table if not exists rx_pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  codigo text not null unique,                -- RX-XXXXX (externalReference no Asaas e event_id do Purchase)
  status text not null default 'aguardando_pagamento'
    check (status in ('aguardando_pagamento', 'pago', 'gerando', 'pronto', 'erro', 'cancelado', 'reembolsado')),
  preco numeric(10,2) not null,
  entrada jsonb not null,                     -- { negocio, cidade, ramo, instagram?, site?, place_id? } (lib/raiox/tipos.ts)
  previa jsonb,                               -- resumo da prévia mostrada antes da compra (achado + concorrentes), só pra histórico
  contato jsonb not null default '{}'::jsonb, -- nome, email, whatsapp (o CPF não fica guardado: vai só pro Asaas)
  origem jsonb not null default '{}'::jsonb,  -- utm_*, visitante, teste, dono, meta { fbp, fbc, ic_id, ip, ua, url }
  token text unique,                          -- chave do relatório (/raiox/r?t=TOKEN), criada no pago
  gateway text,
  gateway_id text,                            -- id da cobrança Pix no Asaas (pay_...)
  cartao_id text,                             -- id do link de pagamento do cartão
  checkout_url text,                          -- endereço do link do cartão
  pago_em timestamptz,
  forma_pagamento text,
  taxa_gateway numeric(10,2),
  -- geração (motor lib/raiox): progresso ao vivo pra página de obrigado e trava contra gerar duas vezes
  progresso text,                             -- frase do momento ("lendo as avaliações dos concorrentes...")
  progresso_em timestamptz,
  gerando_desde timestamptz,                  -- quando a geração atual começou (passou de 7 min sem terminar = travou, pode pegar de novo)
  tentativas integer not null default 0,      -- quantas vezes a geração começou (desiste e avisa no 3º erro)
  erro text,
  raiox jsonb,                                -- o relatório pronto (tipo RaioX de lib/raiox/tipos.ts)
  pronto_em timestamptz,                      -- primeira vez que ficou pronto: conta os 30 dias do chat e do refazer
  refazer_em timestamptz,                     -- a partir de quando o botão "refazer meu raio-x" libera (pronto_em + 30 dias)
  refeito boolean not null default false,     -- já usou o refazer (1 vez)
  raiox_anterior jsonb,                       -- o primeiro relatório, guardado quando refaz (pra mostrar a nota de antes)
  mensagens_usadas integer not null default 0, -- mensagens mandadas pra Maia no chat (limite 60)
  avaliacoes_coladas jsonb                    -- até 3 avaliações do Google que o cliente colou no obrigado: [{autor, nota, texto, em}] (o Google não libera o texto por fora)
);
create index if not exists rx_pedidos_status_criado on rx_pedidos (status, criado_em desc);
create index if not exists rx_pedidos_gateway on rx_pedidos (gateway_id);
create index if not exists rx_pedidos_cartao on rx_pedidos (cartao_id);

create table if not exists rx_mensagens (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  pedido_id uuid not null references rx_pedidos(id) on delete cascade,
  papel text not null check (papel in ('user', 'assistant')),
  texto text not null
);
create index if not exists rx_mensagens_pedido on rx_mensagens (pedido_id, criado_em);

create table if not exists rx_eventos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  pedido_id uuid,
  tipo text not null,                         -- previa, criado, cobranca, aviso_pagamento, pago, gerar_inicio, pronto, gerar_erro, email_pronto, capi, chat, refazer, ...
  detalhe jsonb not null default '{}'::jsonb
);
create index if not exists rx_eventos_pedido on rx_eventos (pedido_id);
create index if not exists rx_eventos_tipo_criado on rx_eventos (tipo, criado_em desc);

alter table rx_pedidos enable row level security;
alter table rx_mensagens enable row level security;
alter table rx_eventos enable row level security;

-- Pega o próximo pedido pago que ainda não tem relatório (ou um que travou gerando há mais de 7 min) e já marca "gerando".
-- "for update skip locked": duas chamadas ao mesmo tempo nunca pegam o mesmo pedido. Devolve 0 ou 1 linha.
-- p_codigo: pega só esse pedido (o disparo logo depois do pago); nulo = o mais antigo da fila (a varredura).
create or replace function rx_pega_proximo(p_codigo text default null)
returns setof rx_pedidos
language plpgsql
security definer
set search_path = public
as $$
declare
  alvo uuid;
begin
  select id into alvo
    from rx_pedidos
   where (p_codigo is null or codigo = p_codigo)
     and tentativas < 3
     and (status = 'pago'
          or (status = 'gerando' and gerando_desde < now() - interval '7 minutes'))
   order by pago_em nulls last, criado_em
   limit 1
   for update skip locked;

  if alvo is null then
    return;
  end if;

  return query
    update rx_pedidos
       set status = 'gerando', gerando_desde = now(), tentativas = tentativas + 1,
           progresso = 'Começando o teu raio-x...', progresso_em = now(), erro = null
     where id = alvo
    returning *;
end;
$$;

-- a função só pode ser chamada pelo servidor (chave de serviço)
revoke all on function rx_pega_proximo(text) from public, anon, authenticated;
grant execute on function rx_pega_proximo(text) to service_role;
