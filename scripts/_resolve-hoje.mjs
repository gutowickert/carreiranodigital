// 11/12: só leitura. O que a Maia da Resolve fez desde que ligou (eventos, conversas, mensagens). Telefone mascarado.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'd4ab1027-452e-4bee-bc39-15d0beebd032', desde = '2026-12-11T12:00:00Z'
const mask = s => String(s || '').replace(/\d{4}(?=\D*$)/, 'xxxx')
const ev = (await db.lista('eventos', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 200 })).filter(e => e.criado_em >= desde)
for (const e of ev.reverse()) console.log('ev', String(e.criado_em).slice(11, 16), e.tipo, JSON.stringify(e.detalhe || {}).replace(/\d{10,}/g, '#').slice(0, 160))
const cv = await db.lista('conversas', { negocio_id: ID })
for (const c of cv) { const ms = (await db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em' })).filter(m => m.criado_em >= desde)
  if (!ms.length) continue; console.log('== conv', c.canal, mask(c.telefone), c.nome || '', c.modo || '')
  for (const m of ms) console.log('  ', String(m.criado_em).slice(11, 16), m.autor, String(m.texto || m.conteudo || '').replace(/\d{9,}/g, '#').slice(0, 160)) }
