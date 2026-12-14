// Mais estrelas no Google: a página de vendas manda os dados; salva o pedido, cria o Pix (com CPF) e o link do cartão (até 12x) e devolve tudo.
// Cópia do /api/clientesdevolta/pedido, sem bump. Se a pessoa usou a prévia grátis, o negócio e a contagem do Google vão juntos (origem.previa).
// Resposta: { codigo, pix?: { imagem, payload }, cartao_url }. A página vai pra /estrelas/obrigado.html?c=CODIGO.
import { NextRequest, NextResponse, after } from 'next/server'
import { randomBytes } from 'crypto'
import { estDb as db } from '@/lib/estrelas/db'
import { estConfig as cfg, reais } from '@/lib/estrelas/config'
import { criaCobrancas, cpfValido } from '@/lib/estrelas/gateway'
import { enviaMeta, rastroMeta } from '@/lib/estrelas/capi'
import { limpa } from '@/lib/estrelas/aluno'

export const maxDuration = 30
const codigo = () => cfg.prefixo + Array.from(randomBytes(5)).map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')
const emailOk = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)
// a Meta manda {{campaign.name}}/{{ad.name}} codificado duas vezes: decodifica pra bater com o nome na Meta (igual ao Recado)
const dec = (v: any) => { if (v == null) return v; let x = String(v); for (let i = 0; i < 2 && /%[0-9A-F]{2}|\+/i.test(x); i++) { try { x = decodeURIComponent(x.replace(/\+/g, ' ')) } catch { break } } return x.slice(0, 200) }

function montaOrigem(req: NextRequest, o: any) {
  o = o && typeof o === 'object' ? o : {}
  const out: any = {}
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'visitante']) if (o[k]) out[k] = k.startsWith('utm_c') ? dec(o[k]) : limpa(o[k], 200)
  if (o.teste === true || o.teste === 1 || o.teste === '1') out.teste = true
  if (o.dono === true) out.dono = true
  if (o.caminho === 'site') out.caminho = 'site'
  // a prévia grátis (negócio, cidade, ramo e o que o Google mostrou na hora): vira o começo do perfil e do painel do aluno
  if (o.previa && typeof o.previa === 'object') {
    const pv: any = {}
    for (const k of ['negocio', 'cidade', 'ramo', 'nome_google']) { const v = limpa(o.previa[k], 120); if (v) pv[k] = v }
    const total = Number(o.previa.total), nota = Number(o.previa.nota)
    if (o.previa.total != null && Number.isFinite(total) && total >= 0) pv.total = Math.min(Math.floor(total), 1_000_000)
    if (Number.isFinite(nota) && nota > 0 && nota <= 5) pv.nota = Math.round(nota * 10) / 10
    if (Object.keys(pv).length) out.previa = pv
  }
  out.meta = rastroMeta(req, o)
  return out
}

export async function POST(req: NextRequest) {
  try {
    const b: any = await req.json().catch(() => ({}))
    const cpf = cpfValido(b.cpf) ? String(b.cpf).replace(/\D/g, '') : undefined   // o CPF só vai pro Asaas; não fica guardado no pedido
    const nome = limpa(b.nome, 80), email = limpa(b.email, 120).toLowerCase()
    if (!nome || !emailOk(email)) return NextResponse.json({ erro: 'faltou o nome ou um e-mail válido' }, { status: 400 })
    let wa = String(b.whatsapp || '').replace(/\D/g, '')
    if (wa.length < 10 || wa.length > 13) return NextResponse.json({ erro: 'confira o número do WhatsApp (com DDD)' }, { status: 400 })
    if (!wa.startsWith('55') || wa.length <= 11) wa = '55' + wa
    const p: any = { codigo: codigo(), tipo: 'produto', preco: cfg.preco, contato: { nome, email, whatsapp: wa }, origem: montaOrigem(req, b.origem), status: 'aguardando_pagamento' }

    const salvo = await db.insere('pedidos', p)
    await db.evento('criado', { pedido_id: salvo.id }, { preco: p.preco, tem_cpf: !!cpf, previa: !!p.origem.previa })

    const cob = await criaCobrancas({ codigo: p.codigo, preco: p.preco, descricao: cfg.marca, nome: p.contato.nome, email: p.contato.email, whatsapp: p.contato.whatsapp, cpf })
    await db.atualiza('pedidos', { id: salvo.id }, { gateway: 'asaas', gateway_id: cob.pix_id, cartao_id: cob.cartao_id, checkout_url: cob.cartao_url })
    await db.evento('cobranca', { pedido_id: salvo.id }, { pix: !!cob.pix_id, cartao: !!cob.cartao_id })

    // checkout e cobrança gerada vão pra Meta pelo servidor DEPOIS da resposta (nunca atrasa nem quebra o pedido)
    const pm = { id: salvo.id, codigo: p.codigo, preco: p.preco, contato: p.contato, origem: p.origem }
    if (!p.origem.teste) after(async () => {
      await enviaMeta('InitiateCheckout', pm); await enviaMeta('AddPaymentInfo', pm)
      // aviso de checkout igual ao do Clientes de Volta (e-mail, celular e WhatsApp do Guto); a venda paga avisa em pago.ts
      try {
        const { avisaDono } = await import('@/lib/recado/avisa-dono')
        const pv = p.origem.previa
        const negocio = pv?.negocio ? `\nNegócio: ${pv.negocio}${pv.cidade ? ' (' + pv.cidade + ')' : ''}${pv.total != null ? ` · ${pv.total} avaliações` : ''}` : ''
        await avisaDono(`CHECKOUT ${cfg.marca}`, `${reais(p.preco)} · aguardando pagamento${cob.pix_id ? ' (Pix gerado)' : ''}\n${p.contato.nome || ''} · ${p.contato.email || ''}${negocio}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'} · ${p.origem?.utm_content || ''}\nPedido ${p.codigo}`, 'shopping_cart')
      } catch { /* aviso nunca quebra o pedido */ }
      console.log('est/pedido', p.codigo, reais(p.preco))
    })
    return NextResponse.json({ codigo: p.codigo, preco: p.preco, pix: cob.pix ? { imagem: cob.pix.imagem, payload: cob.pix.payload } : null, cartao_url: cob.cartao_url })
  } catch (e: any) {
    console.error('est/pedido', e)
    return NextResponse.json({ erro: 'não deu pra criar o pedido agora, tenta de novo em instantes' }, { status: 500 })
  }
}
