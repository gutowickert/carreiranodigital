// Datas que vendem: "perdi o link". POST { email } → manda de novo o link de cada data comprada por este e-mail.
// Responde sempre igual (não conta pra quem pergunta se o e-mail é ou não aluno). No máximo 1 envio por e-mail a cada 2 minutos.
import { NextRequest } from 'next/server'
import { datDb as db } from '@/lib/datas/db'
import { dataPorId, linkAcesso } from '@/lib/datas/config'
import { enviaEmail, emailAcesso } from '@/lib/datas/email'
import { resposta, limpa } from '@/lib/datas/aluno'

const ultimo = new Map<string, number>()

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const email = limpa(b.email, 120).toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resposta({ erro: 'confere o e-mail' }, 400)
  const ok = { ok: true, mensagem: 'Se este e-mail tiver uma compra, o link de acesso chega em alguns minutos. Olha também a caixa de spam e de promoções.' }
  if (Date.now() - (ultimo.get(email) || 0) < 120e3) return resposta(ok)
  ultimo.set(email, Date.now()); if (ultimo.size > 5000) ultimo.clear()
  const alunos = await db.busca('alunos', { email }, { limite: 10 })
  for (const a of alunos) {
    const nome = a.data_nome || dataPorId(a.data_id)?.nome || 'tua data'
    const r = await enviaEmail(email, `Teu acesso: campanha de ${nome}`, emailAcesso(a.nome, nome, linkAcesso(a.token)))
    await db.evento('reenvio_acesso', { aluno_id: a.id }, r)
  }
  return resposta(ok)
}
