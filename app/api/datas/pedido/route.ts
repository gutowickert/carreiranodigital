// Datas que vendem: a página de vendas manda os dados; salva o pedido da data, cria o Pix (com CPF) e o link do cartão (até 12x) e devolve tudo.
// POST { nome, email, whatsapp, cpf?, data, origem } → { codigo, preco, pix?, cartao_url }. A página vai pra /datas/obrigado.html?c=CODIGO.
// O preço é o do servidor (R$ 90 por data). Só aceita uma data que esteja à venda agora (config.ts).
// O upsell do Natal (R$ 60) NÃO passa aqui: é só pelo /api/datas/upsell, na página de obrigado.
import { NextRequest, NextResponse, after } from 'next/server'
import { datDb as db } from '@/lib/datas/db'
import { datConfig as cfg, dataAVenda, reais } from '@/lib/datas/config'
import { limpa } from '@/lib/datas/aluno'
import { criaCobrancas, cpfValido } from '@/lib/datas/gateway'
import { enviaMeta } from '@/lib/datas/capi'
import { novoCodigo, montaOrigem } from '@/lib/datas/origem'

export const maxDuration = 30
const emailOk = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)

export async function POST(req: NextRequest) {
  try {
    const b: any = await req.json().catch(() => ({}))
    const data = dataAVenda(b.data)
    if (!data) return NextResponse.json({ erro: 'a venda desta data já fechou. Recarrega a página pra ver a próxima.' }, { status: 409 })
    if (b.data && b.data !== data.id) return NextResponse.json({ erro: 'a venda desta data já fechou. Recarrega a página pra ver a próxima.' }, { status: 409 })
    const cpf = cpfValido(b.cpf) ? String(b.cpf).replace(/\D/g, '') : undefined   // o CPF só vai pro Asaas; não fica guardado no pedido
    const nome = limpa(b.nome, 80), email = limpa(b.email, 120).toLowerCase()
    if (!nome || !emailOk(email)) return NextResponse.json({ erro: 'faltou o nome ou um e-mail válido' }, { status: 400 })
    let wa = String(b.whatsapp || '').replace(/\D/g, '')
    if (wa.length < 10 || wa.length > 13) return NextResponse.json({ erro: 'confere o número do WhatsApp (com DDD)' }, { status: 400 })
    if (!wa.startsWith('55') || wa.length <= 11) wa = '55' + wa
    const p: any = { codigo: novoCodigo(), tipo: 'produto', data_id: data.id, data_nome: data.nome, preco: cfg.preco, contato: { nome, email, whatsapp: wa }, origem: montaOrigem(req, b.origem), status: 'aguardando_pagamento' }

    const salvo = await db.insere('pedidos', p)
    await db.evento('criado', { pedido_id: salvo.id }, { data: data.id, preco: p.preco, tem_cpf: !!cpf })
    const cob = await criaCobrancas({ codigo: p.codigo, preco: p.preco, descricao: `${cfg.marca}: ${data.nome}`, nome, email, whatsapp: wa, cpf })
    await db.atualiza('pedidos', { id: salvo.id }, { gateway: 'asaas', gateway_id: cob.pix_id, cartao_id: cob.cartao_id, checkout_url: cob.cartao_url })
    await db.evento('cobranca', { pedido_id: salvo.id }, { pix: !!cob.pix_id, cartao: !!cob.cartao_id })

    // checkout e cobrança gerada vão pra Meta pelo servidor DEPOIS da resposta (nunca atrasa nem quebra o pedido)
    const pm = { id: salvo.id, codigo: p.codigo, data_id: data.id, tipo: p.tipo, preco: p.preco, contato: p.contato, origem: p.origem }
    if (!p.origem.teste) after(async () => {
      await enviaMeta('InitiateCheckout', pm); await enviaMeta('AddPaymentInfo', pm)
      // aviso de checkout pro Guto (e-mail, celular e WhatsApp), igual ao Clientes de Volta; a venda paga avisa em pago.ts
      try {
        const { avisaDono } = await import('@/lib/recado/avisa-dono')
        await avisaDono(`CHECKOUT ${cfg.marca}`, `${reais(p.preco)} · ${data.nome} · aguardando pagamento${cob.pix_id ? ' (Pix gerado)' : ''}\n${nome} · ${email}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'} · ${p.origem?.utm_content || ''}\nPedido ${p.codigo}`, 'shopping_cart')
      } catch { /* aviso nunca quebra o pedido */ }
    })
    return NextResponse.json({ codigo: p.codigo, preco: p.preco, pix: cob.pix ? { imagem: cob.pix.imagem, payload: cob.pix.payload } : null, cartao_url: cob.cartao_url })
  } catch (e: any) {
    console.error('dat/pedido', e)
    return NextResponse.json({ erro: 'não deu pra criar o pedido agora, tenta de novo em instantes' }, { status: 500 })
  }
}
