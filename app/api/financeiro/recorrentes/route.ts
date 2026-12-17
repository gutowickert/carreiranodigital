import { NextResponse } from 'next/server'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { orgDaRequest } from '@/lib/org'
import { quemEuVejo } from '@/lib/quem-eu-vejo'
import { hojeBR, isoBR } from '@/lib/periodos'
import { valorBR } from '@/lib/valor-br'
import { ROTEIROS, type Produto } from '@/lib/entrega'

// CLIENTES COM RECORRÊNCIA (13/10/2026, pedido do Rick) — os clientes do CRM que pagam por mês e o
// botão de "pagou" que lança no financeiro. Desde 17/12/2026 a tela é por mês: a rota manda todos os
// meses de cada cliente (do início até `MESES` à frente) e a tela escolhe qual mostrar.
//
// A ADESÃO/IMPLANTAÇÃO vem junto: é o lançamento do mesmo grupo com `recorrente = false`, a mesma marca
// do motor e da Maia. Aqui ela só é BAIXADA (previsto → realizado); nunca criada.
//
// ⚠️ OS DADOS SÃO OS DO CADASTRO, não uma cópia. Valor, dia e início saem de `projetos`
// (mensalidade_valor, mensalidade_dia, cobranca_desde) — os mesmos que se editam em
// Sistemas → Clientes do CRM. Cliente sem início ou sem dia não aparece nos meses: a tela diz o que falta.
//
// ⚠️ NÃO CRIA OS 12 MESES DE UMA VEZ. O lançamento só nasce no clique de "pagou" — 12 previstos de
// cara inflariam o "previsto" do Fluxo e dos relatórios.
//
// ⚠️ NUNCA DUPLICA. O mês de um cliente é `grupo_recorrencia = projeto.id` + `mes_referencia`, a
// mesma chave do motor (lib/mensalidades.ts). Se o motor já criou o previsto daquele mês, o "pagou"
// ATUALIZA esse previsto pra realizado; se não existe, cria já realizado — e o motor, achando o mês,
// não cria outro.

const CATEGORIA = 'mensalidade_cliente'
const MESES = 12

const ok = (o: any) => NextResponse.json({ ok: true, ...o })
const erro = (m: string, s = 200) => NextResponse.json({ ok: false, error: m }, { status: s })

// mesmo critério de Clientes do CRM: aqui aparece valor de contrato de cliente
async function souAdmin(auth: string | null, org: string) {
  const quem = await quemEuVejo(auth, org)
  if (!quem) return null
  const { data } = await sb.from('usuarios_perfil').select('papel').eq('id', quem.eu.id).maybeSingle()
  return data?.papel === 'admin' ? quem : null
}

