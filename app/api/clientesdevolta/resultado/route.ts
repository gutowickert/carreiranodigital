// Clientes de Volta: o painel "quanto voltou". Só os NÚMEROS chegam aqui; a lista de clientes fica no navegador do aluno.
// POST { t, enviados, responderam, vendas, valor }
import { NextRequest } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { alunoDoToken, resposta } from '@/lib/clientesdevolta/aluno'

const inteiro = (v: unknown) => Math.max(0, Math.min(1e6, Math.floor(+(v as any) || 0)))

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const a = await alunoDoToken(b.t)
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const resultado: Record<string, any> = {
    enviados: inteiro(b.enviados), responderam: inteiro(b.responderam), vendas: inteiro(b.vendas),
    valor: Math.max(0, Math.min(1e8, Math.round((+b.valor || 0) * 100) / 100)), atualizado_em: new Date().toISOString(),
  }
  const antes = a.resultado || {}
  // 13/12: a data do primeiro envio fica guardada (o lembrete "uma semana depois" parte dela)
  const primeiro: any = antes.primeiro_envio_em ? { primeiro_envio_em: antes.primeiro_envio_em } : resultado.enviados > 0 ? { primeiro_envio_em: resultado.atualizado_em } : {}
  Object.assign(resultado, primeiro)
  await db.atualiza('alunos', { id: a.id }, { resultado })
  // a primeira venda que volta fica no histórico (é o número que mostra se o produto funciona)
  if (resultado.vendas > 0 && !(+antes.vendas > 0)) await db.evento('primeira_venda', { aluno_id: a.id }, { valor: resultado.valor })
  if (resultado.enviados > 0 && !(+antes.enviados > 0)) await db.evento('primeiro_envio', { aluno_id: a.id }, { enviados: resultado.enviados })
  return resposta({ ok: true, resultado })
}
