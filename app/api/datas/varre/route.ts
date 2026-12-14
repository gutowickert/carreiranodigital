// Datas que vendem: varredura dos pedidos esperando pagamento das últimas 48 h, conferindo cada um direto no Asaas (igual ao Clientes de Volta).
// Pra um cron da Vercel (cabeçalho Authorization: Bearer CRON_SECRET, a cada 15 min no vercel.json) ou à mão com ?chave=DAT_VARRE_CHAVE.
// Depois dos pagamentos: os avisos da Maia por e-mail (véspera de cada etapa do calendário, lib/datas/lembretes.ts) e, no dia
// datConfig.upsell.emailDia, o e-mail da liquidação de janeiro a R$ 90 pra quem recusou o upsell do Natal (lib/datas/oferta-janeiro.ts).
import { NextRequest, NextResponse } from 'next/server'
import { cronOk } from '@/lib/cron-auth'
import { datDb as db } from '@/lib/datas/db'
import { conferePagamento } from '@/lib/datas/gateway'
import { marcaPago } from '@/lib/datas/pago'
import { rodaLembretes } from '@/lib/datas/lembretes'
import { rodaOfertaJaneiro } from '@/lib/datas/oferta-janeiro'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function autorizado(req: NextRequest) {
  const chave = req.nextUrl.searchParams.get('chave'), k = (process.env.DAT_VARRE_CHAVE || '').trim()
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
    if (Date.now() - inicio > 35e3) break   // deixa folga pro limite de 60 s (e pros avisos); o que sobrar fica pra próxima rodada
    if (!p.gateway_id && !p.cartao_id) continue
    conferidos++
    try {
      const c = await conferePagamento(p)
      if (c.pago) { const r = await marcaPago(p.codigo, { forma: c.forma, taxa: c.taxa, fonte: 'varre' }); if (r.ok && !r.ja) pagos.push(p.codigo) }
    } catch (e) { erros.push(p.codigo + ': ' + String(e).slice(0, 120)) }
  }
  let lembretes: any = null, janeiro: any = null
  if (Date.now() - inicio < 40e3) {
    try { lembretes = await rodaLembretes({ ate: inicio + 46e3 }) }
    catch (e) { lembretes = { ok: false, erro: String(e).slice(0, 160) }; console.error('dat/lembretes', String(e).slice(0, 300)) }
  }
  if (Date.now() - inicio < 48e3) {
    try { janeiro = await rodaOfertaJaneiro({ ate: inicio + 54e3 }) }
    catch (e) { janeiro = { ok: false, erro: String(e).slice(0, 160) }; console.error('dat/oferta-janeiro', String(e).slice(0, 300)) }
  }
  return NextResponse.json({ ok: true, esperando: lista.length, conferidos, pagos, erros, lembretes, janeiro })
}