/** O vencimento daquele mês. Dia 31 em mês de 30 cai no último dia — igual ao motor. */
function vencimento(ano: number, mes0: number, dia: number): string {
  const ultimo = new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate()
  const d = Math.min(Math.max(1, dia), ultimo)
  return `${ano}-${String(mes0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Os meses de cobrança do início até `ate` (no mínimo 12). Pula o mês do início se o vencimento cai antes dele (como o motor). */
function mesesDesde(desde: string, dia: number, ate: string) {
  const out: { mes: string; vence: string }[] = []
  const ini = new Date(desde + 'T12:00:00Z')
  for (let d = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth(), 1)); out.length < 240; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const vence = vencimento(d.getUTCFullYear(), d.getUTCMonth(), dia)
    if (vence < desde) continue
    if (out.length >= MESES && vence.slice(0, 7) > ate.slice(0, 7)) break
    out.push({ mes: vence.slice(0, 8) + '01', vence })
  }
  return out
}

export async function GET(req: Request) {
  try {
    const auth = req.headers.get('authorization')
    const org = await orgDaRequest(auth)
    if (!(await souAdmin(auth, org))) return erro('só administradores', 403)

    // os clientes são os sistemas de cliente ativos com contrato ligado (os internos nunca cobram)
    const { data: insts } = await sb.from('instalacoes')
      .select('nome, projeto_id').eq('org_id', org).eq('ativo', true).eq('tipo', 'cliente').not('projeto_id', 'is', null)
    const ids = [...new Set((insts || []).map(i => i.projeto_id as string))]
    const { data: projetos } = ids.length
      ? await sb.from('projetos')
        .select('id, cliente, produto, observacoes, status, mensalidade_dia, mensalidade_valor, cobranca_desde')
        .in('id', ids).in('status', ['ativo', 'manutencao', 'cancelado'])
      : { data: [] as any[] }

    // os lançamentos desses clientes, mensalidade e adesão (poucos: 1 por mês por cliente — sem risco do limite de 1000)
    const pids = (projetos || []).map((p: any) => p.id)
    const { data: lancs } = pids.length
      ? await sb.from('lancamentos_empresa')
        .select('id, descricao, valor, status, mes_referencia, data_vencimento, data_pagamento, conta_id, grupo_recorrencia, recorrente')
        .eq('org_id', org).in('grupo_recorrencia', pids).eq('tipo', 'receita')
      : { data: [] as any[] }

    const hoje = hojeBR()
    const ate = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`   // o mesmo mês do ano que vem (só ano e mês contam)
    const rotulo = (l: any) => /^ades/i.test(l.descricao || '') ? 'Adesão' : 'Implantação'
    // PROVISÓRIO (17/12/2026): o banco ainda recusa produto 'maia' (projetos_produto_check). Até o Guto liberar, os
    // clientes da Maia estão gravados como 'crm' com esta marca no começo das observações do contrato.
    const produtoDe = (p: any) => /^CLIENTE DA MAIA\b/.test(p.observacoes || '') ? 'maia' : p.produto
    const nomeDe = (p: any) => (insts || []).find(i => i.projeto_id === p.id)?.nome || p.cliente

    // CANCELADOS (17/12/2026, pedido do Rick, com a GAJA): vão num bloco à parte, só com o que foi pago.
    // Não têm mês a vencer nem vencido: o motor já não gera pra contrato cancelado.
    const idsCancelados = (projetos || []).filter((p: any) => p.status === 'cancelado').map((p: any) => p.id)
    const { data: baixas } = idsCancelados.length
      ? await sb.from('projeto_andamentos').select('projeto_id, criado_em')
        .in('projeto_id', idsCancelados).eq('tipo', 'cancelado').order('criado_em', { ascending: false })
      : { data: [] as any[] }
    const cancelados = (projetos || []).filter((p: any) => p.status === 'cancelado').map((p: any) => {
      const em = (baixas || []).find((b: any) => b.projeto_id === p.id)?.criado_em
      return {
        id: p.id, nome: nomeDe(p), contrato: p.cliente, produto: produtoDe(p), canceladoEm: em ? isoBR(new Date(em)) : null,
        pagos: (lancs || []).filter((l: any) => l.grupo_recorrencia === p.id && l.status === 'realizado')
          .map((l: any) => ({
            mes: String(l.mes_referencia).slice(0, 10), valor: Number(l.valor), rotulo: l.recorrente ? null : rotulo(l),
            pagoEm: l.data_pagamento ? String(l.data_pagamento).slice(0, 10) : null,
          }))
          .sort((a: any, b: any) => a.mes.localeCompare(b.mes)),
      }
    })

    const clientes = (projetos || []).filter((p: any) => p.status !== 'cancelado').map((p: any) => {
      const nome = nomeDe(p)
      const avulsos = (lancs || []).filter((l: any) => l.grupo_recorrencia === p.id && !l.recorrente).map((l: any) => {
        const pago = l.status === 'realizado', vence = String(l.data_vencimento).slice(0, 10)
        return {
          mes: vence.slice(0, 8) + '01', vence, valor: Number(l.valor), rotulo: rotulo(l),
          situacao: pago ? 'pago' : vence < hoje ? 'vencido' : 'a_vencer',
          pagoEm: pago && l.data_pagamento ? String(l.data_pagamento).slice(0, 10) : null, lancamentoId: l.id,
        }
      })
      const falta = !p.mensalidade_valor ? 'valor da mensalidade' : !p.mensalidade_dia ? 'dia do vencimento' : !p.cobranca_desde ? 'data de início da cobrança' : null
      if (falta) return { id: p.id, nome, contrato: p.cliente, produto: produtoDe(p), valor: p.mensalidade_valor, dia: p.mensalidade_dia, desde: p.cobranca_desde, falta, meses: avulsos }

      const mensalidades = mesesDesde(p.cobranca_desde, p.mensalidade_dia, ate).map(m => {
        const l = (lancs || []).find((x: any) => x.grupo_recorrencia === p.id && x.recorrente && String(x.mes_referencia).slice(0, 10) === m.mes)
        const pago = l?.status === 'realizado'
        const vence = l?.data_vencimento ? String(l.data_vencimento).slice(0, 10) : m.vence
        return {
          mes: m.mes, vence,
          valor: Number(l?.valor ?? p.mensalidade_valor),
          situacao: pago ? 'pago' : vence < hoje ? 'vencido' : 'a_vencer',
          pagoEm: pago ? (l.data_pagamento ? String(l.data_pagamento).slice(0, 10) : null) : null,
          lancamentoId: l?.id || null, rotulo: null,
        }
      })
      const meses = [...avulsos, ...mensalidades].sort((a, b) => a.vence.localeCompare(b.vence))
      return { id: p.id, nome, contrato: p.cliente, produto: produtoDe(p), valor: Number(p.mensalidade_valor), dia: p.mensalidade_dia, desde: p.cobranca_desde, falta: null, meses }
    })

    const { data: caixas } = await sb.from('contas_financeiras').select('id, nome').eq('ativo', true).order('nome')
    return ok({ clientes, cancelados, caixas: caixas || [], hoje })
  } catch (e: any) {
    return erro(e?.message || 'erro')
  }
}

