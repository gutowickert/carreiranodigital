// Clientes de Volta: a página de vendas manda os dados; salva o pedido, cria o Pix (com CPF) e o link do cartão (até 12x) e devolve tudo.
// Também compra só o bump depois, de dentro da área do aluno: { so_bump: true, t, cpf? }.
// Resposta: { codigo, pix?: { imagem, payload }, cartao_url }. A página vai pra /clientesdevolta/obrigado.html?c=CODIGO.
import { NextRequest, NextResponse, after } from 'next/server'
import { randomBytes } from 'crypto'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { cdvConfig as cfg, precoPedido, reais } from '@/lib/clientesdevolta/config'
import { criaCobrancas, cpfValido } from '@/lib/clientesdevolta/gateway'
import { enviaMeta, rastroMeta } from '@/lib/clientesdevolta/capi'
import { alunoDoToken, limpa } from '@/lib/clientesdevolta/aluno'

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
  // 13/12: de onde saiu o pedido (página de vendas ou quiz) e, se veio do quiz, as respostas e a estimativa mostrada
  if (o.caminho === 'quiz' || o.caminho === 'site') out.caminho = o.caminho
  if (o.quiz && typeof o.quiz === 'object') {
    const q: any = {}
    for (const k of ['ramo', 'clientes', 'ticket', 'retorno', 'contatos', 'tentou']) { const v = limpa(o.quiz[k], 30).replace(/[^A-Za-z0-9_-]/g, ''); if (v) q[k] = v }
    const est = Number(o.quiz.estimativa)
    if (Number.isFinite(est) && est >= 0) q.estimativa = Math.min(Math.round(est), 100_000_000)
    if (Object.keys(q).length) out.quiz = q
  }
  out.meta = rastroMeta(req, o)
  return out
}

export async function POST(req: NextRequest) {
  try {
    const b: any = await req.json().catch(() => ({}))
    const cpf = cpfValido(b.cpf) ? String(b.cpf).replace(/\D/g, '') : undefined   // o CPF só vai pro Asaas; não fica guardado no pedido
    let p: any

    if (b.so_bump) {
      const aluno = await alunoDoToken(b.t)
      if (!aluno) return NextResponse.json({ erro: 'acesso não encontrado' }, { status: 404 })
      if (aluno.bump) return NextResponse.json({ erro: 'essa missão já está liberada pra você' }, { status: 409 })
      p = { codigo: codigo(), tipo: 'bump', bump: true, preco: cfg.bump.preco, contato: { nome: aluno.nome, email: aluno.email, whatsapp: aluno.whatsapp }, aluno_id: aluno.id, origem: montaOrigem(req, b.origem) }
    } else {
      const nome = limpa(b.nome, 80), email = limpa(b.email, 120).toLowerCase()
      if (!nome || !emailOk(email)) return NextResponse.json({ erro: 'faltou o nome ou um e-mail válido' }, { status: 400 })
      let wa = String(b.whatsapp || '').replace(/\D/g, '')
      if (wa.length < 10 || wa.length > 13) return NextResponse.json({ erro: 'confira o número do WhatsApp (com DDD)' }, { status: 400 })
      if (!wa.startsWith('55') || wa.length <= 11) wa = '55' + wa
      const bump = !!b.bump
      p = { codigo: codigo(), tipo: 'produto', bump, preco: precoPedido(bump), contato: { nome, email, whatsapp: wa }, origem: montaOrigem(req, b.origem) }
    }

    p.status = 'aguardando_pagamento'
    const salvo = await db.insere('pedidos', p)
    await db.evento('criado', { pedido_id: salvo.id }, { tipo: p.tipo, bump: p.bump, preco: p.preco, tem_cpf: !!cpf })

    const descricao = p.tipo === 'bump' ? `${cfg.marca}: ${cfg.bump.nome}` : `${cfg.marca}${p.bump ? ' + ' + cfg.bump.nome : ''}`
    const cob = await criaCobrancas({ codigo: p.codigo, preco: p.preco, descricao, nome: p.contato.nome, email: p.contato.email, whatsapp: p.contato.whatsapp, cpf })
    await db.atualiza('pedidos', { id: salvo.id }, { gateway: 'asaas', gateway_id: cob.pix_id, cartao_id: cob.cartao_id, checkout_url: cob.cartao_url })
    await db.evento('cobranca', { pedido_id: salvo.id }, { pix: !!cob.pix_id, cartao: !!cob.cartao_id })

    // checkout e cobrança gerada vão pra Meta pelo servidor DEPOIS da resposta (nunca atrasa nem quebra o pedido)
    const pm = { id: salvo.id, codigo: p.codigo, tipo: p.tipo, bump: p.bump, preco: p.preco, contato: p.contato, origem: p.origem }
    if (!p.origem.teste) after(async () => {
      await enviaMeta('InitiateCheckout', pm); await enviaMeta('AddPaymentInfo', pm)
      // 13/12 (Guto): aviso de checkout igual ao do Recado (e-mail, celular e WhatsApp); a venda paga já avisa em pago.ts
      try {
        const { avisaDono } = await import('@/lib/recado/avisa-dono')
        const oque = p.tipo === 'bump' ? 'só o extra' : (p.bump ? 'produto + extra' : 'produto')
        await avisaDono('CHECKOUT Clientes de Volta', `${reais(p.preco)} · ${oque} · aguardando pagamento${cob.pix_id ? ' (Pix gerado)' : ''}\n${p.contato.nome || ''} · ${p.contato.email || ''}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'} · ${p.origem?.utm_content || ''}\nPedido ${p.codigo}`, 'shopping_cart')
      } catch { /* aviso nunca quebra o pedido */ }
      console.log('cdv/pedido', p.codigo, reais(p.preco))
    })
    return NextResponse.json({ codigo: p.codigo, preco: p.preco, pix: cob.pix ? { imagem: cob.pix.imagem, payload: cob.pix.payload } : null, cartao_url: cob.cartao_url })
  } catch (e: any) {
    console.error('cdv/pedido', e)
    return NextResponse.json({ erro: 'não deu pra criar o pedido agora, tente de novo em instantes' }, { status: 500 })
  }
}
