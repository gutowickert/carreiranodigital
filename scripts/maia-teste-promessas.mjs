// Maia · 23/12 (Deck 645 e 646): teste da promessa sem retorno e da retomada que não sai pra quem espera resposta nossa
// (lib/maia/promessas.ts). Só as decisões (sem banco, sem IA, sem internet), com os casos reais das conversas de 22/12.
// Uso: node scripts/maia-teste-promessas.mjs
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
Object.assign(process.env, { MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: '.maia-teste/promessas', MAIA_SEM_AVISO: '1', ANTHROPIC_API_KEY: 'teste' })
delete process.env.VERCEL
globalThis.fetch = async (u) => { throw new Error('o teste não deixa sair pra ' + String(u).slice(0, 60)) }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const P = await jiti.import(path.join(RAIZ, 'lib/maia/promessas.ts'))

let ok = 0, falha = 0
const confere = (nome, cond, extra = '') => { if (cond) { ok++; console.log('  ✔', nome) } else { falha++; console.log('  ✘', nome, extra) } }
const H = 3600e3
const T0 = Date.parse('2026-12-22T13:00:00Z')            // terça, 10h de Brasília
const em = (min) => new Date(T0 + min * 60e3).toISOString()
let n = 0
const msg = (autor, texto, min, extra = {}) => ({ id: 'm' + (++n), conversa_id: 'c1', autor, texto, tipo: 'texto', criado_em: em(min), ...extra })
const ev = (tipo, min, detalhe = {}) => ({ id: 'e' + (++n), tipo, criado_em: em(min), detalhe })

console.log('1) O que é promessa')
confere('equipe: "já te passo o valor" é promessa (retorno)', P.promessaDe('Já te passo o valor', 'dono') === 'retorno')
confere('equipe: "vou ver com o Anderson" é promessa', P.promessaDe('Vou ver com o Anderson e te falo', 'dono') === 'retorno')
confere('equipe: "te envio o orçamento amanhã" é orçamento/horário', P.promessaDe('Te envio o orçamento amanhã cedo', 'dono') === 'orcamento_horario')
confere('equipe: "segue o orçamento" já cumpriu (não é promessa)', P.promessaDe('Segue o orçamento que te falei', 'dono') === null)
confere('equipe: "bom dia, tudo bem?" não é promessa', P.promessaDe('Bom dia, tudo bem?', 'dono') === null)
confere('Maia: "Isso eu confirmo com a equipe" é promessa (depende de gente)', P.promessaDe('Isso eu confirmo com a equipe e já te digo se dá pra fazer.', 'maia') === 'retorno')
confere('Maia: "Te volto com a resposta amanhã até as 10h" é promessa', P.promessaDe('Te volto com a resposta amanhã até as 10h, tá?', 'maia') === 'retorno')
confere('Maia: "o advogado vai te ligar" é promessa', P.promessaDe('O advogado vai te ligar ainda hoje.', 'maia') === 'retorno')
confere('Maia: "Vou te enviar nossas opções" (ela cumpre na hora) NÃO é promessa', P.promessaDe('Vou te enviar nossas opções de bolões da Mega da Virada.', 'maia') === null)
confere('Maia: "Gostou de algum? Me diz qual" não é promessa', P.promessaDe('Gostou de algum? Me diz qual que eu já separo a tua cota.', 'maia') === null)

