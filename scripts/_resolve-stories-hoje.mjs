// só leitura: os lotes de stories de hoje da Resolve (Virada entrou? Facebook foi?)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'd4ab1027-452e-4bee-bc39-15d0beebd032', HOJE = process.argv[2] || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
const ls = (await db.lista('eventos', { negocio_id: NEG, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 30 })).filter(e => e.detalhe?.data === HOJE)
for (const e of ls) console.log(e.criado_em.slice(11, 16), e.detalhe.lote, e.detalhe.status, (e.detalhe.imgs || []).map(i => `${i.tipo}${i.ig_id || i.media_id ? '+IG' : ''}${i.fb_id ? '+FB' : ''}${i.fb_erro ? '(FBerro:' + String(i.fb_erro).slice(0, 60) + ')' : ''}`).join(' '))
for (const t of ['story_virada_erro', 'story_fb_erro']) for (const e of (await db.lista('eventos', { negocio_id: NEG, tipo: t }, { ordem: 'criado_em', desc: true, limite: 5 })).filter(e => e.criado_em >= HOJE)) console.log(t, e.criado_em.slice(11, 16), JSON.stringify(e.detalhe).slice(0, 300))
