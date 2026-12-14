// Mais estrelas no Google: aviso de pagamento do Asaas, rota própria (igual ao /api/clientesdevolta/pagamento).
// Segredo: EST_WEBHOOK_SEGREDO (o token do webhook no Asaas, no cabeçalho asaas-access-token, ou ?s= na URL).
// O aviso também chega pelo repasse do /api/recado/pagamento (código "EST-"); os dois caminhos usam lib/estrelas/aviso.ts e marcam pago uma vez só.
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { avisoEstrelas } from '@/lib/estrelas/aviso'

export const maxDuration = 30
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function POST(req: NextRequest) {
  const seg = (process.env.EST_WEBHOOK_SEGREDO || '').trim()
  const veio = req.headers.get('asaas-access-token') || req.nextUrl.searchParams.get('s') || ''
  if (!seg || !igual(veio, seg)) return new NextResponse(null, { status: 401 })
  const corpo = await req.json().catch(() => null)
  if (!corpo) return NextResponse.json({ ok: true })
  const r = await avisoEstrelas(corpo)
  return r.ok ? NextResponse.json({ ok: true }) : new NextResponse(null, { status: 500 })
}
