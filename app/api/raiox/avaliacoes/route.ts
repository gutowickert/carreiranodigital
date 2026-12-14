// Raio-X do Negócio: as avaliações do Google que o cliente cola na página de obrigado (o Google não libera o texto por fora).
// POST { t, avaliacoes: [{ texto, nota?, autor? }] } → { ok, total, pronto }
// Guarda até 3 por pedido em rx_pedidos.avaliacoes_coladas. Enquanto o raio-x gera, a geração pega elas (lib/raiox-loja/avaliacoes.ts).
// Se o relatório já está pronto, devolve pronto: true e a página leva as avaliações pro chat da Maia, que responde lá.
import { NextRequest } from 'next/server'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { resposta, pedidoDoToken } from '@/lib/raiox-loja/http'
import { limpaColadas, MAX_COLADAS, type Colada } from '@/lib/raiox-loja/avaliacoes'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const p = await pedidoDoToken(b.t)
  if (!p) return resposta({ erro: 'pedido não encontrado' }, 404)
  if (!['pago', 'gerando', 'pronto', 'erro'].includes(p.status)) return resposta({ erro: 'o pedido ainda não foi pago' }, 409)
  const ja: Colada[] = Array.isArray(p.avaliacoes_coladas) ? p.avaliacoes_coladas : []
  if (p.status === 'pronto') return resposta({ ok: true, pronto: true, total: ja.length })
  if (ja.length >= MAX_COLADAS) return resposta({ ok: true, pronto: false, total: ja.length, cheio: true })
  const todas = limpaColadas(b.avaliacoes, ja)
  if (todas.length === ja.length) return resposta({ erro: 'cola o texto da avaliação (pelo menos uma frase)' }, 400)
  await db.atualiza('pedidos', { id: p.id }, { avaliacoes_coladas: todas })
  await db.evento('avaliacoes_coladas', p.id, { total: todas.length, status: p.status })
  return resposta({ ok: true, pronto: false, total: todas.length })
}
