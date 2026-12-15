// 15/12: quais fotos de bolão vão com moldura (story) e quais vão cruas (bilhete limpo), e baixa uma de cada pra olhar
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const out = process.argv[2]
const h = await B.boloesDeHoje(neg)
const lotes = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 200 })).filter(e => e.detalhe?.data === h.data && e.detalhe?.lote === 'bolao')
console.log('lotes bolao hoje', lotes.length, lotes.map(e => e.detalhe.status))
let i = 0
for (const e of lotes) for (const im of e.detalhe.imgs || []) {
  const f = im.foto || (e.detalhe.fotos || [])[0]; const limpa = String(f).replace(/\.[a-z0-9]+$/i, '') + '-limpa.jpg'
  const temLimpa = await db.baixa(limpa).then(b => !!b?.length).catch(() => false)
  const md = await db.um('midias', { path: f }).catch(() => null)
  console.log(++i, 'story:', im.caminho, '| foto:', f, '| limpa existe:', temLimpa, '| desc:', String(md?.descricao || '').slice(0, 60))
  fs.writeFileSync(path.join(out, `dia${i}-story.jpg`), await db.baixa(im.caminho))
  if (temLimpa) fs.writeFileSync(path.join(out, `dia${i}-limpa.jpg`), await db.baixa(limpa))
}
const v = (await B.boloesVirada(neg)).filter(b => !b.esgotado && b.foto)
console.log('virada vivos', v.length)
const vlotes = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 300 })).filter(e => (e.detalhe?.imgs || []).some(im => v.some(b => b.foto === (im.foto || (e.detalhe.fotos || [])[0]))))
console.log('virada com story emoldurado:', vlotes.length)
