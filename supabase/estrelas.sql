-- Mais estrelas no Google (13/12/2026): tabelas do produto digital de R$ 130 da escola. Prefixo est_.
-- Cópia adaptada de supabase/clientesdevolta.sql (sem bump). AINDA NÃO RODADO: o Guto revisa e roda no Supabase da escola.
-- Só cria coisa nova: não mexe em tabela existente.
-- Acesso só pelo servidor (chave de serviço): RLS ligado e nenhuma política = ninguém de fora lê nem grava.

create table if not exists est_alunos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  token text not null unique,                 -- chave da área do aluno (32 caracteres), vai no link ?t=
  email text not null,
  nome text,
  whatsapp text,
  pedido_id uuid,                             -- o pedido que criou o aluno
  perfil jsonb not null default '{}'::jsonb,  -- negocio, ramo, cidade, atende, contatos_onde, link_avaliacao (o link de avaliação é público)
  progresso jsonb not null default '{}'::jsonb,   -- { missao_id: { concluida_em } }
  entregas jsonb not null default '{}'::jsonb,    -- { missao_id: texto }
  resultado jsonb not null default '{}'::jsonb,   -- só números: inicio_total/nota, agora_total/nota, pedidos, avaliaram (a lista de clientes nunca vem pro servidor)
  mensagens_usadas integer not null default 0     -- mensagens mandadas pra Maia (limite 150)
);
create index if not exists est_alunos_email on est_alunos (email);

create table if not exists est_pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  codigo text not null unique,                -- EST-XXXXX (externalReference no Asaas)
  status text not null default 'aguardando_pagamento',   -- aguardando_pagamento | pago | cancelado | reembolsado
  tipo text not null default 'produto',
  preco numeric(10,2) not null,
  contato jsonb not null default '{}'::jsonb, -- nome, email, whatsapp (o CPF não fica guardado: vai só pro Asaas)
  origem jsonb not null default '{}'::jsonb,  -- utm_*, visitante, teste, previa (negócio e avaliações no Google na hora), meta (fbp, fbc, ic_id, ip, navegador, url)
  gateway text,
  gateway_id text,                            -- id da cobrança Pix no Asaas (pay_...)
  cartao_id text,                             -- id do link de pagamento do cartão (até 12x)
  checkout_url text,                          -- endereço do link do cartão
  pago_em timestamptz,
  forma_pagamento text,
  taxa_gateway numeric(10,2),
  aluno_id uuid references est_alunos(id)
);
create index if not exists est_pedidos_status_criado on est_pedidos (status, criado_em desc);
create index if not exists est_pedidos_gateway on est_pedidos (gateway_id);
create index if not exists est_pedidos_cartao on est_pedidos (cartao_id);

create table if not exists est_mensagens (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  aluno_id uuid not null references est_alunos(id) on delete cascade,
  missao_id text not null,
  papel text not null check (papel in ('user', 'assistant')),
  texto text not null
);
create index if not exists est_mensagens_aluno_missao on est_mensagens (aluno_id, missao_id, criado_em);

create table if not exists est_eventos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  pedido_id uuid,
  aluno_id uuid,
  tipo text not null,                         -- criado, cobranca, aviso_pagamento, pago, aluno, email_acesso, capi, chat, chat_erro, previa, lembrete, meta_batida, ...
  detalhe jsonb not null default '{}'::jsonb
);
create index if not exists est_eventos_pedido on est_eventos (pedido_id);
create index if not exists est_eventos_aluno on est_eventos (aluno_id);
create index if not exists est_eventos_tipo_criado on est_eventos (tipo, criado_em desc);

alter table est_alunos enable row level security;
alter table est_pedidos enable row level security;
alter table est_mensagens enable row level security;
alter table est_eventos enable row level security;
