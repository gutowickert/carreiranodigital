// 13/12: estado da Juleida e da conversa da operação (Amanda), só leitura
import { maiaDb as db } from '../lib/maia/db'
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const neg = await db.um('negocios', { id: NEG })
const cvs = await db.lista('conversas', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 500 })
const jul = cvs.find((c: any) => c.id.startsWith('bc6e912d'))
console.log('Juleida modo:', jul.modo, jul.humano, jul.status)
for (const m of (await db.lista('msgs', { conversa_id: jul.id }, { ordem: 'criado_em', desc: true, limite: 4 })).reverse()) console.log(' ', m.criado_em.slice(5, 16), m.autor, String(m.texto).slice(0, 120))
const op = String(neg.meta?.operacao?.whatsapp || '').replace(/\D/g, '')
const opc = cvs.filter((c: any) => c.canal === 'dono' || String(c.telefone).endsWith(op.slice(-8)))
for (const c of opc) {
  const ms = await db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em', desc: true, limite: 30 })
  const ultEla = ms.find((m: any) => m.autor === 'dono' || m.autor === 'cliente')
  console.log('conv', c.canal, '...' + String(c.telefone).slice(-4), '| última msg dela:', ultEla?.criado_em, '| última nossa:', ms[0]?.criado_em, String(ms[0]?.texto || '').slice(0, 80))
}
