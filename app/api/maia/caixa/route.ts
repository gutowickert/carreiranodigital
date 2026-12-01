// Maia: os dados da Caixa buscados de São Paulo (01/12). Do servidor da Vercel nos EUA a API da Caixa (servicebus2.caixa.gov.br)
// não respondia e os stories das 8h (resultados e próximos sorteios) nunca saíram. Esta rota roda em gru1 (São Paulo) e só busca
// os concursos; o resto da Maia (rotina, webhook) continua na região de sempre, perto do banco, e pede pra cá quando a Caixa falha
// direto (lib/maia/stories.ts, concursosCaixa). Fechada: x-chave = MAIA_ROTINA_CHAVE ou Authorization: Bearer CRON_SECRET.
import { timingSafeEqual } from 'node:crypto'
import * as S from '@/lib/maia/stories'
const { concursosCaixa } = S

export const preferredRegion = 'gru1'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function GET(req: Request) {
  const regiao = process.env.VERCEL_REGION || ''
  const cron = process.env.CRON_SECRET || '', rotina = process.env.MAIA_ROTINA_CHAVE || ''
  const segredo = !!cron && igual(req.headers.get('authorization') || '', 'Bearer ' + cron)
  const chave = !!rotina && igual(req.headers.get('x-chave') || '', rotina)
  const t0 = Date.now()
  const concursos = await concursosCaixa()   // 01/12: com o espelho de reserva (a Caixa dá 403 pra servidor de nuvem)
  // sem a chave: só o diagnóstico (em que região rodou e se a Caixa respondeu daqui), sem os dados
  if (!segredo && !chave) return Response.json({ regiao, jogos: concursos.length, falha: S.ultimaFalhaCaixa, fonte: S.fonteCaixa, ms: Date.now() - t0 })
  return Response.json({ concursos, falha: S.ultimaFalhaCaixa, fonte: S.fonteCaixa, regiao, ms: Date.now() - t0 })
}
