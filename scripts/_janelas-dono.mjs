// 15/12: conversas no número da Maia (canal dono/equipe) com janela aberta, pra testar o cartão do Pix sem mandar pra cliente
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const agora = new Date().toISOString()
const cvs = (await db.lista('conversas', { canal: 'dono' }, { ordem: 'ultima_msg_em', desc: true, limite: 100 })).filter(c => c.janela_ate > agora)
for (const c of cvs) console.log(c.id.slice(0, 8), String(c.telefone).slice(0, 4) + '…' + String(c.telefone).slice(-4), (c.nome || '').slice(0, 25), 'até', c.janela_ate.slice(5, 16))
console.log('MAIA_AVISO_EQUIPE_WHATS final', String(process.env.MAIA_AVISO_EQUIPE_WHATS || '').slice(-4))
