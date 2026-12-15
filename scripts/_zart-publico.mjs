// 15/12: onde estão apontadas as campanhas do Zart (só leitura) e, com "muda <campanha> <km>", troca o raio
import fs from 'node:fs'
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const H = { 'x-senha': process.env.MAIA_PAINEL_SENHA, 'content-type': 'application/json' }
const CAMPS = { principal: '787f4a62-0716-4bdf-9277-a604ab6f60bf', teste: '06aa79fc-0888-4e04-bf90-c0a6cab9c2ac', explica: '3497ce5d-1ea5-4031-a2de-5a50fbff5abd' }
if (process.argv[2] === 'muda') { const r = await (await fetch('https://www.carreiranodigital.com/api/maia/operacao', { method: 'POST', headers: H, body: JSON.stringify({ acao: 'mudar_raio', campanha_id: CAMPS[process.argv[3]], raio_km: Number(process.argv[4]) }) })).json(); console.log('MUDOU', process.argv[3], JSON.stringify(r)) }
for (const [n, id] of Object.entries(CAMPS)) { const r = await (await fetch(`https://www.carreiranodigital.com/api/maia/operacao?acao=publico_campanha&campanha_id=${id}`, { headers: H })).json(); console.log(n, JSON.stringify(r)) }
