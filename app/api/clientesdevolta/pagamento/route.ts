// Clientes de Volta: aviso de pagamento do Asaas (mesmo formato do aviso do Recado). Rota própria, pra não mexer no /api/recado/pagamento.
// Segredo: CDV_WEBHOOK_SEGREDO (o token do webhook no Asaas, que chega no cabeçalho asaas-access-token, ou ?s= na URL).
// A conta do Asaas é a da escola: aviso que não é de pedido "VOLTA-" responde ok e passa direto (pra não travar a fila do Asaas).
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { cdvConfig } from '@/lib/clientesdevolta/config'
import { lerAviso } from '@/lib/clientesdevolta/gateway'
import { marcaPago } from '@/lib/clientesdevolta/pago'

export const maxDuration = 30
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function POST(req: NextRequest) {
  const seg = (process.env.CDV_WEBHOOK_SEGREDO || '').trim()
  const veio = req.headers.get('asaas-access-token') || req.nextUrl.searchParams.get('s') || ''
  if (!seg || !igual(veio, seg)) return new NextResponse(null, { status: 401 })
  try {
    const a = lerAviso(await req.json())
    let p: any = a.codigo.startsWith(cdvConfig.prefixo) ? await db.um('pedidos', { codigo: a.codigo }) : null
    // reserva: pagamento pelo link do cartão sem o código (acha pelo id do link ou da cobrança Pix guardados no pedido)
    if (!p && a.link) p = await db.um('pedidos', { cartao_id: a.link })
    if (!p && a.id) p = await db.um('pedidos', { gateway_id: a.id })
    if (!p) return NextResponse.json({ ok: true })
    await db.evento('aviso_pagamento', { pedido_id: p.id }, { pago: a.pago, forma: a.forma })
    if (a.pago && p.status === 'aguardando_pagamento') await marcaPago(p.codigo, { forma: a.forma, taxa: a.taxa, fonte: 'aviso' })
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('cdv/pagamento', e)
    return new NextResponse(null, { status: 500 })
  }
}
