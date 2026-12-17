// 17/12 (Guto: "pode fazer as alterações que tu me sugeriu"): o pagamento dos produtos digitais em 2 passos.
// No 1º passo a pessoa deixa só nome e WhatsApp; aqui ela vira contato no CRM da escola (etapa aguardando_atendimento),
// com o produto, o anúncio de origem e a mensagem pronta pra equipe chamar se ela não pagar. Motivo: na avaliação de 17/12,
// 29 pessoas abriram o pagamento dos 4 produtos e só 1 deixou os dados, então não dava nem pra chamar de volta.
// Público (sem login): valida o mínimo, não repete contato do mesmo WhatsApp e produto em 24 h, e nunca quebra o checkout.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { ORG_CND } from '@/lib/org'

export const dynamic = 'force-dynamic'

const PRODUTOS: Record<string, { nome: string; preco: number; link: string }> = {
  datas: { nome: 'Datas que vendem (campanha de Natal)', preco: 90, link: 'carreiranodigital.com/datas' },
  clientesdevolta: { nome: 'Clientes de Volta', preco: 135, link: 'carreiranodigital.com/clientesdevolta/quiz' },
}
const so = (v: any) => String(v || '').replace(/\D/g, '')
const txt = (v: any, n = 120) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n)

export async function POST(req: NextRequest) {
  try {
    const b = await req.json().catch(() => ({}))
    const p = PRODUTOS[String(b.produto || '')]
    const nome = txt(b.nome, 80)
    let wa = so(b.whatsapp)
    if (!p || nome.length < 3 || wa.length < 10 || wa.length > 13) return NextResponse.json({ ok: false }, { status: 400 })
    if (!wa.startsWith('55') || wa.length <= 11) wa = '55' + wa
    const o = (b.origem && typeof b.origem === 'object') ? b.origem : {}
    if (o.teste) return NextResponse.json({ ok: true, teste: true })
    const codigo = 'produto-' + String(b.produto)
    const desde = new Date(Date.now() - 24 * 3600e3).toISOString()
    const { data: ja } = await sb.from('leads').select('id').eq('org_id', ORG_CND).eq('codigo_turma', codigo)
      .ilike('whatsapp', `%${wa.slice(-8)}%`).gte('criado_em', desde).limit(1).maybeSingle()
    if (ja) return NextResponse.json({ ok: true, ja: true })

    const primeiro = nome.split(' ')[0]
    const msg = `Oi, ${primeiro}! Aqui é da Carreira no Digital. Vi que tu começou a compra do ${p.nome} e não terminou. Ficou alguma dúvida? Se quiser, te mando o link do Pix por aqui.`
    const { error } = await sb.from('leads').insert({
      org_id: ORG_CND, nome, whatsapp: wa, codigo_turma: codigo,
      etapa: 'aguardando_atendimento', origem: 'formulario', atendido_por: 'humano',
      utm_source: txt(o.utm_source, 100) || null, utm_medium: txt(o.utm_medium, 100) || null,
      utm_campaign: txt(o.utm_campaign, 200) || null, utm_content: txt(o.utm_content, 200) || null,
      fbclid: txt(o.fbclid, 300) || null, fbp: txt(o.fbp, 200) || null,
      negocio: `${p.nome} · abriu o pagamento (R$ ${p.preco})`,
      observacoes: `Começou a compra do ${p.nome} (R$ ${p.preco}) e deixou nome e WhatsApp. Se não aparecer pedido pago no painel do produto, chamar.\n\nMensagem pronta:\n${msg}\n\nPágina: ${p.link}`,
      qualificacao: { produto_digital: b.produto, abriu_pagamento: new Date().toISOString() },
    })
    if (error) {
      await sb.from('webhook_logs').insert({ org_id: ORG_CND, origem: 'produto-interesse', evento: 'lead', status: 'erro', payload: { erro: error.message, produto: b.produto } })
      return NextResponse.json({ ok: false }, { status: 200 })
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('produto/interesse', String(e).slice(0, 300))
    return NextResponse.json({ ok: false }, { status: 200 })
  }
}
