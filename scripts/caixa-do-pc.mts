// 10/12: roda no PC do Guto (Agendador de Tarefas do Windows, de hora em hora). A Caixa recusa servidor de nuvem (403), mas responde
// daqui. Busca os concursos direto na Caixa e guarda em sistema/caixa-concursos.json no armazenamento da Maia; os stories e o
// atendimento da lotérica usam essa cópia quando a Caixa recusa (lib/maia/stories.ts, concursosCaixa).
// Uso: npx tsx scripts/caixa-do-pc.mts
process.chdir(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
process.loadEnvFile('.env.local')
const { concursosCaixa, CAIXA_PC, ultimaFalhaCaixa } = await import('../lib/maia/stories')
const { maiaDb: db } = await import('../lib/maia/db')
const concursos = await concursosCaixa({ direto: true })
if (concursos.length < 5) { console.log('Caixa respondeu só', concursos.length, 'jogo(s); não guardei.', ultimaFalhaCaixa); process.exit(1) }
await db.sobe(CAIXA_PC, Buffer.from(JSON.stringify({ em: new Date().toISOString(), concursos })), 'application/json')
console.log(new Date().toLocaleString('pt-BR'), 'guardei', concursos.length, 'jogos:', concursos.map(c => `${c.nome} ${c.numeroProximo} ${c.dataProximoConcurso} R$ ${c.valorEstimadoProximoConcurso}`).join(' | '))
// 16/12 (stories-por-jogo.ts, Resolve): Super Sete, Federal e Loteca também, numa cópia separada (a nuvem leva 403 da Caixa)
try {
  const { concursosExtras, EXTRAS_PC } = await import('../lib/maia/stories-por-jogo')
  const ex = await concursosExtras({ direto: true })
  if (ex.length) { await db.sobe(EXTRAS_PC, Buffer.from(JSON.stringify({ em: new Date().toISOString(), concursos: ex })), 'application/json'); console.log('extras:', ex.map(c => c.nome + ' ' + c.numero).join(' | ')) }
} catch (e: any) { console.log('extras falhou:', e?.message || e) }
