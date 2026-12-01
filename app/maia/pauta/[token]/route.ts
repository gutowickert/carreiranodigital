// Maia (01/12): a PÁGINA DA PAUTA DE GRAVAÇÃO da semana, pública pelo link com token (/maia/pauta/<token>), só leitura, noindex.
// O conteúdo: lib/maia/pagina-gravacao.ts (htmlPauta). Antes da aprovação da equipe mostra a faixa "Prévia".
import { maiaDb as db } from '@/lib/maia/db'
import { pautaDoToken } from '@/lib/maia/pauta-semana'
import { htmlPauta, paginaNaoAchada } from '@/lib/maia/pagina-gravacao'

export const dynamic = 'force-dynamic'
const H = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  const ev = await pautaDoToken(String(token || '')).catch(() => null)
  if (!ev || ['descartada', 'substituida'].includes(ev.detalhe?.status)) return new Response(paginaNaoAchada('pauta'), { status: 404, headers: H })
  const neg = await db.um('negocios', { id: ev.negocio_id }).catch(() => null)
  return new Response(await htmlPauta(ev, neg), { headers: H })
}
