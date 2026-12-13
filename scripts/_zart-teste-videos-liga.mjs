// 13/12: liga a campanha de teste dos vídeos do Rodrigo e pausa os mesmos 2 vídeos na campanha principal (pela fila de ordens)
import fs from 'node:fs'
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const post = async b => (await fetch('https://www.carreiranodigital.com/api/maia/operacao', { method: 'POST', headers: { 'x-senha': process.env.MAIA_PAINEL_SENHA, 'content-type': 'application/json' }, body: JSON.stringify(b) })).json()
console.log('liga:', JSON.stringify(await post({ acao: 'ativar_campanha', campanha_id: '06aa79fc-0888-4e04-bf90-c0a6cab9c2ac' })).slice(0, 400))
for (const [ad, nome] of [['120251593635760484', 'Rodrigo · cota oficial + como comprar + Virada'], ['120251593629830484', 'Rodrigo · R$ 1 bilhão · bolões de 15 e 20 números']])
  console.log('pausa:', JSON.stringify(await post({ acao: 'ordem_anuncio', negocio_id: NEG, ad_id: ad, status: 'PAUSED', nome, motivo: 'foi pra campanha de teste própria (13/12, Guto)' })).slice(0, 200))
