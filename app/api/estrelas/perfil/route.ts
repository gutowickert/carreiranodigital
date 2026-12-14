// Mais estrelas no Google: o perfil do negócio (a Maia usa pra dar exemplos do ramo).
// POST { t, perfil: { negocio, ramo, cidade, atende, contatos_onde, link_avaliacao } }. Dá pra mandar só o link (missão 1): os outros campos ficam como estão.
import { NextRequest } from 'next/server'
import { estDb as db } from '@/lib/estrelas/db'
import { alunoDoToken, resposta, limpa } from '@/lib/estrelas/aluno'

const CAMPOS: Record<string, number> = { negocio: 120, ramo: 120, cidade: 120, atende: 60, contatos_onde: 300, link_avaliacao: 300 }

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const a = await alunoDoToken(b.t)
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const perfil: any = { ...(a.perfil || {}) }
  for (const [k, n] of Object.entries(CAMPOS)) if (b.perfil && k in b.perfil) perfil[k] = limpa(b.perfil[k], n)
  if (perfil.link_avaliacao) {
    let l = String(perfil.link_avaliacao).replace(/\s+/g, '')
    if (!/^https?:\/\//i.test(l)) l = 'https://' + l
    try { const u = new URL(l); if (!/\./.test(u.hostname)) throw 0; perfil.link_avaliacao = u.toString() }
    catch { return resposta({ erro: 'esse link de avaliação não parece certo: copia de novo o link que o Google mostra em "Pedir avaliações"' }, 400) }
  }
  if (!perfil.ramo) return resposta({ erro: 'conta pelo menos o ramo do teu negócio' }, 400)
  perfil.atualizado_em = new Date().toISOString()
  await db.atualiza('alunos', { id: a.id }, { perfil })
  return resposta({ ok: true, perfil })
}