console.log('2) O prazo')
confere('retorno simples: 2 h', Date.parse(new Date(P.prazoDaPromessa('já te passo', 'retorno', T0)).toISOString()) === T0 + 2 * H)
confere('orçamento: 1 dia útil (terça 10h → quarta 10h)', P.prazoDaPromessa('te mando o orçamento', 'orcamento_horario', T0) === T0 + 24 * H)
const sab = Date.parse('2026-12-26T13:00:00Z')
confere('orçamento no sábado: pula o domingo (→ segunda)', P.prazoDaPromessa('te mando o orçamento', 'orcamento_horario', sab) === sab + 48 * H)
confere('"amanhã até as 10h" (sábado 13h43 → domingo 10h, a hora escrita)', new Date(P.prazoDaPromessa('Te volto com a resposta amanhã até as 10h', 'retorno', Date.parse('2026-12-20T16:45:31Z'))).toISOString() === '2026-12-21T13:00:00.000Z')
confere('"hoje até as 17h" → 17h de hoje', new Date(P.prazoDaPromessa('te retorno hoje até as 17h', 'retorno', T0)).toISOString() === '2026-12-22T20:00:00.000Z')

console.log('3) Quando a promessa fecha')
let ms = [msg('cliente', 'Quanto fica 10 placas 2x1?', 0), msg('dono', 'Já te passo o valor', 5)]
confere('equipe prometeu e não voltou: aberta', P.promessasAbertas(ms, [], { agora: T0 + 3 * H }).length === 1)
confere('equipe só mandou "ok": continua aberta', P.promessasAbertas([...ms, msg('dono', 'ok', 20)], [], { agora: T0 + 3 * H }).length === 1)
confere('equipe mandou o valor: fechou', P.promessasAbertas([...ms, msg('dono', 'Fica R$ 480 as 10 placas', 40)], [], { agora: T0 + 3 * H }).length === 0)
confere('a Maia escrever depois NÃO fecha a promessa da equipe', P.promessasAbertas([...ms, msg('maia', 'Oi! Só passando pra saber se ficou alguma coisa', 60)], [], { agora: T0 + 3 * H }).length === 1)
confere('contato virou ganho: fechou', P.promessasAbertas(ms, [ev('ganho', 30)], { agora: T0 + 3 * H }).length === 0)
const mPerg = msg('maia', 'Isso eu confirmo com a equipe e já te digo.', 0)
confere('promessa da Maia que virou pergunta pro dono: fica com o caminho da pergunta (não duplica)', P.promessasAbertas([mPerg], [ev('pergunta_cliente', 0, { pergunta: 'tem de 9?' })], { agora: T0 + 3 * H }).length === 0)
confere('promessa da Maia em conversa passada pro dono (modo humano): não duplica', P.promessasAbertas([msg('maia', 'O advogado vai te ligar ainda hoje.', 0)], [], { agora: T0 + 3 * H, conversa: { modo: 'humano' } }).length === 0)
confere('promessa da Maia sem pergunta: aberta', P.promessasAbertas([msg('maia', 'O advogado vai te ligar ainda hoje.', 0)], [], { agora: T0 + 3 * H }).length === 1)

