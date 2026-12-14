// Raio-X do Negócio: "refazer meu raio-x". POST { t } → { ok }. Libera a partir do 30º dia depois do primeiro relatório, 1 vez.
// Guarda o primeiro relatório em raiox_anterior (pra mostrar a nota de antes), volta o pedido pra fila ("pago") e dispara a geração.
import { NextRequest } from 'next/server'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { resposta, pedidoDoToken } from '@/lib/raiox-loja/http'
import { disparaGeracao } from '@/lib/raiox-loja/pago'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const p = await pedidoDoToken(b.t)
  if (!p) return resposta({ erro: 'relatório não encontrado' }, 404)
  if (p.refeito) return resposta({ erro: 'tu já usou o teu segundo raio-x' }, 409)
  if (p.status !== 'pronto' || !p.refazer_em) return resposta({ erro: 'o teu raio-x ainda não está pronto' }, 409)
  if (Date.now() < Date.parse(p.refazer_em)) return resposta({ erro: 'o segundo raio-x libera no dia ' + new Date(p.refazer_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) }, 409)
  // a trava: só muda se ainda está "pronto" e não refeito (dois toques ao mesmo tempo não refazem duas vezes)
  const mudou = await db.atualiza('pedidos', { id: p.id, status: 'pronto', refeito: false },
    { status: 'pago', refeito: true, raiox_anterior: p.raiox, raiox: null, tentativas: 0, erro: null, progresso: 'Começando o teu segundo raio-x...', progresso_em: new Date().toISOString() })
  if (!mudou.length) return resposta({ erro: 'tu já usou o teu segundo raio-x' }, 409)
  await db.evento('refazer', p.id, { nota_antes: p.raiox?.voce?.nota_geral ?? null })
  await disparaGeracao(p.codigo, 'refazer')
  return resposta({ ok: true })
}
