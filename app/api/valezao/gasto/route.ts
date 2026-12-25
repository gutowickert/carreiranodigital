// Gasto diário do jogo Valezão na Vercel, pro Guto, pelo número da Maia (25/12: ele pediu e liberou SÓ este aviso; os outros seguem desligados).
// Quem mede é o computador dele (Clientes\Jogo de Lajeado\_trabalho\gasto\gasto.mjs, 9h). Aqui só entram números: o texto é montado aqui.
// POST { dia, mes, limite, ensaio? } em dólar, com Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>.
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'

export const maxDuration = 60
export async function POST(req: NextRequest) {
  const a = Buffer.from(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')), certa = String(process.env.SUPABASE_SERVICE_ROLE_KEY || ''), b = Buffer.from(certa)
  if (!certa || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ ok: false, erro: 'não autorizado' }, { status: 401 })
  const c: any = await req.json().catch(() => ({}))
  const n = (v: any) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e5 ? v : null
  const dia = n(c.dia), mes = n(c.mes), limite = n(c.limite)
  if (dia === null || mes === null || !limite) return NextResponse.json({ ok: false, erro: 'números inválidos' }, { status: 400 })
  const us = (v: number) => 'US$ ' + v.toFixed(2).replace('.', ',')
  const alerta = mes >= limite * 0.75 ? 'ATENÇÃO, perto do limite: ' : ''
  const texto = `${alerta}gasto do jogo nas últimas 24 horas ${us(dia)}, no mês ${us(mes)} de ${us(limite)}, faltam ${us(Math.max(0, limite - mes))}`
  if (c.ensaio) return NextResponse.json({ ok: true, ensaio: true, texto })

  const { whatsGuto } = await import('@/lib/maia/ligacao-rick')
  const { maiaDb } = await import('@/lib/maia/db')
  const { enviaTexto, enviaModelo } = await import('@/lib/oito/wa')
  const w = await whatsGuto()
  if (!w) return NextResponse.json({ ok: false, erro: 'sem WhatsApp do Guto' })
  const agora = new Date().toISOString()
  const aberta = (await maiaDb.lista('conversas', { canal: 'dono', telefone: w }).catch(() => [] as any[])).some((x: any) => !!x.janela_ate && x.janela_ate > agora)
  // fora da janela de 24 h só sai modelo aprovado: 'A Maia tem novidades do {{2}} pra ti: {{3}}' (o v2 não existe na conta do número)
  const r: any = aberta ? await enviaTexto(w, `Valezão: ${texto}.`) : await enviaModelo(w, 'maia_novidades', 'pt_BR', ['Guto', 'Valezão', texto])
  return NextResponse.json({ ok: !!r?.ok, erro: r?.erro, por: aberta ? 'texto' : 'modelo' })
}
