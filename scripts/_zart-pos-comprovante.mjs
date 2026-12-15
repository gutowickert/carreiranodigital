// 15/12: o que a Maia respondeu logo depois dos comprovantes do Zart (só leitura, sem telefone)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const br = t => new Date(Date.parse(t) - 3 * 3600e3).toISOString().slice(5, 16).replace('T', ' ')
const cvs = await db.lista('conversas', { negocio_id: NEG, canal: 'cliente' }, { ordem: 'criado_em', desc: true, limite: 300 })
for (const c of cvs) { const ms = await db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em' }); ms.forEach((m, i) => { if (m.autor === 'cliente' && String(m.texto).includes('[COMPROVANTE')) { const r = ms.slice(i + 1, i + 3).filter(x => x.autor !== 'cliente'); console.log(br(m.criado_em), '|', r.map(x => x.autor + ': ' + String(x.texto).replace(/\n/g, ' ').replace(/\d{9,}/g, '[n]').slice(0, 260)).join(' || ') || '(sem resposta)') } }) }
