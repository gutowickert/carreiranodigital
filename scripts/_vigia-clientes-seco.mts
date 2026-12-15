// Vigia dos primeiros dias (15/12): rodada SECA no computador (não manda nada, não grava). Os anúncios só dão pra ler no servidor
// (o token da Meta mora lá): aqui eles aparecem como "não consegui ler a conta". Uso: npx tsx scripts/_vigia-clientes-seco.mts
import fs from 'node:fs'
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
process.env.MAIA_SEM_AVISO = '1'
const { rodaVigia } = await import('../lib/maia/vigia-clientes')
const r: any = await rodaVigia({ seco: true, forcar: true, teste: process.argv.includes('--teste') })
console.log(JSON.stringify({ problemas: r.problemas, avisos: r.avisos, resumo: r.resumo, retratos: r.retratos }, null, 1))
