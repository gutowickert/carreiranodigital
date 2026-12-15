// 15/12: 1ª resposta das conversas do Zart desde 09/12 — saiu o menu 1/2? (só leitura; sem telefone)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const M = await jiti.import(path.join(RAIZ, 'lib/maia/menu-inicial.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const neg = await db.um('negocios', { id: NEG })
const br = t => new Date(Date.parse(t) - 3 * 3600e3).toISOString().slice(5, 16).replace('T', ' ')
const cvs = (await db.lista('conversas', { negocio_id: NEG, canal: 'cliente' }, { ordem: 'criado_em', desc: true, limite: 400 })).filter(c => c.criado_em >= '2026-12-09T15:00')
let tot = 0, sem = 0
for (const c of cvs.reverse()) {
  const ms = await db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em', limite: 12 })
  const iCli = ms.findIndex(m => m.autor === 'cliente'); if (iCli < 0) continue
  const iNos = ms.findIndex(m => m.autor !== 'cliente'); if (iNos < 0) continue
  const prim = ms[iNos]; const aberta = M.lojaAberta(neg, new Date(ms[iCli].criado_em))
  const tem12 = /digit(e|ar) \*?2/i.test(prim.texto || ''), temRod = ms.slice(iNos, iNos + 6).some(m => m.autor === 'maia' && /digit(e|ar) \*?2/i.test(m.texto || ''))
  tot++; if (!tem12) sem++
  const cli = ms.slice(iCli, iNos).map(m => m.texto).join(' / ').replace(/\d{8,}/g, '[n]').slice(0, 70)
  console.log(br(ms[iCli].criado_em), aberta ? 'ABERTA ' : 'fechada', tem12 ? 'MENU/2 na 1ª' : temRod ? '2 depois   ' : 'SEM 1/2    ', prim.autor.padEnd(6), '| cli:', cli, '| 1ª:', String(prim.texto).replace(/\n/g, ' ').slice(0, 70))
}
console.log(tot, 'conversas,', sem, 'sem o 2 na primeira mensagem')
