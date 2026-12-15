// Clientes de Volta: a página de obrigado pergunta o andamento a cada 4 s.
// GET ?c=CODIGO[&pix=1] → { status, preco, tipo, acesso_url?, cartao_url?, pix? }
// Enquanto espera o pagamento, confere direto no Asaas (não depende só do aviso). No máximo uma conferência a cada 8 s por pedido.
import { NextRequest } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { limpaCodigo, cdvConfig } from '@/lib/clientesdevolta/config'
import { conferePagamento, qrDoPix, pixDepois, cpfValido } from '@/lib/clientesdevolta/gateway'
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

// 15/12: quem pulou o CPF no formulário gera o Pix aqui, na página de pagamento, sem refazer o pedido.
// POST { c, cpf } → { ok, pix? }. O CPF só vai pro Asaas; não fica guardado no pedido.
const tentPix = new Map<string, number>()
export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const c = limpaCodigo(b.c)
  if (!c.startsWith(cdvConfig.prefixo)) return resposta({ erro: 'sem código' }, 400)
  if (!cpfValido(b.cpf)) return resposta({ erro: 'Esse CPF não confere. Confere os números.' }, 400)
  const n = (tentPix.get(c) || 0) + 1
  tentPix.set(c, n); if (tentPix.size > 5000) tentPix.clear()
  if (n > 5) return resposta({ erro: 'Muitas tentativas. Usa o cartão ou responde o e-mail do pedido.' }, 429)
  const p = await db.um('pedidos', { codigo: c })
  if (!p) return resposta({ erro: 'pedido não encontrado' }, 404)
  if (p.status !== 'aguardando_pagamento') return resposta({ erro: 'Este pedido não está mais esperando pagamento.' }, 409)
  if (p.gateway_id) return resposta({ ok: true })
  try {
    const ct = p.contato || {}
    const r = await pixDepois({ codigo: c, preco: +p.preco, descricao: `${cdvConfig.marca}${p.tipo === 'bump' ? ': ' + cdvConfig.bump.nome : p.bump ? ' + ' + cdvConfig.bump.nome : ''}`, nome: ct.nome || '', email: ct.email || '', whatsapp: ct.whatsapp || '', cpf: String(b.cpf).replace(/\D/g, '') })
    await db.atualiza('pedidos', { id: p.id }, { gateway_id: r.id })
    return resposta({ ok: true })
  } catch (e: any) {
    console.error('pix depois', c, String(e?.message || e).slice(0, 200))
    return resposta({ erro: 'Não deu pra gerar o Pix agora. Tenta de novo em instantes ou usa o cartão.' }, 502)
  }
}
