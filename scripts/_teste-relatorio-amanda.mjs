// 14/12: testes das correções do relatório da Amanda (Zart). Roda em banco LOCAL (MAIA_LOCAL=1, pasta própria): nada sai pro WhatsApp
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const PASTA = '.maia-teste-amanda'; fs.rmSync(PASTA, { recursive: true, force: true })
Object.assign(process.env, { MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: PASTA, MAIA_TESTE_LOCAL: '1', MAIA_SEM_AVISO: '1' })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const A = await jiti.import(path.join(RAIZ, 'lib/maia/atendente.ts'))
const S = await jiti.import(path.join(RAIZ, 'lib/maia/stories.ts'))
let ok = 0, n = 0
const t = (nome, cond, extra = '') => { n++; if (cond) ok++; console.log(cond ? 'OK  ' : 'ERRO', nome, extra) }

// 1) mostrar todos: a chave
t('mostraTodos ligado', B.mostraTodos({ meta: { boloes: { mostrar_todos: true } } }) === true)
t('mostraTodos desligado (Resolve)', B.mostraTodos({ meta: {} }) === false)
// 2) a frase de mais opções cita os maiores
const f = tit => ({ caminho: 'x', titulo: tit, preco: 1, arte: true })
const frase = B.textoMaisOpcoes([f('Mega da Virada 12 números R$ 159,23'), f('Mega da Virada 15 números R$ 405,40'), f('Mega da Virada 16 números R$ 648,64'), f('Mega da Virada 20 números R$ 3139,56'), f('Mega da Virada 20 números R$ 3139,56')])
t('frase com os maiores', frase.startsWith('Tenho mais opções, de 12, 15, 16 e 20 números. Quer ver?'), JSON.stringify(frase))
t('frase sem números cai na de antes', B.textoMaisOpcoes([f('Bolão especial')]) === B.MAIS_OPCOES)
// 3) o "sim" depois da frase nova ainda puxa as outras fotos
t('"sim" depois da frase nova = mais', B.pedidoDeVer('sim', frase) === 'mais')
t('"sim" depois da frase antiga = mais', B.pedidoDeVer('quero ver', B.MAIS_OPCOES) === 'mais')
// 4) dúvida da Maia
t('dúvida: "Tu quer dizer qual delas?"', A.ehDuvidaDaMaia('Oi! Tu quer dizer qual delas? As do anúncio eu não consigo ver daqui'))
t('dúvida: "Não entendi, me explica melhor"', A.ehDuvidaDaMaia('Não entendi, me explica melhor?'))
t('não é dúvida: resposta normal', !A.ehDuvidaDaMaia('A cota é R$ 40. São 8 jogos de 8 números.'))

// 5) corrigir bolão (com a IA de verdade, no banco local)
const neg = await db.insere('negocios', { nome: 'Lotérica Teste', nicho: 'lotérica', status: 'ativo', dono_whatsapp: '5500000000001', meta: { stories: { ligado: true } }, contexto: {} })
await db.evento('boloes_do_dia', neg.id, { data: B.hojeBR(), itens: [
  { jogo: 'Lotofácil', concurso: '3852', jogos: 7, numeros_por_jogo: 17, cotas: 15, preco_cota: 35.26 },
  { jogo: 'Quina', jogos: 1, numeros_por_jogo: 8, cotas: 20, preco_cota: 25.19 }], fonte: 'teste', por: 'teste' })
const r = await B.corrigeBolao(neg, 'a lotofácil é de 16 números, não de 17', '', 'teste')
const depois = (await B.boloesDeHoje(neg)).itens
t('corrigiu a Lotofácil pra 16', depois[0].numeros_por_jogo === 16 && depois[0].preco_cota === 35.26 && depois[0].jogos === 7, r?.resposta)
t('não mexeu na Quina', depois[1].numeros_por_jogo === 8)
const r2 = await B.corrigeBolao(neg, 'a quina de 25,19 na verdade tem 30 cotas', '', 'teste')
const d2 = (await B.boloesDeHoje(neg)).itens
t('corrigiu as cotas da Quina', d2[1].cotas === 30 && d2[0].numeros_por_jogo === 16 && /30 cotas/.test(r2?.resposta), r2?.resposta)

// 5b) esgotado com dois iguais (Zart 14/12): o já esgotado não conta; "pra ninguém" tira todos os iguais
await db.evento('boloes_virada', neg.id, { itens: [
  { jogo: 'Mega da Virada', jogos: 1, numeros_por_jogo: 15, preco_cota: 405.4, cotas: 100, foto: 'a.jpg', esgotado: true },
  { jogo: 'Mega da Virada', jogos: 1, numeros_por_jogo: 15, preco_cota: 405.4, cotas: 100, foto: 'b.jpg' },
  { jogo: 'Mega da Virada', jogos: 1, numeros_por_jogo: 16, preco_cota: 648.64, cotas: 100, foto: 'c.jpg' }], fonte: 'teste', por: 'teste' })
const re = await B.marcaEsgotados(neg, 'não é pra oferecer o de 15 pra ninguém', '', 'teste')
const vv = await B.boloesVirada(neg)
t('os dois de 15 esgotados, o de 16 segue', vv[0].esgotado && vv[1].esgotado && !vv[2].esgotado, re?.resposta)

// 6) stories: com jogo faltando, espera às 8h, 9h, 10h e às 11h desiste (uma vez), sem postar pela metade
process.env.MAIA_TESTE_CAIXA_SO = 'megasena,timemania'
const hora = h => new Date(`${B.hojeBR()}T${String(h + 3).padStart(2, '0')}:05:00Z`)
const orig = S.concursosCaixa
const r8 = await S.rotinaStories(hora(8)); const r9 = await S.rotinaStories(hora(9)); const r11 = await S.rotinaStories(hora(11)); const r11b = await S.rotinaStories(hora(11))
const meu = x => (x || []).find(y => y.negocio === neg.id)
console.log('   8h:', JSON.stringify(meu(r8)), '9h:', JSON.stringify(meu(r9)), '11h:', JSON.stringify(meu(r11)), '11h de novo:', JSON.stringify(meu(r11b)))
const lotes = await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' })
const caixaCompleta = false
if (caixaCompleta) t('Caixa respondeu tudo daqui: o fluxo normal posta (não dá pra testar a espera agora)', true)
else {
  t('8h com jogo faltando: espera', meu(r8)?.esperando === true)
  t('9h ainda espera', meu(r9)?.esperando === true)
  t('11h desiste e avisa', meu(r11)?.desistiu === true)
  t('11h não repete o aviso', !meu(r11b))
  t('nenhum story pela metade', lotes.length === 0)
  const msgs = (await db.lista('msgs', {})).filter(m => /não postei os stories/.test(m.texto || ''))
  t('a operação recebeu o aviso 1 vez', msgs.length === 1, msgs[0]?.texto)
}
console.log(`\n${ok}/${n}`)
fs.rmSync(PASTA, { recursive: true, force: true })
