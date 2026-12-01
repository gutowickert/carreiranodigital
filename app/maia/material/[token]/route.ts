// Maia (01/12): a PÁGINA DO PEDIDO DE MATERIAL pros anúncios, pública pelo link com token (/maia/material/<token>), só leitura,
// noindex. O conteúdo: lib/maia/pagina-gravacao.ts (htmlMaterial). Antes da aprovação da equipe mostra a faixa "Prévia".
import { maiaDb as db } from '@/lib/maia/db'
import { pedidoDoToken } from '@/lib/maia/material'
import { htmlMaterial, paginaNaoAchada } from '@/lib/maia/pagina-gravacao'

export const dynamic = 'force-dynamic'
const H = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  const ev = await pedidoDoToken(String(token || '')).catch(() => null)
  if (!ev || ['descartada', 'substituida'].includes(ev.detalhe?.status)) return new Response(paginaNaoAchada('página'), { status: 404, headers: H })
  const neg = await db.um('negocios', { id: ev.negocio_id }).catch(() => null)
  return new Response(await htmlMaterial(ev, neg), { headers: H })
}
