// 15/12: antes x depois da página nova do /bolao (botão do WhatsApp no topo, 10/12 ~17h)
import fs from 'fs'
const env = Object.fromEntries(fs.readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')] }))
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.SUPABASE_SERVICE_ROLE_KEY
let site = []
for (let off = 0; off < 30000; off += 1000) { const r = await (await fetch(`${U}/rest/v1/site_eventos?select=*&utm_campaign=eq.maia-zart&order=criado_em.asc&offset=${off}&limit=1000`, { headers: { apikey: K, Authorization: 'Bearer ' + K } })).json(); if (!Array.isArray(r) || !r.length) break; site = site.concat(r); if (r.length < 1000) break }
const tipos = {}; for (const s of site) tipos[s.tipo || s.evento] = (tipos[s.tipo || s.evento] || 0) + 1
console.log('tipos', JSON.stringify(tipos)); console.log('colunas', Object.keys(site[0] || {}).join(','))
const br = t => new Date(Date.parse(t) - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')
const isV = t => /visit|view|page/i.test(t), isW = t => /whats|clique|click|contato/i.test(t)
// por dia, separando 10/12 antes/depois das 17h
const dias = {}
for (const s of site) { const t = String(s.tipo || s.evento || ''); let k = br(s.criado_em).slice(0, 10); if (k === '2026-12-10') k += br(s.criado_em).slice(11, 13) < '17' ? ' manhã' : ' tarde'; const x = dias[k] ||= { v: 0, w: 0, sessoes: new Set(), sw: new Set() }; const sid = s.sessao || s.session_id || s.visitante || s.id; if (isV(t)) { x.v++; x.sessoes.add(sid) } if (isW(t)) { x.w++; x.sw.add(sid) } }
for (const [k, x] of Object.entries(dias)) console.log(k, 'visitas', x.v, 'cliques', x.w, (100 * x.w / Math.max(1, x.v)).toFixed(1) + '%')
// eventos do 10/12 entre 15h e 20h com detalhes, pra ver a troca
for (const s of site.filter(s => br(s.criado_em) >= '2026-12-10 15:00' && br(s.criado_em) <= '2026-12-10 21:00')) console.log(br(s.criado_em), s.tipo || s.evento, s.pagina || s.path || s.url || '', JSON.stringify(s.detalhe || s.dados || '').slice(0, 120))
