// Raio-X do Negócio: a página de vendas manda o negócio (entrada) e os dados de quem compra; salva o pedido, cria o Pix (com CPF) e o link do cartão.
// Resposta: { codigo, preco, pix?, cartao_url }. A página vai pra /raiox/obrigado.html?c=CODIGO. Copiado do /api/clientesdevolta/pedido.
import { NextRequest, NextResponse, after } from 'next/server'
import { randomBytes } from 'crypto'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { rxConfig as cfg, reais, limpa } from '@/lib/raiox-loja/config'
import { criaCobrancas, cpfValido } from '@/lib/raiox-loja/gateway'
import { enviaMeta, rastroMeta } from '@/lib/raiox-loja/capi'
import { limpaEntrada } from '@/lib/raiox-loja/http'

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
  out.meta = rastroMeta(req, o)   // fbp, fbc, ic_id, ip, navegador, url
  return out
}

// o que a pessoa viu na prévia, só pro histórico (sem confiar: é o navegador que manda)
function resumoPrevia(p: any) {
  if (!p || typeof p !== 'object') return null
  const a = p.achado && typeof p.achado === 'object' ? { nome: limpa(p.achado.nome, 120), nota: Number(p.achado.nota) || null, avaliacoes: Math.max(0, Math.round(Number(p.achado.avaliacoes) || 0)) } : null
  const c = Array.isArray(p.concorrentes) ? p.concorrentes.slice(0, 3).map((x: any) => ({ nome: limpa(x?.nome, 120), nota: Number(x?.nota) || null, avaliacoes: Math.max(0, Math.round(Number(x?.avaliacoes) || 0)) })) : []
  return { achado: a, concorrentes: c }
}

export async function POST(req: NextRequest) {
  try {
    const b: any = await req.json().catch(() => ({}))
    const entrada = limpaEntrada(b.entrada)
    if (!entrada) return NextResponse.json({ erro: 'faltou o nome do negócio, a cidade ou o ramo' }, { status: 400 })
    const cpf = cpfValido(b.cpf) ? String(b.cpf).replace(/\D/g, '') : undefined   // o CPF só vai pro Asaas; não fica guardado no pedido
    const nome = limpa(b.nome, 80), email = limpa(b.email, 120).toLowerCase()
    if (!nome || !emailOk(email)) return NextResponse.json({ erro: 'faltou o nome ou um e-mail válido' }, { status: 400 })
    let wa = String(b.whatsapp || '').replace(/\D/g, '')
    if (wa.length < 10 || wa.length > 13) return NextResponse.json({ erro: 'confira o número do WhatsApp (com DDD)' }, { status: 400 })
    if (!wa.startsWith('55') || wa.length <= 11) wa = '55' + wa

    const p: any = { codigo: codigo(), status: 'aguardando_pagamento', preco: cfg.preco, entrada, previa: resumoPrevia(b.previa), contato: { nome, email, whatsapp: wa }, origem: montaOrigem(req, b.origem), tentativas: 0, refeito: false, mensagens_usadas: 0 }
    const salvo = await db.insere('pedidos', p)
    await db.evento('criado', salvo.id, { preco: p.preco, tem_cpf: !!cpf, negocio: entrada.negocio, cidade: entrada.cidade, ramo: entrada.ramo })

    const cob = await criaCobrancas({ codigo: p.codigo, preco: p.preco, descricao: `${cfg.marca}: ${entrada.negocio}`.slice(0, 100), nome, email, whatsapp: wa, cpf })
    await db.atualiza('pedidos', { id: salvo.id }, { gateway: 'asaas', gateway_id: cob.pix_id, cartao_id: cob.cartao_id, checkout_url: cob.cartao_url })
    await db.evento('cobranca', salvo.id, { pix: !!cob.pix_id, cartao: !!cob.cartao_id })

    // checkout e cobrança gerada vão pra Meta pelo servidor DEPOIS da resposta (nunca atrasa nem quebra o pedido)
    const pm = { id: salvo.id, codigo: p.codigo, preco: p.preco, contato: p.contato, origem: p.origem }
    if (!p.origem.teste) after(async () => {
      await enviaMeta('InitiateCheckout', pm); await enviaMeta('AddPaymentInfo', pm)
      if (!p.origem.dono) try {
        const { avisaDono } = await import('@/lib/recado/avisa-dono')
        await avisaDono('CHECKOUT Raio-X do Negócio', `${reais(p.preco)} · aguardando pagamento${cob.pix_id ? ' (Pix gerado)' : ''}\n${entrada.negocio} · ${entrada.ramo} · ${entrada.cidade}\n${nome} · ${email}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'} · ${p.origem?.utm_content || ''}\nPedido ${p.codigo}`, 'shopping_cart')
      } catch { /* aviso nunca quebra o pedido */ }
      console.log('rx/pedido', p.codigo, reais(p.preco))
    })
    return NextResponse.json({ codigo: p.codigo, preco: p.preco, pix: cob.pix ? { imagem: cob.pix.imagem, payload: cob.pix.payload } : null, cartao_url: cob.cartao_url })
  } catch (e: any) {
    console.error('rx/pedido', e)
    return NextResponse.json({ erro: 'não deu pra criar o pedido agora, tenta de novo em instantes' }, { status: 500 })
  }
}
