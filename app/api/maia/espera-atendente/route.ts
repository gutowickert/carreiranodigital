// Maia (15/12): a cada minuto, devolve pra Maia as conversas em que o cliente pediu atendente pelo menu ("2") e a equipe não
// respondeu em 5 min; a Maia manda as opções de bolões (menu-inicial.ts, esperaAtendente). Cron da Vercel (Authorization:
// Bearer CRON_SECRET) ou agendador do banco (x-chave = MAIA_ROTINA_CHAVE).
import { timingSafeEqual } from 'node:crypto'
import { esperaAtendente } from '@/lib/maia/menu-inicial'

export const maxDuration = 60
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function GET(req: Request) {
  const cron = process.env.CRON_SECRET || '', rotina = process.env.MAIA_ROTINA_CHAVE || ''
  const segredo = !!cron && igual(req.headers.get('authorization') || '', 'Bearer ' + cron)
  const chave = !!rotina && igual(req.headers.get('x-chave') || '', rotina)
  if (!segredo && !chave) return Response.json({ erro: 'não autorizado' }, { status: 401 })
  return Response.json({ espera_atendente: await esperaAtendente() })
}
