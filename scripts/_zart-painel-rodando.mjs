// 15/12: confere o que o painel do dono do Zart mostra como rodando/parado (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/painel-dono.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const d = await P.dadosDoPainel(neg)
for (const a of d.anuncios) console.log('CARD', a.status, a.rodando === false ? 'PARADO ' : a.rodando ? 'RODANDO' : '-', '|', a.nome)
for (const a of d.periodos.semana.origem.ativos) console.log('LINHA 7d', a.rodando === false ? 'PARADO ' : 'RODANDO', '|', a.nome, '| gasto', a.gasto, '| vendas', a.vendas)
