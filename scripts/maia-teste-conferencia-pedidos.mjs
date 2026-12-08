// Maia (08/12): duas rotinas, em modo local (sem banco, sem WhatsApp de verdade: dono e operação com telefone 55000…).
//   1) a CONFERÊNCIA DAS VENDAS (rotina.ts, conferenciaDoDia): 10h de Brasília do dia seguinte, com as vendas de ONTEM, pra quem
//      atende a loja (meta.operacao; sem ela, o dono). Uma vez por dia; sem venda ontem, não sai.
//   2) o PEDIDO PRA EQUIPE parado (pendencias.ts): o dono pediu e a Maia passou pra equipe (chamar_equipe); 24 h sem resposta,
//      a Maia avisa a equipe de novo, uma vez, dizendo há quanto tempo e o que é.
// Uso: node scripts/maia-teste-conferencia-pedidos.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/conferencia-pedidos'
process.env.MAIA_LOCAL = '1'; process.env.MAIA_LOCAL_PASTA = PASTA; process.env.MAIA_SEM_AVISO = '1'; process.chdir(RAIZ)
delete process.env.MAIA_TESTE_LOCAL
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const RO = await jiti.import(path.join(RAIZ, 'lib/maia/rotina.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/pendencias.ts'))
const CA = await jiti.import(path.join(RAIZ, 'lib/maia/canal.ts'))
let ok = 0, n = 0; const c = (x, m, extra = '') => { n++; if (x) ok++; console.log((x ? '✔ ' : '✘ ') + m + (x || !extra ? '' : '  → ' + extra)) }
const H = 3600e3
// o relógio do teste: 09/12/2026 às 10h de Brasília (13h UTC); "ontem" = 08/12
const ag = Date.parse('2026-12-09T13:00:00.000Z')

// ═══ 1) a conferência das vendas
const lot = await db.insere('negocios', { nome: 'Lotérica Teste', dono_whatsapp: '5500077700001', dono_nome: 'Rodrigo', status: 'ativo', plano: 'completa', meta: { operacao: { whatsapp: '5500077700002', nome: 'Vitor' } } })
const semOp = await db.insere('negocios', { nome: 'Loja Sem Operação', dono_whatsapp: '5500077700003', dono_nome: 'Ana', status: 'ativo', plano: 'completa' })
const quieto = await db.insere('negocios', { nome: 'Loja Sem Venda Ontem', dono_whatsapp: '5500077700004', dono_nome: 'Bia', status: 'ativo', plano: 'completa' })
async function vende(neg, nome, valor, quando) {
  const l = await db.insere('leads', { negocio_id: neg.id, nome, telefone: '555198' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0'), origem: 'anuncio', etapa: 'ganho', valor, ganho_em: quando, criado_em: quando })
  await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: l.id, tipo: 'ganho', autor: 'dono', valor, detalhe: {}, criado_em: quando })
}
await vende(lot, 'Carol', 29, '2026-12-08T14:00:00.000Z')      // ontem 11h
await vende(lot, 'Douglas', 48, '2026-12-09T02:30:00.000Z')    // ontem 23h30 (no Brasil ainda é dia 08)
await vende(lot, 'Hoje', 100, '2026-12-09T11:00:00.000Z')      // hoje 8h: fica pra amanhã
await vende(semOp, 'Edu', 50, '2026-12-08T20:00:00.000Z')
await vende(quieto, 'Velho', 70, '2026-12-07T15:00:00.000Z')   // anteontem: não entra

c((await RO.conferenciaDoDia(false, new Date(Date.parse('2026-12-09T00:00:00.000Z')))).length === 0, 'às 21h já não sai mais nada (a conferência mudou pras 10h)')
c((await RO.conferenciaDoDia(false, new Date(Date.parse('2026-12-09T12:00:00.000Z')))).length === 0, 'às 9h ainda não sai')
const f = await RO.conferenciaDoDia(false, new Date(ag))
const fl = f.find(x => x.negocio === lot.id), fs2 = f.find(x => x.negocio === semOp.id)
c(fl && fl.dia === '2026-12-08' && fl.vendas === 2 && fl.total === 77, `às 10h: as vendas de ONTEM da lotérica (2, R$ 77; a de hoje fica de fora) (deu ${JSON.stringify(fl)})`)
c(!f.some(x => x.negocio === quieto.id), 'sem venda ontem: não sai nada')
const cvOp = await db.um('conversas', { negocio_id: lot.id, canal: 'dono', telefone: '5500077700002' })
const msgOp = cvOp ? (await db.lista('msgs', { conversa_id: cvOp.id })).slice(-1)[0] : null
c(!!msgOp && /^Bom dia! Conferência das vendas de ontem \(08\/12\):/.test(msgOp.texto), 'vai pra quem atende a loja (a operação), começando com "Bom dia! Conferência das vendas de ontem (08/12):"', msgOp?.texto)
c(!!msgOp && /Carol/.test(msgOp.texto) && /Douglas/.test(msgOp.texto) && !/Hoje/.test(msgOp.texto) && /2 vendas/.test(msgOp.texto), 'com cada venda de ontem e o total', msgOp?.texto)
const cvDonoLot = await db.um('conversas', { negocio_id: lot.id, canal: 'dono', telefone: '5500077700001' })
c(!cvDonoLot || !(await db.lista('msgs', { conversa_id: cvDonoLot.id })).length, 'com operação, o dono da lotérica não recebe')
const cvSem = await db.um('conversas', { negocio_id: semOp.id, canal: 'dono', telefone: '5500077700003' })
c(fs2 && cvSem && /Conferência das vendas de ontem/.test((await db.lista('msgs', { conversa_id: cvSem.id })).slice(-1)[0]?.texto || ''), 'sem operação: vai pro dono')
const f2 = await RO.conferenciaDoDia(false, new Date(ag + H))
c(f2.length === 0, 'uma vez por dia: às 11h (repescagem) não repete')
const f3 = await RO.conferenciaDoDia(false, new Date(ag + 24 * H))
c(f3.length === 1 && f3[0].negocio === lot.id && f3[0].vendas === 1 && f3[0].dia === '2026-12-09', 'no outro dia às 10h: a venda de "hoje" sai na conferência dela', JSON.stringify(f3))

