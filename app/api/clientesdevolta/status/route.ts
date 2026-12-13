// Clientes de Volta: a página de obrigado pergunta o andamento a cada 4 s.
// GET ?c=CODIGO[&pix=1] → { status, preco, tipo, acesso_url?, cartao_url?, pix? }
// Enquanto espera o pagamento, confere direto no Asaas (não depende só do aviso). No máximo uma conferência a cada 8 s por pedido.
import { NextRequest } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { limpaCodigo, cdvConfig } from '@/lib/clientesdevolta/config'
import { conferePagamento, qrDoPix } from '@/lib/clientesdevolta/gateway'
import { marcaPago } from '@/lib/clientesdevolta/pago'
import { resposta } from '@/lib/clientesdevolta/aluno'

export const dynamic = 'force-dynamic'
export const maxDuration = 30
const ultima = new Map<string, number>()

export async function GET(req: NextRequest) {
  const c = limpaCodigo(req.nextUrl.searchParams.get('c'))
  if (!c.startsWith(cdvConfig.prefixo)) return resposta({ erro: 'sem código' }, 400)
  let p = await db.um('pedidos', { codigo: c })
  if (!p) return resposta({ erro: 'pedido não encontrado' }, 404)

  if (p.status === 'aguardando_pagamento' && (p.gateway_id || p.cartao_id) && Date.now() - (ultima.get(c) || 0) > 8000) {
    ultima.set(c, Date.now())
    if (ultima.size > 5000) ultima.clear()
    try {
      const conf = await conferePagamento(p)
      if (conf.pago) {
        const r = await marcaPago(c, { forma: conf.forma, taxa: conf.taxa, fonte: 'status' })
        if (r.ok) p = (await db.um('pedidos', { codigo: c })) || p
      }
    } catch (e) { console.error('cdv/status conferência', c, String(e).slice(0, 200)) }
  }

  const out: any = { status: p.status, preco: +p.preco || 0, tipo: p.tipo || 'produto', bump: !!p.bump }
  if (p.status === 'pago') {
    const a = p.aluno_id ? await db.um('alunos', { id: p.aluno_id }) : null
    if (a) out.acesso_url = `/clientesdevolta/app.html?t=${encodeURIComponent(a.token)}`
  } else if (p.status === 'aguardando_pagamento') {
    out.cartao_url = p.checkout_url || null
    out.tem_pix = !!p.gateway_id
    if (req.nextUrl.searchParams.get('pix') === '1' && p.gateway_id) {
      const pix = await qrDoPix(p.gateway_id).catch(e => { console.error('cdv/status pix', String(e).slice(0, 200)); return null })
      out.pix = pix ? { imagem: pix.imagem, payload: pix.payload } : null
    }
  }
  return resposta(out)
}
