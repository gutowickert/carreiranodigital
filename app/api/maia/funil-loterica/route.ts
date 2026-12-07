// Maia: o relatório do funil das lotéricas a cada 6 h pro Guto (07/12, lib/maia/funil-loterica.ts).
// Cron da Vercel às 03, 09, 15 e 21 UTC (0h, 6h, 12h e 18h de Brasília). Authorization: Bearer CRON_SECRET (ou x-chave = MAIA_ROTINA_CHAVE).
// ?previa=1 devolve o texto sem enviar (mesma chave); ?quando=AAAA-MM-DDTHH:MM na prévia monta como se fosse nessa hora de Brasília.
import { timingSafeEqual } from 'node:crypto'
import { avisoFunilLoterica } from '@/lib/maia/funil-loterica'

export const maxDuration = 120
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
    return Response.json(await avisoFunilLoterica(agora, previa))
  } catch (e: any) {
    return Response.json({ erro: String(e?.message || e).slice(0, 300) }, { status: 500 })
  }
}
