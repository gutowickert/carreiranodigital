// Clientes de Volta: o perfil do negócio (a Maia usa pra dar exemplos do ramo). POST { t, perfil: { ramo, cidade, vende, ticket, contatos_onde, clientes_qtd } }
import { NextRequest } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { alunoDoToken, resposta, limpa } from '@/lib/clientesdevolta/aluno'

const CAMPOS: Record<string, number> = { ramo: 120, cidade: 120, vende: 400, ticket: 60, contatos_onde: 300, clientes_qtd: 60 }

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const a = await alunoDoToken(b.t)
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const perfil: any = { ...(a.perfil || {}) }
  for (const [k, n] of Object.entries(CAMPOS)) if (b.perfil && k in b.perfil) perfil[k] = limpa(b.perfil[k], n)
  if (!perfil.ramo) return resposta({ erro: 'conte pelo menos o ramo do seu negócio' }, 400)
  perfil.atualizado_em = new Date().toISOString()
  await db.atualiza('alunos', { id: a.id }, { perfil })
  return resposta({ ok: true, perfil })
}