// "PAGOU" — grava o pagamento de UM mês de UM cliente.
export async function POST(req: Request) {
  try {
    const auth = req.headers.get('authorization')
    const org = await orgDaRequest(auth)
    if (!(await souAdmin(auth, org))) return erro('só administradores', 403)

    const b = await req.json().catch(() => ({} as any))
    if (b.acao === 'novo_cliente') return novoCliente(org, b)
    const projetoId = (b.projeto_id || '').toString()
    const mes = (b.mes || '').toString()
    const contaId = (b.conta_id || '').toString()
    const dataPag = (b.data_pagamento || '').toString()
    const valor = valorBR(b.valor)
    const adesaoId = (b.adesao_id || '').toString()
    if (!projetoId) return erro('falta o cliente')
    if (!adesaoId && !/^\d{4}-\d{2}-01$/.test(mes)) return erro('mês inválido')
    if (!contaId) return erro('escolha o caixa onde o dinheiro entrou')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataPag)) return erro('data do pagamento inválida')
    if (dataPag > hojeBR()) return erro('a data do pagamento não pode ser depois de hoje')
    if (!Number.isFinite(valor) || valor <= 0) return erro('valor inválido: escreva como 1500 ou 1.500,00')

    if (adesaoId) {
      const { data: caixaA } = await sb.from('contas_financeiras').select('id').eq('id', contaId).eq('ativo', true).maybeSingle()
      if (!caixaA) return erro('caixa não encontrado')
      // só baixa a adesão DESTE cliente e só se ainda estiver prevista (clique repetido não grava de novo)
      const { data: baixada, error } = await sb.from('lancamentos_empresa').update({
        status: 'realizado', data_pagamento: dataPag, conta_id: contaId, valor,
      }).eq('id', adesaoId).eq('org_id', org).eq('grupo_recorrencia', projetoId).eq('tipo', 'receita')
        .eq('recorrente', false).eq('status', 'previsto').select('id')
      if (error) return erro(error.message)
      if (!baixada?.length) return erro('esta adesão não está mais em aberto. Atualize a tela e confira')
      return ok({ atualizado: true })
    }

    const { data: p } = await sb.from('projetos')
      .select('id, cliente, mensalidade_dia, mensalidade_valor, cobranca_desde').eq('id', projetoId).maybeSingle()
    if (!p) return erro('cliente não encontrado')
    if (!p.mensalidade_dia || !p.cobranca_desde) return erro('a cobrança deste cliente não está completa em Clientes do CRM')
    const vence = vencimento(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1, p.mensalidade_dia)
    if (vence < p.cobranca_desde) return erro('este mês é anterior ao início da cobrança')

    const { data: caixa } = await sb.from('contas_financeiras').select('id').eq('id', contaId).eq('ativo', true).maybeSingle()
    if (!caixa) return erro('caixa não encontrado')

    // sem maybeSingle: com 2 linhas ele devolve vazio e a gente criaria uma terceira
    const { data: doMes, error: eLer } = await sb.from('lancamentos_empresa')
      .select('id, status').eq('org_id', org).eq('grupo_recorrencia', p.id).eq('mes_referencia', mes).eq('recorrente', true)
    if (eLer) return erro(eLer.message)
    if ((doMes || []).some(l => l.status === 'realizado')) return erro('este mês já está pago')
    if ((doMes || []).length > 1) return erro('este mês tem mais de um lançamento — confira em Lançamentos antes')
    const existe = doMes?.[0]

    if (existe) {
      // o previsto que o motor criou vira o pagamento — sem criar outro (contaria o dinheiro duas vezes)
      const { error } = await sb.from('lancamentos_empresa').update({
        status: 'realizado', data_pagamento: dataPag, conta_id: contaId, valor,
      }).eq('id', existe.id).eq('status', 'previsto')
      if (error) return erro(error.message)
      return ok({ atualizado: true })
    }

    const { error } = await sb.from('lancamentos_empresa').insert({
      org_id: org, tipo: 'receita', categoria: CATEGORIA, unidade: 'geral',
      descricao: `Mensalidade ${p.cliente}`,
      valor, mes_referencia: mes, data_vencimento: vence, data_pagamento: dataPag,
      status: 'realizado', recorrente: true, grupo_recorrencia: p.id, conta_id: contaId,
    })
    if (error) return erro(error.message)
    return ok({ criado: true })
  } catch (e: any) {
    return erro(e?.message || 'erro')
  }
}

