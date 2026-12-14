// Raio-X do Negócio: aviso de pagamento do Asaas numa rota própria (reserva). O caminho principal é o repasse "RX-" dentro do /api/recado/pagamento,
// que é o aviso já cadastrado no Asaas da escola; esta rota só vale se o Guto cadastrar um aviso separado (RX_WEBHOOK_SEGREDO).
// Segredo: RX_WEBHOOK_SEGREDO (o token do webhook no Asaas, no cabeçalho asaas-access-token, ou ?s= na URL).
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { lerAviso } from '@/lib/raiox-loja/gateway'
import { trataAviso } from '@/lib/raiox-loja/pago'

export const maxDuration = 30
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function POST(req: NextRequest) {
  const seg = (process.env.RX_WEBHOOK_SEGREDO || '').trim()
  const veio = req.headers.get('asaas-access-token') || req.nextUrl.searchParams.get('s') || ''
  if (!seg || !igual(veio, seg)) return new NextResponse(null, { status: 401 })
  try {
    await trataAviso(lerAviso(await req.json()))
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('rx/pagamento', e)
    return new NextResponse(null, { status: 500 })
  }
}
