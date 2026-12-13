import { maiaDb as db } from '../lib/maia/db'
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const neg = await db.um('negocios', { id: NEG })
console.log('verba_dia', neg.verba_dia, 'limites', JSON.stringify(neg.meta?.limites || neg.limites || {}), 'raio', JSON.stringify(neg.meta?.anuncio || {}).slice(0, 300))
const ps = await db.lista('pecas', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 60 })
for (const p of ps) if (p.tipo === 'anuncio_video' || p.tipo === 'anuncio_imagem') console.log(p.id, p.status, p.tipo, String(p.campanha_id || '').slice(0, 8), p.meta_ad_id || '', JSON.stringify(p.titulo || p.nome || p.texto?.titulo || '').slice(0, 60), Object.keys(p).join(','))
const cs = await db.lista('campanhas', { negocio_id: NEG })
for (const c of cs) console.log('camp', c.id, c.status, c.verba_dia, c.meta_campaign_id, c.nome)
