import fs from 'fs'
const env = Object.fromEntries(fs.readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')] }))
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.SUPABASE_SERVICE_ROLE_KEY
let site = []
for (let off = 0; off < 30000; off += 1000) { const r = await (await fetch(`${U}/rest/v1/site_eventos?select=evento,visitor_id,sessao_id,utm_content,criado_em&utm_campaign=eq.maia-zart&order=criado_em.asc&offset=${off}&limit=1000`, { headers: { apikey: K, Authorization: 'Bearer ' + K } })).json(); if (!Array.isArray(r) || !r.length) break; site = site.concat(r); if (r.length < 1000) break }
const br = t => new Date(Date.parse(t) - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')
const lp = site.filter(s => s.evento === 'leu_passos' || s.evento === 'rolou').map(s => br(s.criado_em)); console.log('último leu_passos/rolou', lp.at(-1), '| primeiro', lp[0])
const corte = process.argv[2] || lp.at(-1)
const jan = (a, b) => { const x = site.filter(s => br(s.criado_em) >= a && br(s.criado_em) < b); const vis = new Set(x.filter(s => s.evento === 'page_view').map(s => s.visitor_id)); const cli = new Set(x.filter(s => s.evento === 'clique_whatsapp').map(s => s.visitor_id)); const dias = (Date.parse(b.replace(' ', 'T') + ':00Z') - Date.parse(a.replace(' ', 'T') + ':00Z')) / 864e5; return { a, b, dias: dias.toFixed(1), pessoas: vis.size, clicaram: cli.size, taxa: (100 * cli.size / vis.size).toFixed(1) + '%', cliques_por_dia: (cli.size / dias).toFixed(1) } }
console.log(jan('2026-12-01 00:00', '2026-12-04 12:00'))
console.log(jan('2026-12-04 12:00', corte))
console.log(jan(corte, '2026-12-15 23:59'))
