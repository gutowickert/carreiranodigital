// Datas que vendem: o UPSELL do Natal (13/12, Guto). Quem pagou o Natal vê, na página de obrigado e só nela, a liquidação de janeiro
// por R$ 60 (sozinha custa R$ 90). Regras (config.ts, datConfig.upsell):
// - só pra pedido pago da data "de" (Natal), que não seja ele mesmo um upsell;
// - uma vez por pedido: se já existe o pedido do upsell esperando pagamento, devolve o mesmo código; se já pagou, não oferece de novo;
// - "Não, só o Natal" fecha a oferta pra sempre (evento 'upsell' acao 'recusou'): o R$ 60 não volta;
// - a oferta vale até janelaMin minutos depois de a pessoa ver o bloco (evento 'upsell' acao 'viu'). Sem contador na tela: só some.
// - quem já tem a área de janeiro (mesmo e-mail) não vê.
// GET  ?c=CODIGO_DO_NATAL                    → { disponivel, preco, cheio, data: { nome, quando, ... }, pronta_ate, codigo? }
// POST { c, acao: 'viu' | 'recusou' }        → { ok }
// POST { c, acao: 'aceitou', origem }        → { codigo } (pedido DAT- ligado ao Natal: tipo 'upsell', pedido_pai, preço 60). Vai pro obrigado.html?c=codigo
// Os dados (nome, e-mail, WhatsApp) vêm do pedido do Natal; o Pix sai pro mesmo cliente do Asaas (sem pedir o CPF de novo).
import { NextRequest, NextResponse, after } from 'next/server'
import { datDb as db } from '@/lib/datas/db'
import { datConfig as cfg, dataPorId, limpaCodigo, reais } from '@/lib/datas/config'
import { criaCobrancas, clienteDoPedido } from '@/lib/datas/gateway'
import { enviaMeta } from '@/lib/datas/capi'
import { novoCodigo, montaOrigem } from '@/lib/datas/origem'

export const dynamic = 'force-dynamic'
export const maxDuration = 30
const sem = { headers: { 'Cache-Control': 'no-store' } }
const U = cfg.upsell

// a situação do upsell de um pedido do Natal
async function situacao(codigo: string) {
  const pai = await db.um('pedidos', { codigo })
  if (!pai || pai.data_id !== U.de || pai.tipo === 'upsell') return { pai, disponivel: false, motivo: 'não é pedido do Natal' }
  if (pai.status !== 'pago') return { pai, disponivel: false, motivo: 'Natal ainda não pago' }
  const filho = await db.um('pedidos', { pedido_pai: pai.id, tipo: 'upsell' }, { ordem: 'criado_em.desc' })
  if (filho?.status === 'pago') return { pai, filho, disponivel: false, motivo: 'já comprou' }
  if (filho?.status === 'aguardando_pagamento') return { pai, filho, disponivel: true, motivo: 'esperando pagamento' }
  const evs = await db.busca('eventos', { pedido_id: pai.id, tipo: 'upsell' }, { ordem: 'criado_em.asc', limite: 50 })
  if (evs.some((e: any) => e.detalhe?.acao === 'recusou')) return { pai, disponivel: false, motivo: 'recusou' }
  const viu = evs.find((e: any) => e.detalhe?.acao === 'viu')
  if (viu && Date.now() - Date.parse(viu.criado_em) > U.janelaMin * 60e3) return { pai, disponivel: false, motivo: 'passou o tempo da tela' }
  const email = String(pai.contato?.email || '').toLowerCase()
  if (email && await db.um('alunos', { email, data_id: U.para })) return { pai, disponivel: false, motivo: 'já tem janeiro' }
  return { pai, disponivel: true, motivo: viu ? 'viu' : 'novo' }
}

export async function GET(req: NextRequest) {
  const c = limpaCodigo(req.nextUrl.searchParams.get('c'))
  if (!c.startsWith(cfg.prefixo)) return NextResponse.json({ disponivel: false }, sem)
  const s = await situacao(c)
  const d = dataPorId(U.para)
  if (!s.disponivel || !d) return NextResponse.json({ disponivel: false }, sem)
  return NextResponse.json({ disponivel: true, preco: U.preco, cheio: cfg.preco, pronta_ate: U.prontaAte, codigo: s.filho?.codigo || null,
    data: { id: d.id, nome: d.nome, quando: d.quando, porque: d.porque } }, sem)
}

