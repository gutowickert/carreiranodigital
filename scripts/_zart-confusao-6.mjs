// 17/12: confusões do Zart. Sem argumento só mostra; "grava" tira o número repetido da Amanda (com o 9) da equipe e desliga o
// pedido diário da lista (Amanda 17/12 10h06: "Agora só vamos vender Mega da virada. Quando tiver outro bolão aviso")
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const n = await db.um('negocios', { id: NEG })
console.log('ANTES equipe', JSON.stringify(n.equipe_whatsapp), '| manha', JSON.stringify(n.meta?.manha))
if (process.argv[2] === 'grava') {
  const equipe = (n.equipe_whatsapp || []).filter(t => String(t) !== '5551984782992')
  const meta = { ...n.meta, manha: { ...(n.meta?.manha || {}), bolao: false } }
  await db.atualiza('negocios', { id: NEG }, { equipe_whatsapp: equipe, meta })
  await db.insere('eventos', { negocio_id: NEG, tipo: 'config_alterada', detalhe: { por: 'equipe', campo: 'equipe_whatsapp + meta.manha.bolao', valor: { equipe, bolao: false }, pedido: 'Zart 17/12: número da Amanda repetido (com 9) mandava o modelo "Oi, pessoal" todo dia; Amanda pediu pra parar o pedido da lista (só Virada)' } })
  const d = await db.um('negocios', { id: NEG }); console.log('DEPOIS equipe', JSON.stringify(d.equipe_whatsapp), '| manha', JSON.stringify(d.meta?.manha))
}
