// Maia: testa a conversa do DONO da vitrine (Mansinho) no computador, sem mandar nada pro WhatsApp de verdade (03/12).
// MAIA_TESTE_LOCAL=1: a conversa do dono vira a simulada 5500000000001 (canal.ts) e o que a Maia "manda" fica só gravado.
//   npx tsx --env-file=C:/carreiranodigital/.env.local scripts/maia-vitrine-teste.mts "como foram as vendas da semana?" "manda o relatório"
// Sem pedidos: roda a bateria padrão. A saída (pergunta, respostas, ferramentas) vai também pra scripts/_vitrine-teste.json
import fs from 'node:fs'
process.env.MAIA_TESTE_LOCAL = '1'
process.env.MAIA_SEM_AVISO = '1'
if (!process.env.MAIA_CONECTAR_SEGREDO && !process.env.MAIA_PAINEL_DONO_SEGREDO) process.env.MAIA_PAINEL_DONO_SEGREDO = 'so-pro-teste-local'   // o link sai, mas só abre com o segredo do servidor
const { maiaDb: db } = await import('../lib/maia/db')
const { comoDono } = await import('../lib/maia/simula')
const neg = (await db.lista('negocios')).find(n => n.contexto?.demo?.vitrine === 'mansinho')
if (!neg) throw new Error('rode antes scripts/maia-vitrine-mansinho.mts')
const PADRAO = ['como foram as vendas da semana?', 'manda o relatório', 'quantos clientes sumiram?', 'o que tu farias com mais R$ 10 por dia?', 'me manda o link do painel']
const pedidos = process.argv.slice(2).length ? process.argv.slice(2) : PADRAO
const saida: any[] = []
for (const texto of pedidos) {
  const t0 = Date.now()
  const r: any = await comoDono(neg.id, { texto })
  const resp = r?.respondeu
  console.log(`\n>>> ${texto}  (${Math.round((Date.now() - t0) / 1000)} s)`)
  for (const m of resp?.mensagens || []) console.log('MAIA: ' + m.replace(/\n/g, '\n      '))
  if (resp?.ferramentas?.length) console.log('  [ferramentas: ' + resp.ferramentas.join(', ') + ']')
  saida.push({ pedido: texto, respostas: resp?.mensagens || [], ferramentas: resp?.ferramentas || [], em: new Date().toISOString() })
}
const arq = 'scripts/_vitrine-teste.json'
const antes = fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, 'utf8')) : []
fs.writeFileSync(arq, JSON.stringify([...antes, ...saida], null, 1))
