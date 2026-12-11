// Maia: o anúncio do PRÊMIO DA VEZ (07/12, lib/maia/premio-da-vez.ts). Cron da Vercel às 11, 13, 14 e 17 UTC (8h, 10h, 11h e 14h de
// Brasília) e, desde 11/12, às 21 UTC (18h): essa última só fecha os prazos do modo vídeo (lib/maia/premio-video.ts).
// Só faz algo nos negócios com meta.premio_da_vez.ligado = true (desligado por padrão). Authorization: Bearer CRON_SECRET (ou x-chave = MAIA_ROTINA_CHAVE).
//   ?previa=1&negocio=<id>          devolve a escolha (top 3, nota, porquê, janela), os textos e os avisos, sem gerar nada e sem enviar
//   ?previa=1&negocio=<id>&img=A-feed (ou A-stories, B-feed, B-stories)   devolve a PNG da prévia do 1º colocado (precisa de meta.premio_da_vez.fotos)
//   ?quando=AAAA-MM-DDTHH:MM        na prévia, calcula como se fosse essa hora de Brasília
//   ?previa=1&negocio=<id>&video=1  (11/12) a prévia do modo vídeo: a escolha com o corte, o prazo do vídeo e as 3 mensagens
//                                   (pro Guto, pra loja e o roteiro). Negócio com meta.premio_da_vez.modo = 'video' já cai aqui
import { timingSafeEqual } from 'node:crypto'
import { maiaDb as db } from '@/lib/maia/db'
import { escolhePremio, textosDoAnuncio, geraImagens, fotosDoNegocio, rotinaPremioDaVez, modoVideo } from '@/lib/maia/premio-da-vez'

export const maxDuration = 180
export const dynamic = 'force-dynamic'
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function GET(req: Request) {
  const cron = process.env.CRON_SECRET || '', rotina = process.env.MAIA_ROTINA_CHAVE || ''
  const segredo = !!cron && igual(req.headers.get('authorization') || '', 'Bearer ' + cron)
  const chave = !!rotina && igual(req.headers.get('x-chave') || '', rotina)
  if (!segredo && !chave) return Response.json({ erro: 'não autorizado' }, { status: 401 })
  const u = new URL(req.url)
  const previa = u.searchParams.get('previa') === '1'
  const quando = u.searchParams.get('quando') || ''
  const agora = previa && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quando) ? new Date(`${quando}:00-03:00`) : new Date()
  try {
    if (!previa) return Response.json({ feitos: await rotinaPremioDaVez(agora) })
    const id = u.searchParams.get('negocio') || ''
    const neg = id ? await db.um('negocios', { id }) : null
    if (!neg) return Response.json({ erro: 'na prévia, passa ?negocio=<id>' }, { status: 400 })
    if (modoVideo(neg) || u.searchParams.get('video') === '1') {
      const { rotinaVideo } = await import('@/lib/maia/premio-video')
      return Response.json(await rotinaVideo(neg, agora, { previa: true }))
    }
    const esc = await escolhePremio(neg, agora)
    const p = esc.top[0]
    const img = u.searchParams.get('img') || ''
    if (img && p) {
      const [layout, formato] = img.split('-')
      const im = (await geraImagens(neg, p, await fotosDoNegocio(neg))).find(x => x.layout === layout && x.formato === formato)
      if (!im) return Response.json({ erro: 'sem essa imagem (confere meta.premio_da_vez.fotos)' }, { status: 404 })
      return new Response(new Uint8Array(im.png), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } })
    }
    return Response.json({ ...esc, textos: p ? textosDoAnuncio(neg, p) : null })
  } catch (e: any) {
    return Response.json({ erro: String(e?.message || e).slice(0, 300) }, { status: 500 })
  }
}
