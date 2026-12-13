// 12/12: teste da camada de ramo (ramo.ts): lotéricas idênticas ao que rodava; advocacia com o perfil novo. Só leitura.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const novo = await jiti.import(path.join(RAIZ, 'lib/maia/atendente.ts'))
const velho = fs.existsSync(path.join(RAIZ, 'lib/maia/_atendente_head.ts')) ? await jiti.import(path.join(RAIZ, 'lib/maia/_atendente_head.ts')) : null
const R = await jiti.import(path.join(RAIZ, 'lib/maia/ramo.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
let ok = 0, erro = 0; const conf = (nome, c) => { c ? ok++ : erro++; console.log((c ? 'ok   ' : 'ERRO ') + nome) }
const ns = await db.lista('negocios')
const zart = ns.find(n => /zart/i.test(n.nome)), resolve = ns.find(n => /resolve/i.test(n.nome)), fach = ns.find(n => /fachini/i.test(n.nome))
for (const n of [zart, resolve]) {
  conf(`${n.nome}: ramo loterica`, R.ramoDo(n) === 'loterica')
  conf(`${n.nome}: vende bolão`, B.vendeBolao(n) === true)
  if (velho) conf(`${n.nome}: instruções do atendimento IDÊNTICAS às de antes`, velho._regrasDoAtendimento(n) === novo._regrasDoAtendimento(n))
}
const frases = ['Confere meu bolao', 'quero falar com uma pessoa', 'o produto veio errado, que absurdo', 'quero meu dinheiro de volta', 'apaga meus dados', 'meu salário atrasou 3 meses', 'quero reclamar meus direitos', 'tem bolão da mega?', 'ganhei alguma coisa?']
for (const f of frases) conf(`lotérica igual ao antigo: "${f}"`, novo.gatilhoHumano(f, zart) === (velho ? velho.gatilhoHumano(f) : novo.gatilhoHumano(f)))
const neg = { ...fach, contexto: { ...fach.contexto, ramo: 'advocacia' } }
conf('Fachini: ramo advocacia (pelo nicho)', R.ramoDo(fach) === 'advocacia')
conf('Fachini: não vende bolão', B.vendeBolao(neg) === false)
conf('advocacia: "meu salário atrasou" NÃO passa', novo.gatilhoHumano('meu salário atrasou 3 meses, que absurdo', neg) === null)
conf('advocacia: "quero reclamar meus direitos" NÃO passa', novo.gatilhoHumano('quero reclamar meus direitos', neg) === null)
conf('advocacia: "quero falar com uma pessoa" passa', !!novo.gatilhoHumano('quero falar com uma pessoa', neg))
conf('advocacia: "apaga meus dados" passa', !!novo.gatilhoHumano('apaga meus dados', neg))
conf('advocacia: "processo" sozinho não é motivo de passagem', novo.motivoDePassagem('a pessoa quer entrar com o processo', neg) === false)
conf('lotérica: "processo" continua motivo de passagem', novo.motivoDePassagem('a pessoa quer entrar com o processo', zart) === true)
conf('advocacia: "vai te chamar" conta como passou', novo.respostaPassou('Pronto! A Dra. Natália já está com o seu caso e vai te chamar amanhã de manhã.', false, neg) === true)
conf('lotérica: "vai te chamar" igual ao antigo', novo.respostaPassou('A equipe vai te chamar.', false, zart) === (velho ? velho.respostaPassou('A equipe vai te chamar.', false) : false))
const p = novo._regrasDoAtendimento(neg)
conf('advocacia: instruções têm as regras da OAB', /CUIDADOS DA OAB/.test(p) && /gratuito/.test(p))
conf('advocacia: instruções sem o jeito de loja (endereço de entrega)', !/endereço de entrega/.test(p))
// quando a advogada chama
const d = (s) => new Date(s)
conf('quandoChama: quarta 10h → hoje', R.quandoChama(neg, d('2026-12-16T13:00:00Z')) === 'hoje')
conf('quandoChama: quarta 23h → amanhã de manhã', R.quandoChama(neg, d('2026-12-17T02:00:00Z')) === 'amanhã de manhã')
conf('quandoChama: domingo 23h → amanhã de manhã (segunda)', R.quandoChama(neg, d('2026-12-14T02:00:00Z')) === 'amanhã de manhã')
conf('quandoChama: sábado 15h → na segunda de manhã', R.quandoChama(neg, d('2026-12-12T18:00:00Z')) === 'na segunda de manhã')
conf('quandoChama: sexta 18h → na segunda de manhã', R.quandoChama(neg, d('2026-12-18T21:00:00Z')) === 'na segunda de manhã')
console.log(`\n${ok} ok, ${erro} erro`)
process.exit(erro ? 1 : 0)
