-- Datas que vendem (13/12/2026): tabelas do produto digital de R$ 90 por data da escola. Prefixo dat_.
-- Copiado de supabase/clientesdevolta.sql e adaptado: a data comprada fica no pedido e na área do aluno (uma área por data),
-- e o upsell do Natal (liquidação de janeiro por R$ 60) é um pedido próprio ligado ao do Natal (tipo 'upsell', pedido_pai).
-- AINDA NÃO RODADO. Só cria coisa nova: não mexe em tabela existente.
-- Acesso só pelo servidor (chave de serviço): RLS ligado e nenhuma política = ninguém de fora lê nem grava.

create table if not exists dat_alunos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  token text not null unique,                 -- chave da área da data (32 caracteres), vai no link ?t=
  email text not null,
  nome text,
  whatsapp text,
  pedido_id uuid,                             -- o pedido que criou a área
  data_id text not null,                      -- a data comprada (lib/datas/config.ts, DATAS): natal-2026, liquidacao-janeiro-2027, ...
  data_nome text,                             -- o nome da data na hora da compra ("Natal 2026")
  perfil jsonb not null default '{}'::jsonb,  -- ramo, cidade, vende, ticket, contatos_onde, clientes_qtd (vem junto pra próxima data do mesmo e-mail)
  progresso jsonb not null default '{}'::jsonb,   -- { missao_id: { concluida_em } }
  entregas jsonb not null default '{}'::jsonb,    -- { missao_id: texto }
  resultado jsonb not null default '{}'::jsonb,   -- só números: enviados, responderam, vendas, valor (a lista de clientes nunca vem pro servidor)
  mensagens_usadas integer not null default 0,    -- mensagens mandadas pra Maia nesta data (limite em config.ts)
  campanha jsonb,                                 -- 14/12: a campanha pronta gerada das 5 perguntas (oferta, 3 mensagens com o dia, 3 posts com a arte)
  geracoes integer not null default 0             -- quantas vezes a campanha foi gerada (limite geracoesMax em config.ts)
);
-- 14/12: na tabela que já existia
alter table dat_alunos add column if not exists campanha jsonb;
alter table dat_alunos add column if not exists geracoes integer not null default 0;
create index if not exists dat_alunos_email on dat_alunos (email);
create index if not exists dat_alunos_email_data on dat_alunos (email, data_id);

create table if not exists dat_pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  codigo text not null unique,                -- DAT-XXXXX (externalReference no Asaas)
  status text not null default 'aguardando_pagamento',   -- aguardando_pagamento | pago | cancelado | reembolsado
  tipo text not null default 'produto',       -- produto (compra pela página) | upsell (janeiro por R$ 60, na página de obrigado do Natal)
  pedido_pai uuid references dat_pedidos(id), -- no upsell: o pedido do Natal que gerou a oferta
  data_id text not null,                      -- a data comprada
  data_nome text,
  preco numeric(10,2) not null,
  contato jsonb not null default '{}'::jsonb, -- nome, email, whatsapp (o CPF não fica guardado: vai só pro Asaas)
  origem jsonb not null default '{}'::jsonb,  -- utm_*, visitante, teste, dono, upsell, pai (código do Natal), meta (fbp, fbc, ic_id, ip, navegador, url)
  gateway text,
  gateway_id text,                            -- id da cobrança Pix no Asaas (pay_...)
  cartao_id text,                             -- id do link de pagamento do cartão (até 12x)
  checkout_url text,                          -- endereço do link do cartão
  pago_em timestamptz,
  forma_pagamento text,
  taxa_gateway numeric(10,2),
  aluno_id uuid references dat_alunos(id)
);
create index if not exists dat_pedidos_status_criado on dat_pedidos (status, criado_em desc);
create index if not exists dat_pedidos_gateway on dat_pedidos (gateway_id);
create index if not exists dat_pedidos_cartao on dat_pedidos (cartao_id);
create index if not exists dat_pedidos_pai on dat_pedidos (pedido_pai);
create index if not exists dat_pedidos_data on dat_pedidos (data_id, status);

create table if not exists dat_mensagens (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  aluno_id uuid not null references dat_alunos(id) on delete cascade,
  missao_id text not null,
  papel text not null check (papel in ('user', 'assistant')),
  texto text not null
);
create index if not exists dat_mensagens_aluno_missao on dat_mensagens (aluno_id, missao_id, criado_em);

create table if not exists dat_eventos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  pedido_id uuid,
  aluno_id uuid,
  tipo text not null,                         -- criado, cobranca, aviso_pagamento, pago, aluno, email_acesso, capi, chat, chat_erro, lembrete,
                                              -- upsell (detalhe.acao: viu | recusou | aceitou), oferta_janeiro, financeiro_erro, ...
  detalhe jsonb not null default '{}'::jsonb
);
create index if not exists dat_eventos_pedido on dat_eventos (pedido_id);
create index if not exists dat_eventos_aluno on dat_eventos (aluno_id);
create index if not exists dat_eventos_tipo_criado on dat_eventos (tipo, criado_em desc);

alter table dat_alunos enable row level security;
alter table dat_pedidos enable row level security;
alter table dat_mensagens enable row level security;
alter table dat_eventos enable row level security;
