// 13/12: cria a campanha de teste dos vídeos do Rodrigo (pausada) com as peças copiadas
import fs from 'node:fs'
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const r = await (await fetch('https://www.carreiranodigital.com/api/maia/operacao', { method: 'POST', headers: { 'x-senha': process.env.MAIA_PAINEL_SENHA, 'content-type': 'application/json' },
  body: JSON.stringify({ acao: 'criar_campanha', negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6', peca_ids: ['76fa446e-d622-416e-9c60-999dadc43561', '16f80ccc-e070-476f-8466-01ce3ea895db'], verba_dia: 10, raio_km: 20, objetivo: 'vendas' }) })).json()
console.log(JSON.stringify(r).slice(0, 2000))
