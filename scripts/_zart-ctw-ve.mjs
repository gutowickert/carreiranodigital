// 21/12: só leitura — peças da campanha principal e o número do anúncio
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const n = await db.um('negocios', { id: NEG })
console.log('wa.numero', n.meta?.wa?.numero, 'contexto.whatsapp', n.contexto?.whatsapp, 'wa_phone_id', n.wa_phone_id, 'site', n.meta?.anuncio?.site, 'teto', n.meta?.limites?.verba_dia_max ?? n.limites, 'verba_dia', n.verba_dia)
const camps = await db.lista('campanhas', { negocio_id: NEG })
for (const c of camps) console.log('CAMP', c.id.slice(0,8), c.status, c.verba_dia, c.meta_campaign_id, JSON.stringify(c.publico).slice(0,120))
const p = await db.lista('pecas', { negocio_id: NEG }, { limite: 200 })
for (const x of p.filter(x => x.campanha_id?.startsWith('787f4a62'))) console.log('PECA', x.id.slice(0,8), x.status, x.tipo, x.meta_ad_id || '', '|', x.titulo)
const ev = await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 300 })
for (const e of ev.filter(e => /anuncio|pausa|liga|ativa/i.test(e.tipo)).slice(0, 15)) console.log('EV', e.criado_em.slice(0,16), e.tipo, JSON.stringify(e.detalhe).slice(0,160))
for (const x of p.filter(x => ['61801902','0518c674','4a7c346a','a645580d'].includes(x.id.slice(0,8)))) console.log('\nTEXTO', x.id, x.titulo, '\n  gancho:', x.gancho, '\n  texto:', x.texto, '\n  cta:', x.cta)
