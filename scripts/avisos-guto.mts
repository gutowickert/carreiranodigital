// Liga/desliga TODOS os avisos da Maia no WhatsApp do Guto. npx tsx scripts/avisos-guto.mts [ligar|desligar|ver|guardados]
import fs from 'node:fs'
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const { oitoDb: db } = await import('../lib/oito/db')
const q = process.argv[2] || 'ver', chave = 'avisos_guto'
if (q === 'ligar' || q === 'desligar') {
  const valor = { ligado: q === 'ligar', em: new Date().toISOString() }
  if (await db.um('estado', { chave })) await db.atualiza('estado', { chave }, { valor }); else await db.insere('estado', { chave, valor })
}
if (q === 'guardados') {
  const { maiaDb } = await import('../lib/maia/db')
  for (const e of await maiaDb.lista('eventos', { tipo: 'aviso_guto_guardado' }, { ordem: 'criado_em', desc: true, limite: 40 })) console.log(e.criado_em, '|', e.detalhe?.titulo, '|', String(e.detalhe?.texto || '').replace(/\s+/g, ' ').slice(0, 200))
}
console.log('avisos do Guto:', JSON.stringify((await db.um('estado', { chave }))?.valor ?? 'sem chave (ligado)'))
