// Recado Encantado (29/11): o QR Code e o copia e cola do Pix de um pedido, lidos do Asaas na hora.
// A página de pagamento (obrigado.html?pagar=1) chama aqui quando abre ou é recarregada. Só devolve enquanto o pedido espera o pagamento.
import { NextRequest, NextResponse } from 'next/server'
import { recadoDb as db } from '@/lib/recado/db'
import { ehCobrancaPix, pixDaCobranca } from '@/lib/recado/gateway'

export const dynamic = 'force-dynamic'
const sem = { headers: { 'Cache-Control': 'no-store' } }

export async function GET(req: NextRequest) {
  const c = String(req.nextUrl.searchParams.get('c') || '').toUpperCase().replace(/[^A-Z0-9-]/g, '')
  if (!c) return NextResponse.json({ erro: 'sem código' }, { status: 400 })
  const [p] = await db.busca('pedidos', `codigo=eq.${c}&select=status,gateway,gateway_id,checkout_url,preco`)
  if (!p) return NextResponse.json({ erro: 'pedido não encontrado' }, { status: 404 })
  if (p.status !== 'aguardando_pagamento') return NextResponse.json({ status: p.status }, sem)
  if (p.gateway !== 'asaas' || !ehCobrancaPix(p.gateway_id)) return NextResponse.json({ status: p.status, cartao: p.checkout_url }, sem)
  try {
    const pix = await pixDaCobranca(p.gateway_id)
    return NextResponse.json({ status: p.status, preco: +p.preco || 0, cartao: p.checkout_url, ...(pix || {}) }, sem)
  } catch (e) {
    console.error('recado/pix', String(e).slice(0, 300))
    // sem o QR Code agora: a página mostra o link da fatura (Pix ou cartão), pra pessoa nunca ficar sem como pagar
    return NextResponse.json({ status: p.status, cartao: p.checkout_url, erro: 'o código Pix não carregou' }, sem)
  }
}
