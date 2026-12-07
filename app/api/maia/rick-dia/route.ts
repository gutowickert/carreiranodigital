// Maia: o aviso das 9h do Rick (06/12): quem ele deve chamar hoje e por quê (lib/maia/rick-dia.ts).
// Cron da Vercel às 12:00 UTC (9h de Brasília), todo dia. Authorization: Bearer CRON_SECRET (ou x-chave = MAIA_ROTINA_CHAVE).
// ?previa=1 devolve o texto sem enviar (mesma chave); ?dia=AAAA-MM-DD na prévia monta como se fosse às 9h desse dia.
import { timingSafeEqual } from 'node:crypto'
import { avisoDiaRick } from '@/lib/maia/rick-dia'

export const maxDuration = 120
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function GET(req: Request) {
  const cron = process.env.CRON_SECRET || '', rotina = process.env.MAIA_ROTINA_CHAVE || ''
  const segredo = !!cron && igual(req.headers.get('authorization') || '', 'Bearer ' + cron)
  const chave = !!rotina && igual(req.headers.get('x-chave') || '', rotina)
  if (!segredo && !chave) return Response.json({ erro: 'não autorizado' }, { status: 401 })
  const u = new URL(req.url)
  const previa = u.searchParams.get('previa') === '1'
  const dia = u.searchParams.get('dia') || ''
  const agora = previa && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? new Date(`${dia}T09:00:00-03:00`) : new Date()
  try {
    return Response.json(await avisoDiaRick(agora, previa))
  } catch (e: any) {
    return Response.json({ erro: String(e?.message || e).slice(0, 300) }, { status: 500 })
  }
}
