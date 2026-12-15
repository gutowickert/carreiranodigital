import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
console.log('mostrar_todos:', neg.meta?.boloes?.mostrar_todos)
for (const b of await B.boloesVirada(neg)) console.log('VIRADA', b.numeros_por_jogo, 'núm', b.jogos || '', 'jogos', b.preco_cota, b.esgotado ? 'ESGOTADO' : 'à venda', b.foto ? 'com foto ' + String(b.foto).split('/').pop() : 'SEM FOTO', b.recebido?.slice(0, 10) || '')
const h = await B.boloesDeHoje(neg)
for (const b of h?.itens || []) console.log('HOJE', b.jogo, b.numeros_por_jogo, b.preco_cota, b.esgotado ? 'ESGOTADO' : 'à venda', b.foto ? 'com foto' : 'SEM FOTO')
