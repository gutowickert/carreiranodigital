// 15/12: teste seco da volta após 5 min (não muda nada, não manda nada) + o rodapé na 1ª mensagem
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const M = await jiti.import(path.join(RAIZ, 'lib/maia/menu-inicial.ts'))
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
// todas as passagens pelo "2" já registradas: em quais a equipe respondeu e quanto demorou
const evs = (await db.lista('eventos', { tipo: 'modo_humano' }, { ordem: 'criado_em', desc: true, limite: 400 })).filter(e => /^menu:/.test(String(e.detalhe?.motivo || '')))
const br = t => new Date(Date.parse(t) - 3 * 3600e3).toISOString().slice(5, 16).replace('T', ' ')
for (const ev of evs.reverse()) {
  const ms = await db.lista('msgs', { conversa_id: ev.detalhe.conversa_id }, { ordem: 'criado_em' })
  const eq = ms.find(m => (m.autor === 'dono' || m.autor === 'equipe') && m.criado_em > ev.criado_em)
  const min = eq ? Math.round((Date.parse(eq.criado_em) - Date.parse(ev.criado_em)) / 60e3) : null
  console.log(br(ev.criado_em), eq ? `equipe respondeu em ${min} min` : 'equipe NÃO respondeu', min !== null && min <= 5 ? '' : '→ a Maia teria voltado aos 5 min')
}
// simulação: como se agora fosse 10 min depois de cada passagem
for (const ev of evs.slice(-3)) { const r = await M.esperaAtendente(new Date(Date.parse(ev.criado_em) + 10 * 60e3), { seco: true }); console.log('seco', br(ev.criado_em), JSON.stringify(r)) }
console.log('texto:', M.TEXTO_VOLTA)
