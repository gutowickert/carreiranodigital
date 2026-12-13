// 13/12: testes das correções de horário, escolha e anúncio (Zart e Resolve), só leitura
import { maiaDb as db } from '../lib/maia/db'
import { pedidoDeVer, momentoDaLoterica, prazoDaLoterica, lotericaAberta } from '../lib/maia/boloes'
const negs = (await db.lista('negocios', {}, { limite: 200 })).filter((n: any) => /loter/i.test(n.nicho || '') || /Zart|Resolve/.test(n.nome || ''))
const T = (s: string) => new Date(s)
for (const n of negs) {
  console.log('\n==', n.nome, '| horario:', n.contexto?.horario)
  for (const t of ['2026-12-12T07:16:00-03:00', '2026-12-12T10:00:00-03:00', '2026-12-12T13:00:00-03:00', '2026-12-13T09:33:00-03:00', '2026-12-14T19:00:00-03:00', '2026-12-15T08:00:00-03:00'])
    console.log(t.slice(0, 16), lotericaAberta(n, T(t)) ? 'ABERTA' : 'fechada', '| prazo:', prazoDaLoterica(n, T(t)), '|', momentoDaLoterica(n, T(t)).slice(0, 170))
}
const MAIS = 'Tenho mais opções, quer ver? Se gostou de alguma dessas, me diz qual que eu já separo a tua cota.'
for (const [t, a] of [['(respondendo a: (imagem) Mega da Virada: Mega da Virada 8 jogos de 8 números R$ 40) Quero este', MAIS], ['quero', MAIS], ['sim', MAIS], ['Quero esse de 40', MAIS], ['Essas do anúncio', ''], ['Demais dezenas', ''], ['tem maiores?', ''], ['(respondendo a: (imagem) x) tem maiores?', MAIS], ['oi', MAIS]])
  console.log(JSON.stringify(t).padEnd(70), '->', pedidoDeVer(t, a))
