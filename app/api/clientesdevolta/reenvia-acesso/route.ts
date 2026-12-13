// Clientes de Volta: "perdi o link". POST { email } → manda de novo o link de acesso pro e-mail, se for de um aluno.
// Responde sempre igual (não conta pra quem pergunta se o e-mail é ou não aluno). No máximo 1 envio por e-mail a cada 2 minutos.
import { NextRequest } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { linkAcesso } from '@/lib/clientesdevolta/config'
import { enviaEmail, emailAcesso } from '@/lib/clientesdevolta/email'
import { resposta, limpa } from '@/lib/clientesdevolta/aluno'

const ultimo = new Map<string, number>()

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const email = limpa(b.email, 120).toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resposta({ erro: 'confira o e-mail' }, 400)
  const ok = { ok: true, mensagem: 'Se este e-mail tiver uma compra, o link de acesso chega em alguns minutos. Olhe também a caixa de spam e de promoções.' }
  if (Date.now() - (ultimo.get(email) || 0) < 120e3) return resposta(ok)
  ultimo.set(email, Date.now()); if (ultimo.size > 5000) ultimo.clear()
  const a = await db.um('alunos', { email })
  if (a) {
    const r = await enviaEmail(email, 'Seu acesso ao Clientes de Volta', emailAcesso(a.nome, linkAcesso(a.token)))
    await db.evento('reenvio_acesso', { aluno_id: a.id }, r)
  }
  return resposta(ok)
}
