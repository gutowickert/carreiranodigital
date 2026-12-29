// Quem cai no Valezão e quem segue na escola (nada sai pra Meta: telefones 55000 e banco local).
// Uso: node scripts/valezao-entrada-teste.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
fs.rmSync(path.join(RAIZ, '.oito-local'), { recursive: true, force: true })
Object.assign(process.env, { OITO_LOCAL: '1', MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: '.maia-teste/valezao', MAIA_SEM_AVISO: '1', MAIA_VENDEDORA_LIGADA: '1', MAIA_FONES_EQUIPE: '55000999999' })
process.chdir(RAIZ)
globalThis.__valezaoEmpresas = { fones: ['5500077777777'], nomes: ['Grilu', 'Mercado Agostini', 'IUNA'] }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const { oitoDb: db } = await jiti.import(path.join(RAIZ, 'lib/oito/db.ts')), { atendeConversa } = await jiti.import(path.join(RAIZ, 'lib/oito/vendedor.ts')), { entradaValezao, RESPOSTA_ENTRADA } = await jiti.import(path.join(RAIZ, 'lib/valezao/entrada.ts'))
const C = t => ['cliente', t], IA = t => ['ia', t]
const CENAS = [ // [nome da cena, vai pro jogo?, mensagens, campos da conversa]
  ['Grilu, como aconteceu', true, [C('Fabrício da Grilu aqui')]],
  ['fala do Valezão, sem acento', true, [C('oi'), C('quero por minha loja no VALEZAO')]],
  ['conversa antiga da escola que agora fala do jogo', true, [C('oi'), IA('Oi, sou a Maia'), C('quero entrar no Valezão')]],
  ['jogo do Vale', true, [C('Vim pelo jogo do vale')]],
  ['telefone de empresa do jogo', true, [C('bom dia')], { telefone: '5500077777777' }],
  ['nome com acento no fim da frase', true, [C('Aqui é do mercado agostini!')]],
  ['lotérica interessada', false, [C('Oi, tenho uma lotérica e quero anunciar os jogos do bolão')]],
  ['lead do anúncio #MAIA2027', false, [C('Oi! Quero contratar a Maia #MAIA2027')]],
  ['lead #MAIA2027 que cita o jogo', false, [C('#MAIA2027'), IA('Oi'), C('vocês que fizeram o Valezão?')]],
  ['veio de anúncio (referral)', false, [C('Fabrício da Grilu aqui')], { rascunho: { referral: { source_id: '1' } } }],
  ['nome curto demais não vale', false, [C('meu nome é Iuna')]],
  ['pedaço de palavra não vale', false, [C('agrilusa e valeza')]],
  ['falou do jogo antes, já respondido', false, [C('Valezão é bom'), IA('Oi'), C('quanto custa a Maia?')]],
  ['número do time', false, [C('testando Valezão')], { telefone: '55000999999' }],
  ['já com uma pessoa', false, [C('Valezão')], { modo: 'humano' }],
  ['pediu pra sair', false, [C('Valezão')], { optout: true }],
  ['só foto, sem texto', false, [C('')]],
]
let i = 0, ruim = 0
for (const [nome, vai, msgs, campos = {}] of CENAS) {
  const cv = await db.insere('wa_conversas', { telefone: '55000' + (8000000 + ++i), nome: 'Teste', fase: 'maia', modo: 'ia', simulado: true, ia_respostas: 0, rascunho: {}, ...campos })
  let s = 0; for (const [autor, texto] of msgs) await db.insere('wa_msgs', { conversa_id: cv.id, autor, tipo: 'text', texto, criado_em: new Date(Date.now() - 60000 + 1000 * s++).toISOString() })
  const antes = JSON.stringify(await db.um('wa_conversas', { id: cv.id }))
  if (vai) { await atendeConversa(cv.id); await atendeConversa(cv.id) } else await entradaValezao(cv.id)
  const d = await db.um('wa_conversas', { id: cv.id }), nossas = (await db.lista('wa_msgs', { conversa_id: cv.id })).filter(m => m.texto === RESPOSTA_ENTRADA).length
  const ok = vai ? d.modo === 'humano' && !!d.rascunho.valezao && nossas === 1 : JSON.stringify(d) === antes && nossas === 0
  if (!ok) ruim++
  console.log(ok ? 'certo ' : 'ERRADO', vai ? '-> jogo  ' : '-> escola', nome, vai ? '| ' + d.rascunho?.valezao?.empresa + ' | ' + d.rascunho?.valezao?.pedido : '')
}
console.log(ruim ? ruim + ' ERRADO(S)' : 'tudo certo'); process.exit(ruim ? 1 : 0)
