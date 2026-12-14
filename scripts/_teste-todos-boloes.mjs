// 14/12: com a chave mostrar_todos (só na memória), quantas fotos da Virada vão no 1º contato. Conversa SIMULADA (55000), apagada no fim
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
process.env.MAIA_TESTE_LOCAL = '1'
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const C = await jiti.import(path.join(RAIZ, 'lib/maia/canal.ts'))
const neg0 = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
for (const [rotulo, todos, fone] of [['ZART com mostrar todos', true, '5500000099101'], ['sem a chave (como a Resolve)', false, '5500000099102']]) {
  const neg = { ...neg0, meta: { ...neg0.meta, boloes: { ...(neg0.meta?.boloes || {}), mostrar_todos: todos } } }
  const cv = await C.conversa(neg.id, 'cliente', fone, { nome: 'Teste fotos' })
  const texto = 'Oi! Vi o anúncio do bolão da Mega da Virada e quero saber das cotas.'
  await db.insere('msgs', { conversa_id: cv.id, negocio_id: neg.id, autor: 'cliente', tipo: 'texto', texto })
  await C.mandaTexto(cv, 'Oi! Aqui é da Lotérica do Zart, de Estrela. Vou te enviar nossas opções de bolões da Mega da Virada.')
  const n = await B.mandaFotosDosBoloes(neg, cv, 'Vou te enviar nossas opções de bolões da Mega da Virada.', texto)
  const ms = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' })
  console.log(`\n### ${rotulo}: ${n} fotos`); for (const m of ms) console.log('  ', m.autor + ':', String(m.texto).slice(0, 120))
  for (const m of ms) await db.apaga('msgs', { id: m.id })
  await db.apaga('conversas', { id: cv.id })
}
