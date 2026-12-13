// Clientes de Volta: etapas do quiz (/clientesdevolta/quiz) pro funil do painel (13/12).
// POST { etapa, visitante, utm_content, utm_term, utm_campaign, teste } → evento tipo 'quiz' em cdv_eventos,
// com detalhe { etapa, visitante, utm_content, utm_term, utm_campaign, teste }. CONTRATO FIXO: o painel lê exatamente esses nomes.
// A página manda cada etapa 1 vez por visitante por sessão (sendBeacon ou fetch keepalive). Robôs são ignorados.
import { NextRequest, NextResponse } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'

const ETAPAS = new Set(['abriu', 'comecou', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'resultado', 'oferta', 'checkout'])
const ROBO = /bot|crawl|spider|facebookexternalhit|facebot|meta-externalagent|headlesschrome|lighthouse/i
const vazio = () => new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
const erro = (msg: string, status = 400) => NextResponse.json({ erro: msg }, { status, headers: { 'Cache-Control': 'no-store' } })
// a Meta manda {{campaign.name}}/{{ad.name}} codificado duas vezes: decodifica igual ao /pedido, pra bater com o nome na Meta
const dec = (v: unknown) => { let x = String(v); for (let i = 0; i < 2 && /%[0-9A-F]{2}|\+/i.test(x); i++) { try { x = decodeURIComponent(x.replace(/\+/g, ' ')) } catch { break } } return x }
const curto = (v: unknown) => (v == null || v === '' ? null : dec(v).replace(/[<>]/g, '').trim().slice(0, 200) || null)

export async function POST(req: NextRequest) {
  try {
    const ua = req.headers.get('user-agent') || ''
    if (!ua || ROBO.test(ua)) return vazio()
    const txt = await req.text().catch(() => '')
    if (txt.length > 4000) return erro('grande demais', 413)
    let b: any
    try { b = JSON.parse(txt) } catch { return erro('formato inválido') }
    if (!b || typeof b !== 'object') return erro('formato inválido')
    const etapa = String(b.etapa ?? '')
    if (!ETAPAS.has(etapa)) return erro('etapa desconhecida')
    const visitante = String(b.visitante ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)
    if (!visitante) return erro('faltou o visitante')
    const teste = b.teste === true || b.teste === 1 || b.teste === '1'
    await db.evento('quiz', {}, { etapa, visitante, utm_content: curto(b.utm_content), utm_term: curto(b.utm_term), utm_campaign: curto(b.utm_campaign), teste })
    return vazio()
  } catch (e) {
    console.error('cdv/quiz', String(e).slice(0, 200))
    return vazio()
  }
}