// "+ ADICIONAR CLIENTE" (13/11/2026, pedido do Rick) — cliente que não passou pelo CRM entra direto aqui.
// Grava o mínimo que a tela precisa pra mostrar o cliente: um contrato em `projetos` (status
// 'manutencao', SEM marcos — nada cai na agenda) e o cadastro em `instalacoes` ligado a ele. Valor,
// dia e início continuam editáveis em Clientes do CRM. Nenhum lançamento nasce aqui.
const PRODUTOS_OK = ['crm', 'crm_trafego', 'deu_venda', 'combo', 'maia']

async function novoCliente(org: string, b: any) {
  const nome = (b.nome || '').toString().trim().slice(0, 120)
  const produto = (b.produto || '').toString()
  const valor = valorBR(b.valor)
  const dia = Number(b.dia)
  const desde = (b.desde || '').toString()
  if (!nome) return erro('falta o nome do cliente')
  if (!PRODUTOS_OK.includes(produto)) return erro('escolha o que o cliente contratou')
  if (!Number.isFinite(valor) || valor <= 0) return erro('valor da mensalidade inválido')
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return erro('o dia do vencimento tem que ser de 1 a 31')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return erro('informe a partir de quando cobra')

  // mesmo nome em Clientes do CRM: não cria outro (seria o mesmo cliente duas vezes na cobrança)
  const { data: iguais, error: eBusca } = await sb.from('instalacoes').select('id')
    .eq('org_id', org).ilike('nome', nome.replace(/[%_\\]/g, '\\$&'))
  if (eBusca) return erro(eBusca.message)
  if ((iguais || []).length) return erro('já existe um cliente com esse nome em Clientes do CRM')

  const r = ROTEIROS[produto as Produto]
  const { data: proj, error: eProj } = await sb.from('projetos').insert({
    org_id: org, cliente: nome, produto, data_inicio: desde,
    status: 'manutencao', fim_tipo: 'manutencao', aviso_fim_dias: r?.avisoFimDias ?? 30,
    prazo_meses: null, data_fim: null, fase: r?.fases[0]?.chave || null, participantes: [],
    mensalidade_valor: valor, mensalidade_dia: dia, cobranca_desde: desde,
    observacoes: 'Cadastrado em Financeiro → Clientes com recorrência (não passou pelo CRM).',
  }).select('id').single()
  if (eProj || !proj) return erro(eProj?.message || 'não consegui criar o contrato')

  const { error: eInst } = await sb.from('instalacoes').insert({
    org_id: org, nome, url: null, tipo: 'cliente', projeto_id: proj.id,
    observacoes: 'Cadastrado em Financeiro → Clientes com recorrência.', atualizado_em: new Date().toISOString(),
  })
  if (eInst) {
    // sem o cadastro o contrato ficaria solto, fora da tela: desfaz o que acabou de criar
    await sb.from('projetos').delete().eq('id', proj.id)
    return erro(eInst.message)
  }
  await sb.from('projeto_andamentos').insert({
    org_id: org, projeto_id: proj.id, tipo: 'criado',
    observacao: 'Contrato criado em Clientes com recorrência, sem roteiro de encontros.',
  })
  return ok({ cliente: true, id: proj.id })
}
