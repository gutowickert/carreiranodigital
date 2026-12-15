import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
for (const [i, n] of [[1, '02'], [2, '01']]) {
  const f = `fb0da70b-b512-45bc-9429-7016384f48e6/midias/virada-0212-${n}`
  const md = await db.um('midias', { path: f + '.jpg' }).catch(() => null)
  console.log(i, String(md?.descricao || '(sem descrição)').slice(0, 160))
  for (const suf of ['.jpg', '-limpa.jpg']) { const b = await db.baixa(f + suf).catch(() => null); if (b) fs.writeFileSync(path.join(process.argv[2], `v${i}${suf}`), b); console.log(suf, b?.length) }
}
