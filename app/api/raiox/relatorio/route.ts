// Raio-X do Negócio: o que a página do relatório (/raiox/r?t=TOKEN) precisa. GET ?t=TOKEN →
// { status, progresso, negocio, raiox?, anterior?, chat: { aberto, ate, restantes, limite, mensagens[] }, refazer: { liberado, em, feito } }
import { NextRequest } from 'next/server'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { resposta, pedidoDoToken, estadoChat } from '@/lib/raiox-loja/http'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET(req: NextRequest) {
  const p = await pedidoDoToken(req.nextUrl.searchParams.get('t'))
  if (!p) return resposta({ erro: 'relatório não encontrado' }, 404)
  const out: any = { status: p.status, progresso: p.progresso || null, negocio: p.entrada?.negocio || '', nome: String(p.contato?.nome || '').split(' ')[0] }
  if (p.raiox) out.raiox = p.raiox
  if (p.raiox_anterior) out.anterior = { nota: p.raiox_anterior?.voce?.nota_geral ?? null, posicao: p.raiox_anterior?.posicao ?? null, gerado_em: p.raiox_anterior?.gerado_em || null }
  out.chat = estadoChat(p)
  const msgs = p.pronto_em ? await db.busca('mensagens', { pedido_id: p.id }, { ordem: 'criado_em.asc', limite: 200 }) : []
  out.chat.mensagens = msgs.map((m: any) => ({ papel: m.papel, texto: m.texto }))
  out.refazer = { feito: !!p.refeito, em: p.refazer_em || null, liberado: !p.refeito && !!p.refazer_em && Date.now() >= Date.parse(p.refazer_em) && p.status === 'pronto' }
  return resposta(out)
}