console.log('4) A retomada (casos de 22/12)')
// Resolve · Ueliton: pergunta respondida pela equipe ("Dá sim!") e a retomada disse que ainda ia confirmar
n = 0
const uel = [
  msg('cliente', '(áudio) vou fazer um bolão de 15 pessoas, 9 números, tem como fazer 15 cotas?', 0),
  msg('maia', 'Bah, de 9 números eu não tenho aqui. Isso eu confirmo com a equipe e já te digo se dá pra fazer.', 1),
  msg('maia', 'Te volto com a resposta amanhã até as 10h, tá?', 1),
  msg('cliente', 'Obrigado', 3),
  msg('maia', 'Imagina! Boa sorte, e qualquer coisa é só chamar aqui.', 4),
  msg('maia', 'Dá sim! Dá pra fazer o bolão de 9 números com 15 cotas. Me diz como tu queres o jogo que a gente acerta os detalhes por aqui.', 1060),
]
const uelEvs = [ev('pergunta_cliente', 1, { pergunta: 'bolão de 9 números com 15 cotas?' }), ev('pergunta_respondida', 1060, { mensagem: 'Dá sim! Dá pra fazer o bolão de 9 números com 15 cotas.' })]
const dU = P.decideRetomada({ msgs: uel, evs: uelEvs, agora: T0 + 20 * H })
confere('Ueliton: pode retomar (a pergunta foi respondida)', dU.manda === true, JSON.stringify(dU))
confere('Ueliton: a resposta da equipe vai como palavra final', dU.manda && /D[aá] sim/.test(dU.palavraFinal || ''))
confere('Ueliton: o texto real da retomada ("Esse de 9 eu ainda confirmo com a equipe") é barrado', P.contradizRespondida('Tu tinha falado de fazer o bolão com 15 pessoas, de 9 números. Esse de 9 eu ainda confirmo com a equipe. Enquanto isso, o de 11 números tem 60 cotas.'))
confere('Ueliton: um texto que segue a resposta passa', !P.contradizRespondida('Oi, Ueliton! Já dá pra fazer o bolão de 9 números com 15 cotas. Quer que eu monte o jogo de vocês?'))
// Resolve · Nilsa: pergunta de 11/12 sem resposta e 3 retomadas
const dN = P.decideRetomada({ msgs: [msg('cliente', '(áudio) Oi, bom dia. O que você tem de bolão?', 0)], evs: [ev('pergunta_cliente', 0, { pergunta: 'O que você tem de bolão?' })], agora: T0 + 9 * H })
confere('Nilsa: pergunta sem resposta → não manda, espera e avisa a equipe', dN.manda === false && dN.acao === 'esperar' && /pergunta/.test(dN.aviso || ''), JSON.stringify(dN))
// Resolve · Maria Madalena / Zart · GP: comprovante esperando conferência
const dC = P.decideRetomada({ msgs: [], evs: [ev('pergunta_cliente', 0, { pergunta: 'mandou um comprovante de pagamento de R$ 34,00: confere se caiu', comprovante: true })], agora: T0 + 20 * H })
confere('comprovante esperando conferência → não manda (já pagou)', dC.manda === false && /comprovante/.test(dC.motivo))
confere('comprovante conferido (virou venda) → cancela a retomada', (() => { const d = P.decideRetomada({ msgs: [], evs: [ev('pergunta_cliente', 0, { comprovante: true }), ev('ganho', 30)], agora: T0 + 20 * H }); return d.manda === false && d.acao === 'cancelar' })())
// promessa da equipe aberta
const dP = P.decideRetomada({ msgs: [msg('cliente', 'Qual o valor das 10 placas?', 0), msg('dono', 'Vou ver com o Anderson e já te passo', 3)], evs: [], agora: T0 + 26 * H })
confere('promessa da equipe sem retorno → não manda, espera e avisa', dP.manda === false && dP.acao === 'esperar' && /prometeu/.test(dP.aviso || ''), JSON.stringify(dP))
// disse não
const dNao = P.decideRetomada({ msgs: [msg('maia', 'Quer que eu separe uma cota?', 0), msg('cliente', 'Não quero, obrigado', 2), msg('maia', 'Tudo bem! Qualquer coisa é só chamar.', 3)], evs: [], agora: T0 + 26 * H })
confere('"Não quero, obrigado" → cancela as próximas', dNao.manda === false && dNao.acao === 'cancelar')
confere('"Agora não" (Fachini, Márcia) → cancela', P.disseNao('Agora não'))
confere('"Não quero o de 11, quero o de 12" NÃO é não', !P.disseNao('Não quero o de 11, quero o de 12'))
confere('"não tenho interesse" → é não', P.disseNao('não tenho interesse'))
// parada de verdade
const dOk = P.decideRetomada({ msgs: [msg('cliente', 'Quanto é a cota da Mega?', 0), msg('maia', 'A cota sai R$ 25. Quer que eu separe a tua?', 1)], evs: [], agora: T0 + 26 * H })
confere('parada de verdade (a bola está com o cliente) → manda', dOk.manda === true)

console.log(`\n${ok} ok, ${falha} falha(s)`)
process.exit(falha ? 1 : 0)
