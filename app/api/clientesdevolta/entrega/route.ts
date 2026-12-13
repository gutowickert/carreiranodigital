// Clientes de Volta: a entrega de uma missão (o texto que o aluno salva) e o "missão concluída".
// POST { t, missao, texto?, concluida? }  (texto vazio apaga a entrega; concluida: true marca, false desmarca)
import { NextRequest } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { missaoPorId } from '@/lib/clientesdevolta/metodo'
import { alunoDoToken, resposta } from '@/lib/clientesdevolta/aluno'

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const a = await alunoDoToken(b.t)
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const m = missaoPorId(String(b.missao || ''))
  if (!m) return resposta({ erro: 'missão não encontrada' }, 400)
  if (m.bump && !a.bump) return resposta({ erro: 'essa missão é a extra: libere ela primeiro' }, 403)
  const campos: any = {}
  if (typeof b.texto === 'string') {
    const entregas = { ...(a.entregas || {}) }
    const t = b.texto.replace(/\r/g, '').trim().slice(0, 8000)
    if (t) entregas[m.id] = t; else delete entregas[m.id]
    campos.entregas = entregas
  }
  if (typeof b.concluida === 'boolean') {
    const progresso = { ...(a.progresso || {}) }
    if (b.concluida) progresso[m.id] = { concluida_em: new Date().toISOString() }; else delete progresso[m.id]
    campos.progresso = progresso
  }
  if (!Object.keys(campos).length) return resposta({ erro: 'nada pra salvar' }, 400)
  await db.atualiza('alunos', { id: a.id }, campos)
  if (campos.progresso && b.concluida) await db.evento('missao_concluida', { aluno_id: a.id }, { missao: m.id })
  return resposta({ ok: true, entregas: campos.entregas ?? a.entregas ?? {}, progresso: campos.progresso ?? a.progresso ?? {} })
}
