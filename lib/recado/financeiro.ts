import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { hojeBR } from '@/lib/periodos'
import { nomeProduto } from '@/lib/recado/avisa-dono'

// VENDA DO RECADO NO FINANCEIRO DA ESCOLA (11/12/2026, pedido do Rick). O Asaas é a conta da escola: quando
// um pedido do Recado é pago, entram em Lançamentos a receita e a taxa do Asaas, as duas realizadas, no caixa
// "Asaas". Igual à HeroSpark, mas a taxa é a que o Asaas informa (value - netValue), não uma estimativa.
// Não cria lead. Reembolso não entra aqui (segue à mão). Vale só para vendas pagas depois desta mudança.

const ORG = '00000000-0000-0000-0000-0000000000cd'
const FORMA: Record<string, string> = { PIX: 'Pix', CREDIT_CARD: 'cartão', BOLETO: 'boleto', DEBIT_CARD: 'débito' }

export async function lancaVendaRecado(v: { codigo: string; personagem: string; pacote: string; preco: number }, forma: string | null, taxa: number | null) {
  const valor = +v.preco
  if (!(valor > 0)) return { ok: true, pulou: 'sem preço' }

  const { data: caixa } = await sb.from('contas_financeiras').select('id').eq('ativo', true).ilike('nome', 'asaas').limit(1).maybeSingle()
  if (!caixa) return { ok: false, erro: 'caixa Asaas não encontrado' }

  // o Asaas pode avisar duas vezes (confirmado e recebido): o código do pedido na descrição é a trava
  const marca = `pedido ${v.codigo}`
  const { count } = await sb.from('lancamentos_empresa').select('id', { count: 'exact', head: true })
    .eq('conta_id', caixa.id).ilike('descricao', `%${marca}%`)
  if (count) return { ok: true, pulou: 'já lançado' }

  const hoje = hojeBR()
  const base = {
    org_id: ORG, unidade: 'geral', mes_referencia: hoje.slice(0, 7) + '-01', data_vencimento: hoje, data_pagamento: hoje,
    status: 'realizado', recorrente: false, conta_id: caixa.id,
  }
  const linhas: any[] = [{ ...base, tipo: 'receita', categoria: 'turma', descricao: `Recado Encantado · ${nomeProduto(v.personagem, v.pacote)} · ${marca}`, valor }]
  const t = Math.round((+(taxa || 0)) * 100) / 100
  if (t > 0) linhas.push({ ...base, tipo: 'custo', categoria: 'taxa_financeira', descricao: `Taxa Asaas${forma ? ` (${FORMA[forma] || forma})` : ''} · ${marca}`, valor: t })

  const { error } = await sb.from('lancamentos_empresa').insert(linhas)
  return error ? { ok: false, erro: error.message } : { ok: true, lancados: linhas.length }
}
