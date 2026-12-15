// 15/12: espera o Guto escrever pro WhatsApp do Zart (telefone final 81260653) e devolve o telefone do jeito que chegou
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const cvs = await db.lista('conversas', { negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6', canal: 'cliente' }, { ordem: 'ultima_msg_em', desc: true, limite: 30 })
const c = cvs.find(c => String(c.telefone).endsWith('81260653') && c.janela_ate > new Date().toISOString())
console.log(c ? 'CHEGOU ' + c.telefone + ' ' + c.id : 'ainda nao')
