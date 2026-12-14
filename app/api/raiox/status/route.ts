// Raio-X do Negócio: a página de obrigado pergunta o andamento a cada 4 s.
// GET ?c=CODIGO[&pix=1] → { status, preco, progresso?, relatorio_url?, cartao_url?, tem_pix?, pix? }
// Enquanto espera o pagamento, confere direto no Asaas (no máximo a cada 8 s por pedido). Depois de pago, devolve a frase do motor.
// Pedido pago parado (o disparo da geração se perdeu): pede a geração de novo, no máximo a cada 60 s (a trava do banco impede gerar duas vezes).
import { NextRequest } from 'next/server'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { limpaCodigo, rxConfig } from '@/lib/raiox-loja/config'
import { conferePagamento, qrDoPix, simulado } from '@/lib/raiox-loja/gateway'
import { marcaPago, disparaGeracao } from '@/lib/raiox-loja/pago'
import { resposta } from '@/lib/raiox-loja/http'

export const dynamic = 'force-dynamic'
export const maxDuration = 30
const ultima = new Map<string, number>(), cutucou = new Map<string, number>()

export async function GET(req: NextRequest) {
  const c = limpaCodigo(req.nextUrl.searchParams.get('c'))
  if (!c.startsWith(rxConfig.prefixo)) return resposta({ erro: 'sem código' }, 400)
  let p = await db.um('pedidos', { codigo: c })
  if (!p) return resposta({ erro: 'pedido não encontrado' }, 404)

  // só no teste local sem Asaas (RX_DB_LOCAL=1 e sem ASAAS_API_KEY): ?pagar_teste=1 marca o pedido como pago, pra testar a geração e as telas
  if (simulado() && p.status === 'aguardando_pagamento' && req.nextUrl.searchParams.get('pagar_teste') === '1') {
    await marcaPago(c, { forma: 'PIX', taxa: 0, fonte: 'teste' })
    p = (await db.um('pedidos', { codigo: c })) || p
  }

  if (p.status === 'aguardando_pagamento' && (p.gateway_id || p.cartao_id) && Date.now() - (ultima.get(c) || 0) > 8000) {
    ultima.set(c, Date.now())
    if (ultima.size > 5000) ultima.clear()
    try {
      const conf = await conferePagamento(p)
      if (conf.pago) {
        const r = await marcaPago(c, { forma: conf.forma, taxa: conf.taxa, fonte: 'status' })
        if (r.ok) p = (await db.um('pedidos', { codigo: c })) || p
      }
    } catch (e) { console.error('rx/status conferência', c, String(e).slice(0, 200)) }
  }

  // pago há mais de 40 s e ninguém pegou pra gerar: cutuca a geração
  if (p.status === 'pago' && p.pago_em && Date.now() - Date.parse(p.pago_em) > 40e3 && Date.now() - (cutucou.get(c) || 0) > 60e3) {
    cutucou.set(c, Date.now()); if (cutucou.size > 5000) cutucou.clear()
    await disparaGeracao(c, 'status')
  }

  const out: any = { status: p.status, preco: +p.preco || 0, negocio: p.entrada?.negocio || '' }
  if (['pago', 'gerando', 'pronto', 'erro'].includes(p.status)) {
    out.progresso = p.progresso || null
    out.pago = true
    if (p.token) out.relatorio_url = `/raiox/r?t=${encodeURIComponent(p.token)}`
  } else if (p.status === 'aguardando_pagamento') {
    out.cartao_url = p.checkout_url || null
    out.tem_pix = !!p.gateway_id
    if (req.nextUrl.searchParams.get('pix') === '1' && p.gateway_id) {
      const pix = await qrDoPix(p.gateway_id).catch(e => { console.error('rx/status pix', String(e).slice(0, 200)); return null })
      out.pix = pix ? { imagem: pix.imagem, payload: pix.payload } : null
    }
  }
  return resposta(out)
}
