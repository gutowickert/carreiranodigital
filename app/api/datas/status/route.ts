// Datas que vendem: a página de obrigado pergunta o andamento a cada 4 s.
// GET ?c=CODIGO[&pix=1] → { status, preco, tipo, acesso_url?, cartao_url?, pix? }
// Enquanto espera o pagamento, confere direto no Asaas (não depende só do aviso). No máximo uma conferência a cada 8 s por pedido.
import { NextRequest } from 'next/server'
import { datDb as db } from '@/lib/datas/db'
import { limpaCodigo, datConfig } from '@/lib/datas/config'
import { conferePagamento, qrDoPix } from '@/lib/datas/gateway'
import { marcaPago } from '@/lib/datas/pago'
import { resposta } from '@/lib/datas/aluno'

export const dynamic = 'force-dynamic'
export const maxDuration = 30
const ultima = new Map<string, number>()

export async function GET(req: NextRequest) {
  const c = limpaCodigo(req.nextUrl.searchParams.get('c'))
  if (!c.startsWith(datConfig.prefixo)) return resposta({ erro: 'sem código' }, 400)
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
    } catch (e) { console.error('dat/status conferência', c, String(e).slice(0, 200)) }
  }

  const out: any = { status: p.status, preco: +p.preco || 0, tipo: p.tipo || 'produto', data_id: p.data_id || null, data_nome: p.data_nome || null }
  if (p.status === 'pago') {
    const a = p.aluno_id ? await db.um('alunos', { id: p.aluno_id }) : null
    if (a) out.acesso_url = `/datas/app.html?t=${encodeURIComponent(a.token)}`
  } else if (p.status === 'aguardando_pagamento') {
    out.cartao_url = p.checkout_url || null
    out.tem_pix = !!p.gateway_id
    if (req.nextUrl.searchParams.get('pix') === '1' && p.gateway_id) {
      const pix = await qrDoPix(p.gateway_id).catch(e => { console.error('dat/status pix', String(e).slice(0, 200)); return null })
      out.pix = pix ? { imagem: pix.imagem, payload: pix.payload } : null
    }
  }
  return resposta(out)
}
