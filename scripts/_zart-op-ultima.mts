import { maiaDb as db } from '../lib/maia/db'
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const cvs = await db.lista('conversas', { negocio_id: NEG, canal: 'dono' }, { limite: 50 })
for (const c of cvs) for (const m of await db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em', desc: true, limite: 3 })) if (m.criado_em > '2026-12-13') console.log(m.criado_em.slice(5, 16), m.autor, m.status, '\n' + String(m.texto).replace(/\d{8,}/g, '[num]'))
