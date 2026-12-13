// 13/12 (Guto): os 2 vídeos novos do Rodrigo ganham campanha só deles (R$ 10/dia) pra testar de verdade; na campanha principal eles
// quase não rodavam (a Meta pôs a verba no "Mega R$ 1 bilhão"). Peça copiada (aprovada, sem campanha) e campanha criada pausada pelo servidor
import { maiaDb as db } from '../lib/maia/db'
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const API = 'https://www.carreiranodigital.com/api/maia/operacao'
const H = { 'x-senha': process.env.MAIA_PAINEL_SENHA!, 'content-type': 'application/json' }
const ids: string[] = []
for (const id of ['a645580d-ea76-4de2-a1b0-874c27dcb327', '96db2ff4-c473-42aa-ad45-29091de043c0']) {
  const p = await db.um('pecas', { id })
  const { id: _i, criado_em: _c, atualizado_em: _a, campanha_id: _k, wamid_envio: _w, ...resto } = p
  const nova = await db.insere('pecas', { ...resto, status: 'aprovada', campanha_id: null, titulo: p.titulo + ' · teste' })
  ids.push(nova.id ?? nova[0]?.id); console.log('peça', p.titulo, '->', ids.at(-1))
}
const r = await (await fetch(API, { method: 'POST', headers: H, body: JSON.stringify({ acao: 'criar_campanha', negocio_id: NEG, peca_ids: ids, verba_dia: 10, raio_km: 20, objetivo: 'vendas' }) })).json()
console.log(JSON.stringify(r).slice(0, 1500))
