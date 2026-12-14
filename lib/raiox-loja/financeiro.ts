import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { hojeBR } from '@/lib/periodos'
import { rxConfig } from './config'

// VENDA DO RAIO-X DO NEGÓCIO NO FINANCEIRO DA ESCOLA (14/12/2026), igual ao lib/clientesdevolta/financeiro.ts:
// receita e taxa do Asaas, as duas realizadas, no caixa "Asaas". O código do pedido na descrição é a trava contra lançar duas vezes.
// DESLIGADO POR PADRÃO: só roda com RX_FINANCEIRO=1 na Vercel (o Guto liga depois de conferir). Pedido de teste nunca lança.
// No modo de teste local (RX_DB_LOCAL=1) também nunca lança: o financeiro é o banco de produção.

const ORG = '00000000-0000-0000-0000-0000000000cd'
const FORMA: Record<string, string> = { PIX: 'Pix', CREDIT_CARD: 'cartão', BOLETO: 'boleto', DEBIT_CARD: 'débito' }
export const financeiroLigado = () => process.env.RX_FINANCEIRO === '1' && process.env.RX_DB_LOCAL !== '1'

export async function lancaVendaRx(v: { codigo: string; preco: number }, forma: string | null, taxa: number | null) {
  if (!financeiroLigado()) return { ok: true, pulou: 'financeiro desligado (RX_FINANCEIRO)' }
  const valor = +v.preco
  if (!(valor > 0)) return { ok: true, pulou: 'sem preço' }

  const { data: caixa } = await sb.from('contas_financeiras').select('id').eq('ativo', true).ilike('nome', 'asaas').limit(1).maybeSingle()
  if (!caixa) return { ok: false, erro: 'caixa Asaas não encontrado' }

  const marca = `pedido ${v.codigo}`
  const { count } = await sb.from('lancamentos_empresa').select('id', { count: 'exact', head: true }).eq('conta_id', caixa.id).ilike('descricao', `%${marca}%`)
  if (count) return { ok: true, pulou: 'já lançado' }

  const hoje = hojeBR()
  const base = { org_id: ORG, unidade: 'geral', mes_referencia: hoje.slice(0, 7) + '-01', data_vencimento: hoje, data_pagamento: hoje, status: 'realizado', recorrente: false, conta_id: caixa.id }
  // categoria igual à do Recado e do Clientes de Volta ('turma')
  const linhas: any[] = [{ ...base, tipo: 'receita', categoria: 'turma', descricao: `${rxConfig.marca} · ${marca}`, valor }]
  const t = Math.round((+(taxa || 0)) * 100) / 100
  if (t > 0) linhas.push({ ...base, tipo: 'custo', categoria: 'taxa_financeira', descricao: `Taxa Asaas${forma ? ` (${FORMA[forma] || forma})` : ''} · ${marca}`, valor: t })

  const { error } = await sb.from('lancamentos_empresa').insert(linhas)
  return error ? { ok: false, erro: error.message } : { ok: true, lancados: linhas.length }
}
