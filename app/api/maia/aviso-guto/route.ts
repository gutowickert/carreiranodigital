// Aviso pro Guto pelo número central da Maia (15/12, "todas minhas notificações pela Maia"), pros scripts do computador
// (scripts/_aviso-guto.mts e o cartão de métrica ferramentas/matt-aviso/cartao.mjs), que antes usavam o número da escola.
// POST { titulo?, texto, imagem_base64? } com Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>.
// Texto: janela de 24 h aberta = inteiro; fechada = modelo maia_novidades (lib/aviso-guto). Imagem: só com a janela aberta
// (fora dela o WhatsApp só aceita modelo): aí volta { ok: false, fora_janela: true } e quem chamou decide (o cartão cai no número da escola).
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'

export const maxDuration = 60
export async function POST(req: NextRequest) {
  const veio = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const certa = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '')
  const a = Buffer.from(veio), b = Buffer.from(certa)
  if (!certa || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ ok: false, erro: 'não autorizado' }, { status: 401 })
  const corpo: any = await req.json().catch(() => ({}))
  const titulo = String(corpo.titulo || 'Aviso').slice(0, 120), texto = String(corpo.texto || '').slice(0, 3500)
  if (!corpo.imagem_base64) {
    if (!texto) return NextResponse.json({ ok: false, erro: 'sem texto' }, { status: 400 })
    const { avisaGuto } = await import('@/lib/aviso-guto')
    return NextResponse.json(await avisaGuto(titulo, texto, { sem_prefixo: true, curto: `${titulo}: ${texto}` }))
  }
  const { whatsGuto, avisosGutoLigados, guardaAvisoGuto } = await import('@/lib/maia/ligacao-rick')
  if (!(await avisosGutoLigados())) return NextResponse.json(await guardaAvisoGuto(titulo, texto || '(cartão de imagem)'))
  const { conversaDe, janelaAberta, sobeMidia, enviaImagemId } = await import('@/lib/oito/wa')
  const w = await whatsGuto()
  if (!w) return NextResponse.json({ ok: false, erro: 'sem WhatsApp do Guto no perfil' })
  const cv: any = await conversaDe(w, { nome: 'Guto (escola)' }).catch(() => null)
  let aberta = !!(cv && janelaAberta(cv))
  if (!aberta) {
    const { maiaDb } = await import('@/lib/maia/db')
    const agora = new Date().toISOString()
    aberta = (await maiaDb.lista('conversas', { canal: 'dono', telefone: w }).catch(() => [] as any[])).some((c: any) => !!c.janela_ate && c.janela_ate > agora)
  }
  if (!aberta) return NextResponse.json({ ok: false, fora_janela: true, erro: 'janela de 24 h fechada no número da Maia' })
  const b64 = String(corpo.imagem_base64).replace(/^data:[^,]+,/, '')
  const up = await sobeMidia(Buffer.from(b64, 'base64'), 'image/png', 'cartao.png')
  if (!up.ok || !up.id) return NextResponse.json({ ok: false, erro: up.erro || 'não subiu a imagem' })
  const r: any = await enviaImagemId(w, up.id, texto || titulo)
  return NextResponse.json({ ok: !!r?.ok, erro: r?.erro, janela: true })
}
