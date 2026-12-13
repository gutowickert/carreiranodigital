-- Clientes de Volta (12/12/2026): tabelas do produto digital de R$ 97 da escola. Prefixo cdv_.
-- Rodado no Supabase da escola em 12/12 com o ok do Guto. Só cria coisa nova: não mexe em tabela existente.
-- Acesso só pelo servidor (chave de serviço): RLS ligado e nenhuma política = ninguém de fora lê nem grava.

create table if not exists cdv_alunos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  token text not null unique,                 -- chave da área do aluno (32 caracteres), vai no link ?t=
  email text not null,
  nome text,
  whatsapp text,
  pedido_id uuid,                             -- o pedido que criou o aluno
  bump boolean not null default false,        -- comprou a missão extra "Atendimento pronto no WhatsApp"
  perfil jsonb not null default '{}'::jsonb,  -- ramo, cidade, vende, ticket, contatos_onde, clientes_qtd
  progresso jsonb not null default '{}'::jsonb,   -- { missao_id: { concluida_em } }
  entregas jsonb not null default '{}'::jsonb,    -- { missao_id: texto }
  resultado jsonb not null default '{}'::jsonb,   -- só números: enviados, responderam, vendas, valor (a lista de clientes nunca vem pro servidor)
  mensagens_usadas integer not null default 0     -- mensagens mandadas pra Maia (limite 300)
);
create index if not exists cdv_alunos_email on cdv_alunos (email);

create table if not exists cdv_pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  codigo text not null unique,                -- VOLTA-XXXXX (externalReference no Asaas)
  status text not null default 'aguardando_pagamento',   -- aguardando_pagamento | pago | cancelado | reembolsado
  tipo text not null default 'produto',       -- produto | bump (compra só da missão extra, de dentro da área do aluno)
  bump boolean not null default false,
  preco numeric(10,2) not null,
  contato jsonb not null default '{}'::jsonb, -- nome, email, whatsapp (o CPF não fica guardado: vai só pro Asaas)
  origem jsonb not null default '{}'::jsonb,  -- utm_*, visitante, teste, meta (fbp, fbc, ic_id, ip, navegador, url)
  gateway text,
  gateway_id text,                            -- id da cobrança Pix no Asaas (pay_...)
  cartao_id text,                             -- id do link de pagamento do cartão (até 12x)
  checkout_url text,                          -- endereço do link do cartão
  pago_em timestamptz,
  forma_pagamento text,
  taxa_gateway numeric(10,2),
  aluno_id uuid references cdv_alunos(id)
);
create index if not exists cdv_pedidos_status_criado on cdv_pedidos (status, criado_em desc);
create index if not exists cdv_pedidos_gateway on cdv_pedidos (gateway_id);
create index if not exists cdv_pedidos_cartao on cdv_pedidos (cartao_id);

create table if not exists cdv_mensagens (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  aluno_id uuid not null references cdv_alunos(id) on delete cascade,
  missao_id text not null,
  papel text not null check (papel in ('user', 'assistant')),
  texto text not null
);
create index if not exists cdv_mensagens_aluno_missao on cdv_mensagens (aluno_id, missao_id, criado_em);

create table if not exists cdv_eventos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  pedido_id uuid,
  aluno_id uuid,
  tipo text not null,                         -- criado, cobranca, aviso_pagamento, pago, aluno, email_acesso, capi, chat, chat_erro, ...
  detalhe jsonb not null default '{}'::jsonb
);
create index if not exists cdv_eventos_pedido on cdv_eventos (pedido_id);
create index if not exists cdv_eventos_aluno on cdv_eventos (aluno_id);
create index if not exists cdv_eventos_tipo_criado on cdv_eventos (tipo, criado_em desc);

alter table cdv_alunos enable row level security;
alter table cdv_pedidos enable row level security;
alter table cdv_mensagens enable row level security;
alter table cdv_eventos enable row level security;
