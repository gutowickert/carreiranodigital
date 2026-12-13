// Clientes de Volta: varredura dos pedidos esperando pagamento das últimas 48 h, conferindo cada um direto no Asaas.
// Pra um cron da Vercel (cabeçalho Authorization: Bearer CRON_SECRET) ou à mão com ?chave=CDV_VARRE_CHAVE.
// Assim o pagamento confirma mesmo sem o aviso do Asaas e sem a pessoa voltar pra página de obrigado.
// 13/12: depois dos pagamentos, os lembretes da Maia por e-mail pra quem comprou e parou (lib/clientesdevolta/lembretes.ts).
// Pagamento vem primeiro e tem até 40 s; os lembretes usam o tempo que sobra e nunca derrubam a varredura.
import { NextRequest, NextResponse } from 'next/server'
import { cronOk } from '@/lib/cron-auth'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { conferePagamento } from '@/lib/clientesdevolta/gateway'
import { marcaPago } from '@/lib/clientesdevolta/pago'
import { rodaLembretes } from '@/lib/clientesdevolta/lembretes'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function autorizado(req: NextRequest) {
  const chave = req.nextUrl.searchParams.get('chave'), k = (process.env.CDV_VARRE_CHAVE || '').trim()
  if (k && chave === k) return true
  return cronOk(req)
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return new NextResponse(null, { status: 401 })
  const desde = new Date(Date.now() - 48 * 3600e3).toISOString()
  const lista = await db.busca('pedidos', { status: 'aguardando_pagamento' }, { desde, ordem: 'criado_em.desc', limite: 200 })
  const inicio = Date.now(), pagos: string[] = [], erros: string[] = []
  let conferidos = 0
  for (const p of lista) {
    if (Date.now() - inicio > 40e3) break   // deixa folga pro limite de 60 s (e pros lembretes); o que sobrar fica pra próxima rodada
    if (!p.gateway_id && !p.cartao_id) continue
    conferidos++
    try {
      const c = await conferePagamento(p)
      if (c.pago) { const r = await marcaPago(p.codigo, { forma: c.forma, taxa: c.taxa, fonte: 'varre' }); if (r.ok && !r.ja) pagos.push(p.codigo) }
    } catch (e) { erros.push(p.codigo + ': ' + String(e).slice(0, 120)) }
  }
  let lembretes: any = null
  if (Date.now() - inicio < 44e3) {
    try { lembretes = await rodaLembretes({ ate: inicio + 44e3 }) }
    catch (e) { lembretes = { ok: false, erro: String(e).slice(0, 160) }; console.error('cdv/lembretes', String(e).slice(0, 300)) }
  }
  return NextResponse.json({ ok: true, esperando: lista.length, conferidos, pagos, erros, lembretes })
}
