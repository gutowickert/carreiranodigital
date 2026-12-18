// 18/12: tira 1 quadro e a fala do começo dos vídeos do Rodrigo (achar o "de azul" que ele citou), só leitura
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const S = process.argv[2]
for (const id of ['61801902', '42d11120', 'a645580d', '5fe74995', '2f58c765', '8d55c5dd', '96db2ff4']) {
  const p = (await db.lista('pecas', { negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })).find(p => p.id.startsWith(id))
  let u; try { u = await db.link(p.arquivo_path) } catch { console.log(id, 'sem arquivo'); continue }
  const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', u]).toString().trim()
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '3', '-i', u, '-frames:v', '1', '-vf', 'scale=200:-2', path.join(S, `v-${id}.png`)])
  console.log(id, dur, p.titulo)
}