export async function POST(req: NextRequest) {
  try {
    const b: any = await req.json().catch(() => ({}))
    const c = limpaCodigo(b.c), acao = String(b.acao || '')
    if (!c.startsWith(cfg.prefixo) || !['viu', 'recusou', 'aceitou'].includes(acao)) return NextResponse.json({ erro: 'pedido inválido' }, { status: 400, ...sem })
    const s = await situacao(c)
    if (!s.pai) return NextResponse.json({ erro: 'pedido não encontrado' }, { status: 404, ...sem })

    if (acao === 'viu' || acao === 'recusou') {
      // 'viu' só conta uma vez por pedido (é a hora que a tela abriu); 'recusou' fecha a oferta
      if (s.disponivel && !(acao === 'viu' && s.motivo !== 'novo')) await db.evento('upsell', { pedido_id: s.pai.id }, { acao, data: U.para })
      return NextResponse.json({ ok: true }, sem)
    }

    // aceitou
    if (!s.disponivel) return NextResponse.json({ erro: 'esta oferta não está mais valendo. A liquidação de janeiro continua à venda na página do Datas que vendem.' }, { status: 409, ...sem })
    if (s.filho) return NextResponse.json({ codigo: s.filho.codigo }, sem)   // tocou duas vezes: o mesmo pedido
    const d = dataPorId(U.para)!
    const pai = s.pai, ct = pai.contato || {}
    const origem = { ...montaOrigem(req, b.origem), upsell: true, pai: pai.codigo }
    if (pai.origem?.teste) (origem as any).teste = true
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) if (!(origem as any)[k] && pai.origem?.[k]) (origem as any)[k] = pai.origem[k]
    const p: any = { codigo: novoCodigo(), tipo: 'upsell', pedido_pai: pai.id, data_id: d.id, data_nome: d.nome, preco: U.preco, contato: ct, origem, status: 'aguardando_pagamento' }
    const salvo = await db.insere('pedidos', p)
    await db.evento('upsell', { pedido_id: pai.id }, { acao: 'aceitou', data: U.para, filho: p.codigo })
    await db.evento('criado', { pedido_id: salvo.id }, { data: d.id, preco: p.preco, upsell_de: pai.codigo })
    const cliente = await clienteDoPedido(pai).catch(() => null)
    const cob = await criaCobrancas({ codigo: p.codigo, preco: p.preco, descricao: `${cfg.marca}: ${d.nome} (junto com o Natal)`, nome: ct.nome || '', email: ct.email || '', whatsapp: ct.whatsapp || '', cliente })
    await db.atualiza('pedidos', { id: salvo.id }, { gateway: 'asaas', gateway_id: cob.pix_id, cartao_id: cob.cartao_id, checkout_url: cob.cartao_url })
    await db.evento('cobranca', { pedido_id: salvo.id }, { pix: !!cob.pix_id, cartao: !!cob.cartao_id, cliente_do_natal: !!cliente })
    const pm = { id: salvo.id, codigo: p.codigo, data_id: d.id, tipo: 'upsell', preco: p.preco, contato: ct, origem }
    if (!origem.teste) after(async () => {
      await enviaMeta('InitiateCheckout', pm)
      try {
        const { avisaDono } = await import('@/lib/recado/avisa-dono')
        await avisaDono(`CHECKOUT ${cfg.marca} (upsell)`, `${reais(p.preco)} · ${d.nome} junto com o Natal · aguardando pagamento\n${ct.nome || ''} · ${ct.email || ''}\nPedido ${p.codigo} (Natal ${pai.codigo})`, 'shopping_cart')
      } catch { /* aviso nunca quebra o pedido */ }
    })
    return NextResponse.json({ codigo: p.codigo }, sem)
  } catch (e: any) {
    console.error('dat/upsell', e)
    return NextResponse.json({ erro: 'não deu pra criar o pedido agora, tenta de novo em instantes' }, { status: 500, ...sem })
  }
}
