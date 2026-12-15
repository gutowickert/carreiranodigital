// 15/12: conversas do Zart com janela de 24 h aberta (pra achar um número da equipe pra testar o Pix no WhatsApp)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const neg = await db.um('negocios', { id: NEG })
const equipe = [neg?.meta?.operacao, neg?.meta?.equipe_whatsapp, neg?.contexto?.equipe_whatsapp].flat(3).filter(Boolean).map(x => JSON.stringify(x)).join(' ')
console.log('equipe:', equipe.replace(/\d{4}(?=\d{4}\b)/g, '****').slice(0, 300))
const agora = new Date().toISOString()
const cvs = (await db.lista('conversas', { negocio_id: NEG, canal: 'cliente' }, { ordem: 'ultima_msg_em', desc: true, limite: 200 })).filter(c => c.janela_ate > agora)
for (const c of cvs) console.log(c.id.slice(0, 8), String(c.telefone).slice(0, 4) + '…' + String(c.telefone).slice(-4), (c.nome || '').slice(0, 20), 'janela até', c.janela_ate.slice(5, 16), c.simulada ? 'SIM' : '')
