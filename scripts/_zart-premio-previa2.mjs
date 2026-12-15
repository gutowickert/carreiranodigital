import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/premio-da-vez.ts'))
const n = (await db.lista('negocios')).find(n => /zart/i.test(n.nome))
for (const t of ['2026-12-13T11:00:00Z', '2026-12-14T11:00:00Z']) { const esc = await P.escolhePremio(n, new Date(t), {}); console.log(t, JSON.stringify((esc.top || []).map(c => [c.nome, c.estimado, c.nota])), JSON.stringify((esc.fora || []).filter(f => /Timemania|Mega/.test(f.jogo)))) }
const H = await P.historicoDosJogos?.().catch(e => 'erro ' + e.message); if (H && H.timemania) console.log(JSON.stringify(H.timemania.slice(-6)))
