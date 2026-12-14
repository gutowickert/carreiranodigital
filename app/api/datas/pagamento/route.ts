// Datas que vendem: aviso de pagamento do Asaas (mesmo formato do aviso do Recado), rota própria.
// Segredo: DAT_WEBHOOK_SEGREDO (o token do webhook no Asaas, no cabeçalho asaas-access-token, ou ?s= na URL).
// Os pedidos DAT- também chegam pelo repasse do /api/recado/pagamento (a conta do Asaas é a da escola e o aviso cadastrado é o do Recado);
// os dois caminhos chamam o mesmo trataAviso (lib/datas/pago.ts), que só marca uma vez.
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { trataAviso } from '@/lib/datas/pago'

export const maxDuration = 30
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function POST(req: NextRequest) {
  const seg = (process.env.DAT_WEBHOOK_SEGREDO || '').trim()
  const veio = req.headers.get('asaas-access-token') || req.nextUrl.searchParams.get('s') || ''
  if (!seg || !igual(veio, seg)) return new NextResponse(null, { status: 401 })
  try {
    await trataAviso(await req.json())
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('dat/pagamento', e)
    return new NextResponse(null, { status: 500 })
  }
}
