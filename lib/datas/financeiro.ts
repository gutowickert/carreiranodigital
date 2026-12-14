import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { hojeBR } from '@/lib/periodos'
import { datConfig, dataPorId } from './config'

// VENDA DO DATAS QUE VENDEM NO FINANCEIRO DA ESCOLA (13/12/2026), no mesmo jeito do Clientes de Volta (lib/clientesdevolta/financeiro.ts):
// receita e taxa do Asaas, as duas realizadas, no caixa "Asaas". Descrição: "Datas que vendem · <data> · pedido DAT-XXXXX".
// O código do pedido na descrição é a trava contra lançar duas vezes.
// DESLIGADO POR PADRÃO: só roda com DAT_FINANCEIRO=1 na Vercel (o Guto liga depois de conferir). Pedido de teste nunca lança.
// No modo de teste local (DAT_DB_LOCAL=1) também nunca lança: o financeiro é o banco de produção.

const ORG = '00000000-0000-0000-0000-0000000000cd'
const FORMA: Record<string, string> = { PIX: 'Pix', CREDIT_CARD: 'cartão', BOLETO: 'boleto', DEBIT_CARD: 'débito' }
export const financeiroLigado = () => process.env.DAT_FINANCEIRO === '1' && process.env.DAT_DB_LOCAL !== '1'

export async function lancaVendaDat(v: { codigo: string; data_id?: string; data_nome?: string; preco: number }, forma: string | null, taxa: number | null) {
  if (!financeiroLigado()) return { ok: true, pulou: 'financeiro desligado (DAT_FINANCEIRO)' }
  const valor = +v.preco
  if (!(valor > 0)) return { ok: true, pulou: 'sem preço' }

  const { data: caixa } = await sb.from('contas_financeiras').select('id').eq('ativo', true).ilike('nome', 'asaas').limit(1).maybeSingle()
  if (!caixa) return { ok: false, erro: 'caixa Asaas não encontrado' }

  const marca = `pedido ${v.codigo}`
  const { count } = await sb.from('lancamentos_empresa').select('id', { count: 'exact', head: true }).eq('conta_id', caixa.id).ilike('descricao', `%${marca}%`)
  if (count) return { ok: true, pulou: 'já lançado' }

  const hoje = hojeBR()
  const base = { org_id: ORG, unidade: 'geral', mes_referencia: hoje.slice(0, 7) + '-01', data_vencimento: hoje, data_pagamento: hoje, status: 'realizado', recorrente: false, conta_id: caixa.id }
  const nomeData = v.data_nome || dataPorId(v.data_id)?.nome || v.data_id || 'data'
  // categoria igual à do Recado e do Clientes de Volta ('turma'); trocar aqui se o Guto quiser uma categoria própria pra produto digital
  const linhas: any[] = [{ ...base, tipo: 'receita', categoria: 'turma', descricao: `${datConfig.marca} · ${nomeData} · ${marca}`, valor }]
  const t = Math.round((+(taxa || 0)) * 100) / 100
  if (t > 0) linhas.push({ ...base, tipo: 'custo', categoria: 'taxa_financeira', descricao: `Taxa Asaas${forma ? ` (${FORMA[forma] || forma})` : ''} · ${marca}`, valor: t })

  const { error } = await sb.from('lancamentos_empresa').insert(linhas)
  return error ? { ok: false, erro: error.message } : { ok: true, lancados: linhas.length }
}
