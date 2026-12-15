import { PAGINAS_PIX, htmlPaginaPix } from '@/lib/maia/pix'

// 15/12: página do Pix de um negócio (lib/maia/pix.ts). ?v=81 põe o valor dentro do código copia e cola.
export async function GET(req: Request, { params }: { params: Promise<{ n: string }> }) {
  const { n } = await params
  const p = PAGINAS_PIX[String(n || '').toLowerCase()]
  if (!p) return new Response('Página não encontrada', { status: 404 })
  const v = Number(String(new URL(req.url).searchParams.get('v') || '').replace(',', '.'))
  const valor = v > 0 && v < 100000 ? Math.round(v * 100) / 100 : null
  return new Response(htmlPaginaPix(p, valor), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}
