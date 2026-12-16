// Maia: a rodada leve das :45 (30/11, pedido-boloes.ts). A rotina de hora em hora roda aos 5 min; o pedido dos bolões é às 7h45.
// Esta rota só faz o pedido (e o lembrete) dos bolões do dia, nada mais. Chamada pelo agendador do banco (db/maia-manha-cron.sql,
// cabeçalho x-chave = MAIA_ROTINA_CHAVE) ou pelo cron da Vercel (Authorization: Bearer CRON_SECRET). Sem o agendador, o pedido sai
// na rotina das 8h05.
import { timingSafeEqual } from 'node:crypto'
import { rotinaPedidoBoloes } from '@/lib/maia/pedido-boloes'

export const maxDuration = 120
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function GET(req: Request) {
  const cron = process.env.CRON_SECRET || '', rotina = process.env.MAIA_ROTINA_CHAVE || ''
  const segredo = !!cron && igual(req.headers.get('authorization') || '', 'Bearer ' + cron)
  const chave = !!rotina && igual(req.headers.get('x-chave') || '', rotina)
  // 16/12: o agendador das 8h50 (pg_cron 'maia-stories-hora') manda ?chave= guardada em recado_suporte_estado (stories_hora:chave_cron)
  const url = new URL(req.url)
  let chaveStories = false
  if (url.searchParams.get('stories') === '1' && url.searchParams.get('chave')) {
    const { leEstado } = await import('@/lib/maia/vigia-clientes')
    const certa = String((await leEstado('stories_hora:chave_cron').catch(() => '')) || '')
    chaveStories = !!certa && igual(url.searchParams.get('chave') || '', certa)
  }
  if (!segredo && !chave && !chaveStories) return Response.json({ erro: 'não autorizado' }, { status: 401 })
  // 16/12: ?stories=1 (agendador das 8h50, db/maia-stories-hora.sql): o lote da manhã de quem tem meta.stories.manha_hora
  if (new URL(req.url).searchParams.get('stories') === '1') {
    const { rotinaStories } = await import('@/lib/maia/stories')
    return Response.json({ stories: await rotinaStories(new Date(), { naHora: true }) })
  }
  return Response.json({ pedido_boloes: await rotinaPedidoBoloes() })
}
