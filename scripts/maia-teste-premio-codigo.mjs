// Maia: teste do código do ANÚNCIO DO PRÊMIO DA VEZ no atendimento (07/12, lib/maia/premio-codigo.ts).
// Modo local (MAIA_LOCAL=1): banco em arquivo, nada vai pro WhatsApp nem pra Meta. A IA responde de verdade (usa a chave do .env.local).
// O cadastro é o do Zart (copiado do banco da Maia só pra leitura, sem tokens). Cenários:
//   1) loja aberta, lista de hoje COM bolão da Dupla Sena
//   2) loja aberta, lista de hoje SEM Dupla Sena
//   3) loja fechada (horário de verdade do cadastro), lista com Dupla Sena
//   4) sem código (mensagem antiga da Virada): o fluxo de antes continua
// Uso: node scripts/maia-teste-premio-codigo.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
process.chdir(RAIZ)
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => /^[A-Z_0-9]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')] }))
// lê o cadastro do Zart (só leitura)
const r0 = await fetch(env.MAIA_SUPABASE_URL + '/rest/v1/maia_negocios?id=eq.fb0da70b-b512-45bc-9429-7016384f48e6&select=*', { headers: { apikey: env.MAIA_SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + env.MAIA_SUPABASE_SERVICE_KEY } })
const [zart] = await r0.json()
// só a chave da IA vai pro processo; nada de WhatsApp, Meta nem banco de verdade
for (const [k, v] of Object.entries(env)) if (/ANTHROPIC|OPENAI|MAIA_MODELO/.test(k)) process.env[k] = v
const PASTA = '.maia-teste/premio-codigo'
process.env.MAIA_LOCAL = '1'; process.env.MAIA_LOCAL_PASTA = PASTA
delete process.env.MAIA_META_REAL
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const { comoCliente } = await jiti.import(path.join(RAIZ, 'lib/maia/simula.ts'))
const { codigoPremio } = await jiti.import(path.join(RAIZ, 'lib/maia/premio-codigo.ts'))
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)

console.log('codigoPremio:', JSON.stringify(codigoPremio('Oi! Vi o anúncio da Dupla Sena (concurso 3041, sorteio 07/12) e quero ver os bolões. #PREMIO-DUPLASENA-3041 #ZK7Q2F')), '| sem código:', codigoPremio('Oi! Vi o anúncio do bolão da Mega da Virada e quero saber das cotas. #ZK7Q2F'))

const meta = { ...zart.meta }; delete meta.wa; delete meta.operacao; delete meta.numeros_da_equipe; delete meta.whatsapp_conferido   // nenhum número de verdade no teste
const SEMPRE_ABERTA = 'Atendimento pelo WhatsApp: segunda a sexta, das 0h às 23h; sábado, das 0h às 23h; domingo fechado'
async function negocio(nome, aberta, itens) {
  const n = await db.insere('negocios', { nome: 'Lotérica do Zart', nicho: zart.nicho, cidade: zart.cidade, status: 'ativo', plano: zart.plano, marca: zart.marca, meta,
    contexto: { ...zart.contexto, ...(aberta ? { horario: SEMPRE_ABERTA } : {}) }, dono_nome: 'Rodrigo', dono_whatsapp: '5500077770' + nome.length })
  if (itens) await db.evento('boloes_do_dia', n.id, { data: hoje, itens })
  return n
}
const DUPLA = [{ jogo: 'Dupla Sena', concurso: '3041', sorteio: '07/12', numeros_por_jogo: 10, jogos: 1, cotas: 10, preco_cota: 21.5 }, { jogo: 'Dupla Sena', concurso: '3041', sorteio: '07/12', numeros_por_jogo: 8, jogos: 2, cotas: 8, preco_cota: 14.9 }]
const MEGA = [{ jogo: 'Mega-Sena', concurso: '3096', sorteio: '08/12', numeros_por_jogo: 8, jogos: 1, cotas: 9, preco_cota: 25.19 }, { jogo: 'Lotofácil', concurso: '3848', sorteio: '07/12', numeros_por_jogo: 17, jogos: 1, cotas: 10, preco_cota: 19.8 }]
const MSG = 'Oi! Vi o anúncio da Dupla Sena (concurso 3041, sorteio 07/12) e quero ver os bolões. #PREMIO-DUPLASENA-3041 #ZK7Q2F'
const cenarios = [
  ['1) aberta, COM Dupla Sena na lista', await negocio('a', true, [...DUPLA, ...MEGA]), MSG],
  ['2) aberta, SEM Dupla Sena na lista', await negocio('bb', true, MEGA), MSG],
  ['3) fechada (horário real), COM Dupla Sena', await negocio('ccc', false, [...DUPLA, ...MEGA]), MSG],
  ['4) sem código (mensagem da Virada de antes)', await negocio('dddd', true, [...DUPLA, ...MEGA]), 'Oi! Vi o anúncio do bolão da Mega da Virada e quero saber das cotas. #ZK7Q2F'],
]
const saida = []
for (const [i, [titulo, neg, texto]] of cenarios.entries()) {
  const tel = '550004444000' + i
  const r = await comoCliente(neg.id, { telefone: tel, nome: 'Cliente teste', texto }).catch(e => ({ erro: String(e.message || e) }))
  const lead = await db.um('leads', { negocio_id: neg.id })
  const evs = await db.lista('lead_eventos', { negocio_id: neg.id, tipo: 'premio_da_vez' })
  const cv = await db.um('conversas', { negocio_id: neg.id, canal: 'cliente' })
  const msgs = cv ? (await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' })).filter(m => m.autor !== 'cliente').map(m => m.texto) : []
  const bloco = { cenario: titulo, cliente: texto, maia: msgs, ferramentas: r?.respondeu?.ferramentas || r?.erro || null, lead: lead ? { origem: lead.origem, anuncio_ref: lead.anuncio_ref, produto: lead.produto } : null, evento_premio: evs.map(e => e.detalhe) }
  saida.push(bloco)
  console.log('\n=== ' + titulo + '\nCLIENTE: ' + texto + '\n' + msgs.map(m => 'MAIA: ' + m).join('\n') + '\nferramentas: ' + JSON.stringify(bloco.ferramentas) + '\nlead: ' + JSON.stringify(bloco.lead) + '\nevento: ' + JSON.stringify(bloco.evento_premio))
}
const dest = process.argv[2] || 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Premio da vez 07-12/teste-atendimento.json'
fs.writeFileSync(dest, JSON.stringify(saida, null, 1))
