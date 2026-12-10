// 10/12: o LINK FIXO do painel do dono: carreiranodigital.com/painel/<nome>-<código> (lib/maia/painel-dono.ts, garanteLinkFixo).
// Não vence: cada vez que abre, gera um link de 30 dias por dentro e manda pra /maia/painel, que guarda no navegador
// junto dos outros negócios já abertos (dá pra acompanhar mais de um negócio no mesmo navegador).
import { donoBloqueado, donoErrou } from '@/lib/maia/acesso'
import { negocioDoFixo, linkToken } from '@/lib/maia/painel-dono'

export const dynamic = 'force-dynamic'

const CAB = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }

export async function GET(req: Request, ctx: { params: Promise<{ chave: string }> }) {
  if (donoBloqueado(req)) return new Response('Muitas tentativas. Espera 15 minutos.', { status: 429, headers: CAB })
  const { chave } = await ctx.params
  const n = await negocioDoFixo(chave).catch(() => null)
  const base = process.env.MAIA_URL_PUBLICA || new URL(req.url).origin
  if (!n) { donoErrou(req); return new Response(null, { status: 302, headers: { ...CAB, Location: `${base}/maia/painel` } }) }
  return new Response(null, { status: 302, headers: { ...CAB, Location: linkToken(n, base) } })
}
