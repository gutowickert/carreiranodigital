// 15/12: quais anúncios do Zart estão ativos hoje e quanto gastaram (API da operação)
import fs from 'node:fs'
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
for (const [nome, id] of [['principal', '787f4a62-0716-4bdf-9277-a604ab6f60bf'], ['teste Rodrigo', '06aa79fc-0888-4e04-bf90-c0a6cab9c2ac']]) {
  const r = await (await fetch(`https://www.carreiranodigital.com/api/maia/operacao?acao=metricas_campanha&campanha_id=${id}&periodo=hoje&forcar=1`, { headers: { 'x-senha': process.env.MAIA_PAINEL_SENHA } })).json()
  console.log('==', nome, JSON.stringify(r).slice(0, 2500))
}
