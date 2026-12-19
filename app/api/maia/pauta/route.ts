// Maia: a PAUTA DE GRAVAÇÃO numa rota só dela (07/12). Antes rodava no fim da rotina geral (lib/maia/rotina.ts), e na quarta
// 02/12 a pauta do Zart não saiu (sem erro registrado: a rotina provavelmente acabou o tempo antes de chegar nela).
// Cron de hora em hora das 8h às 19h de Brasília. Faz o mesmo que a rotina (rotinaPauta): não repete o que já foi feito.
// Authorization: Bearer CRON_SECRET (ou x-chave = MAIA_ROTINA_CHAVE).
import { timingSafeEqual } from 'node:crypto'
import { rotinaPauta } from '@/lib/maia/pauta-semana'

export const maxDuration = 300
export const dynamic = 'force-dynamic'
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function GET(req: Request) {
  const cron = process.env.CRON_SECRET || '', rotina = process.env.MAIA_ROTINA_CHAVE || ''
  const segredo = !!cron && igual(req.headers.get('authorization') || '', 'Bearer ' + cron)
  const chave = !!rotina && igual(req.headers.get('x-chave') || '', rotina)
  if (!segredo && !chave) return Response.json({ erro: 'não autorizado' }, { status: 401 })
  // 18/12: antes da pauta, continua os lotes de stories de hoje que pararam no meio (corte de tempo do servidor)
  const { continuaLotesParados } = await import('@/lib/maia/stories')
  const stories = await continuaLotesParados().catch((e: any) => [{ erro: String(e?.message || e).slice(0, 200) }])
  let feitos: any = null, erro: string | null = null
  try { feitos = await rotinaPauta(new Date()) } catch (e: any) { erro = String(e?.message || e).slice(0, 300) }
  // 19/12 (lib/maia/resumo-guto.ts): o resumo das 8h pro Guto (uma vez por dia, na 1ª rodada depois das 8h, já com a pauta nova)
  const { mandaResumo } = await import('@/lib/maia/resumo-guto')
  const resumo = await mandaResumo().catch((e: any) => ({ erro: String(e?.message || e).slice(0, 200) }))
  return Response.json({ stories, feitos, resumo, ...(erro ? { erro } : {}) }, { status: erro ? 500 : 200 })
}