// ═══ 2) o pedido pra equipe parado
const agora = Date.now(), dias = k => new Date(agora - k * 86400e3).toISOString(), horas = k => new Date(agora - k * H).toISOString()
const dez = new Date(); dez.setUTCHours(13, 0, 0, 0)   // 10h de Brasília (a rotina só chama a equipe de dia)
const noite = new Date(); noite.setUTCHours(4, 0, 0, 0) // 1h da manhã
const negA = await db.insere('negocios', { nome: 'Pedido Parado', dono_whatsapp: '5500077700005', status: 'ativo', plano: 'completa' })
const negB = await db.insere('negocios', { nome: 'Pedido Respondido', dono_whatsapp: '5500077700006', status: 'ativo', plano: 'completa' })
const negC = await db.insere('negocios', { nome: 'Pedido Novo', dono_whatsapp: '5500077700007', status: 'ativo', plano: 'completa' })
const negD = await db.insere('negocios', { nome: 'Pedido Resolvido', dono_whatsapp: '5500077700008', status: 'ativo', plano: 'completa' })
const pA = await P.pedeEquipe(negA, 'quer um vídeo novo do bolão da Mega da Virada com a fachada da loja')
c(pA?.tipo === 'pedido_equipe' && pA.detalhe.status === 'aberto', 'o pedido fica guardado (evento pedido_equipe, aberto)')
c((await db.lista('eventos', { negocio_id: negA.id, tipo: 'aviso_equipe' })).some(e => e.detalhe?.titulo === 'o dono chamou'), 'e a equipe é avisada na hora, como antes')
await db.atualiza('eventos', { id: pA.id }, { criado_em: horas(26) })
const pB = await P.pedeEquipe(negB, 'dúvida sobre o boleto'); await db.atualiza('eventos', { id: pB.id }, { criado_em: horas(30) })
const cvB = await CA.conversaDoDono(negB); await CA.mandaTexto(cvB, 'Oi! Já vi o boleto, te mando a 2ª via ainda hoje.', 'equipe')   // a equipe respondeu
await P.pedeEquipe(negC, 'quer trocar a foto do anúncio')   // de agora: ainda não venceu
const pD = await P.pedeEquipe(negD, 'mudar o plano'); await db.atualiza('eventos', { id: pD.id }, { criado_em: horas(40) })
await P.resolvePedidoEquipe(pD.id, 'teste')
// um aviso de antes do pedido guardado ('o dono chamou' só no aviso_equipe), de 30 h atrás
await db.insere('eventos', { tipo: 'aviso_equipe', negocio_id: negC.id, detalhe: { titulo: 'o dono chamou', texto: 'Pedido Novo: quer fotos novas da vitrine' }, criado_em: horas(30) })

c((await P.reavisaPedidosEquipe(noite)).length === 0, 'de madrugada não chama a equipe')
const rv = await P.reavisaPedidosEquipe(dez)
c(rv.some(x => x.pedido === pA.id), 'pedido de 26 h sem resposta: avisa a equipe de novo', JSON.stringify(rv))
const av = (await db.lista('eventos', { negocio_id: negA.id, tipo: 'aviso_equipe' })).find(e => e.detalhe?.titulo === 'pedido sem resposta há 24 h')
c(!!av && /parado há 26 h/.test(av.detalhe.texto) && /vídeo novo do bolão/.test(av.detalhe.texto), 'o aviso diz há quanto tempo está parado e o que é', av?.detalhe?.texto)
c(!rv.some(x => x.negocio === negB.id), 'pedido que a equipe respondeu (mensagem da equipe pro dono depois) não é avisado de novo')
c(!rv.some(x => x.negocio === negD.id), 'pedido marcado como resolvido não é avisado de novo')
c(rv.filter(x => x.negocio === negC.id && !String(x.pedido).startsWith('aviso:')).length === 0, 'pedido de agora (menos de 24 h) ainda não vence')
c(rv.some(x => x.negocio === negC.id && String(x.pedido).startsWith('aviso:')), 'o aviso de antes (só no aviso_equipe, 30 h) também entra', JSON.stringify(rv))
c((await P.reavisaPedidosEquipe(new Date(dez.getTime() + H))).length === 0, 'o 2º aviso é um só: na rodada seguinte não repete')
c(P.haQuanto(26 * H) === '26 h' && P.haQuanto(50 * H) === '2 dias', 'há quanto tempo: horas até 2 dias, depois dias')

fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
console.log(`${ok}/${n}`); process.exit(ok === n ? 0 : 1)
