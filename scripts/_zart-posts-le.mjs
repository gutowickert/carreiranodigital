// 11/12: só leitura. Posts, pautas e peças de post da Lotérica do Zart nos últimos dias, e as chaves de feed/pauta.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const n = await db.um('negocios', { id: ID })
console.log('manha:', JSON.stringify(n.meta.manha)); console.log('feed_dias:', JSON.stringify(n.meta.feed_dias), n.meta.feed_dias_por || ''); console.log('sem_aprovacao:', JSON.stringify(n.meta.sem_aprovacao || null))
for (const k of Object.keys(n.meta)) if (/feed|post|pauta|grade|social|organico/i.test(k)) console.log('meta.' + k, JSON.stringify(n.meta[k]).slice(0, 300))
const regras = JSON.stringify(n.contexto || {}).match(/[^"]{0,120}(post|feed|grade)[^"]{0,160}/gi) || []; for (const r of regras.slice(0, 12)) console.log('ctx:', r)
const pc = (await db.lista('pecas', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 40 })).filter(p => !/anuncio/.test(p.tipo))
for (const p of pc.slice(0, 20)) console.log('peca', String(p.criado_em).slice(0, 16), p.tipo, p.status, p.origem || '', (p.titulo || p.gancho || p.texto || '').replace(/\s+/g, ' ').slice(0, 90))
const ev = (await db.lista('eventos', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 400 })).filter(e => /post|pauta|grade|feed/.test(e.tipo))
for (const e of ev.slice(0, 25)) console.log('ev', String(e.criado_em).slice(0, 16), e.tipo, JSON.stringify(e.detalhe || {}).replace(/\d{10,}/g, '#').slice(0, 200))
