// Maia: o teste do PEDIDO DE MATERIAL POR PERFORMANCE (01/12, lib/maia/material.ts + pagina-gravacao.ts). Roda os módulos direto,
// sem servidor, em MODO LOCAL (.maia-teste/material-perf), com a IA SIMULADA e telefones de simulação (55000..., nunca saem pra
// Meta). Nada sai pra internet.
//   - campanha no ar há 3 dias → o pedido do próximo lote, esperando a equipe aprovar (nada vai pra loja antes)
//   - a página (/maia/material/<token>), editar, refazer, aprovar → a mensagem curta com o link pra quem cuida da operação
//   - chegou o material: fecha; passou do prazo: avisa a equipe uma vez
//   - estratégia esperando aprovação segura o pedido; aprovada, o pedido usa as ações dela
//   - o modo antigo (dias 1 e 12) continua pros outros negócios
// Uso: node scripts/maia-teste-material-performance.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/material-perf'
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
Object.assign(process.env, { MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: PASTA, MAIA_SEM_AVISO: '1', MAIA_SEM_IA_MIDIA: '1', ANTHROPIC_API_KEY: 'teste' })
for (const k of ['MAIA_META_REAL', 'MAIA_SOCIAL_TOKEN', 'MAIA_ADS_TOKEN', 'FB_ADS_TOKEN', 'OITO_WA_PHONE_ID', 'OITO_WA_TOKEN', 'MAIA_CLIENTES_LIGADO']) delete process.env[k]
process.chdir(RAIZ)

const pedidosIA = []
let iaRuim = 0
const resp = (j) => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(j) }], usage: { input_tokens: 10, output_tokens: 10 }, stop_reason: 'end_turn' }), { status: 200, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url))
  if (u.host !== 'api.anthropic.com') throw new Error('fetch fora do roteiro: ' + url)
  const corpo = JSON.parse(opts.body)
  const sis = JSON.stringify(corpo.system)
  const txt = corpo.messages[0].content.map(c => c.text || '').join('\n')
  pedidosIA.push({ sis, txt })
  if (/PEDIDO DE MATERIAL/.test(sis)) {
    const tipos = [...txt.matchAll(/\{"tipo":"(video|foto)","estilo":"(vencedor|teste)"/g)].map(m => m[1])
    const ruim = iaRuim > 0 ? (iaRuim--, true) : false
    return resp({ itens: tipos.map((t, i) => ({ tipo: t, titulo: `Gravação ${i + 1} 🎬`, o_que_mostrar: `O Rodrigo mostra a tabela da Caixa no balcão${ruim && i === 0 ? ', cota de R$ 777' : ''}.`, onde: 'no balcão', quem: 'o Rodrigo', enquadramento: '', duracao: '', exemplo: 'Começa com a tabela na mão.', porque: 'repete o jeito do que funcionou' })) })
  }
  throw new Error('IA chamada fora do roteiro: ' + sis.slice(0, 120))
}

let ok = 0, falha = 0
const confere = (nome, cond, extra) => { if (cond) { ok++; console.log('  ✔', nome) } else { falha++; console.log('  ✘', nome, extra === undefined ? '' : JSON.stringify(extra).slice(0, 500)) } }
const erroDe = async (fn) => { try { await fn(); return null } catch (e) { return String(e.message || e) } }

const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const M = await jiti.import(path.join(RAIZ, 'lib/maia/material.ts'))
const PG = await jiti.import(path.join(RAIZ, 'lib/maia/pagina-gravacao.ts'))
const PEND = await jiti.import(path.join(RAIZ, 'lib/maia/pendencias.ts'))
const C = await jiti.import(path.join(RAIZ, 'lib/maia/canal.ts'))

const brt = (s) => new Date(s + '-03:00')
const msgsPara = async (neg, tel) => { const cv = await db.um('conversas', { negocio_id: neg.id, canal: 'dono', telefone: tel }); return cv ? db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }) : [] }
const avisos = async (id, re) => (await db.lista('eventos', { negocio_id: id, tipo: 'aviso_equipe' })).filter(e => re.test(e.detalhe?.titulo || ''))
const pedidos = async (id) => (await M.pautas(id)).filter(e => e.detalhe?.modo === 'performance')
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), MP4 = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70])
const CONTEXTO = { produto: 'bolões da Mega-Sena', mais_vendido: 'bolão da Mega da Virada', whatsapp_publico: '(51) 99983-1949' }
const OPER = '5500077770002', DONO = '5500077770001'
let k = 0
const lot = async (nome, meta = {}) => db.insere('negocios', { nome, nicho: 'lotérica', cidade: 'Estrela', plano: 'completa', status: 'ativo', dono_nome: 'Rodrigo Zart', dono_whatsapp: '55000777' + String(++k).padStart(2, '0') + '01', equipe_whatsapp: [], contexto: CONTEXTO,
  meta: { atendimento: { dias: [1, 2, 3, 4, 5, 6] }, captacao: true, captacao_modo: 'performance', ...meta } })
const campanha = async (neg, ativada_em) => {
  const m1 = await db.insere('midias', { negocio_id: neg.id, tipo: 'video', path: `${neg.id}/midias/rodrigo.mp4`, mime: 'video/mp4', descricao: 'vídeo do Rodrigo explicando a tabela no balcão' })
  const p1 = await db.insere('pecas', { negocio_id: neg.id, tipo: 'anuncio_video', status: 'aprovada', titulo: 'Tabela', gancho: 'A tabela da Caixa explicada', texto: 'O Rodrigo explica.', midia_ids: [m1.id] })
  const p2 = await db.insere('pecas', { negocio_id: neg.id, tipo: 'anuncio_imagem', status: 'aprovada', titulo: 'Vitrine', gancho: 'Os bolões da semana', texto: 'Vem ver.', midia_ids: [] })
  return db.insere('campanhas', { negocio_id: neg.id, nome: 'MAIA · ' + neg.nome, status: 'ativa', ativada_em, peca_ids: [p1.id, p2.id], meta_ad_ids: ['sim_ad1', 'sim_ad2'], meta_campaign_id: 'sim_c1', simulada: true, verba_dia: 20 })
}

console.log('Maia · teste do pedido de material por performance (modo local, IA simulada)')

console.log('\n1) Campanha no ar há 3 dias → o pedido, esperando a equipe')
const z = await lot('Lotérica Perf', { operacao: { nome: 'Amanda', whatsapp: OPER } })
await db.atualiza('negocios', { id: z.id }, { dono_whatsapp: DONO })
const zN = async () => db.um('negocios', { id: z.id })
const c = await campanha(z, '2026-12-01T12:29:38.025Z')
// um pedido antigo, do jeito de antes (aberto pela implantação): o novo toma o lugar dele quando for aprovado
await db.evento('pauta_captacao', z.id, { chave: 'implantacao-2026-12-01', lote: 'implantacao', status: 'aberta', falta: { fotos: 4, videos: 4, produto: null, pessoa: false }, texto: 'pedido antigo', recebidas: [] })
let r = await M.rotinaMaterial(brt('2026-12-01T10:05'))
confere('dia 1 no modo performance: não sai o pedido do lote do dia 4 (o modo antigo fica de fora)', !r.some(f => f.negocio === z.id) && (await pedidos(z.id)).length === 0 && (await M.pautas(z.id)).length === 1, r)
r = await M.rotinaMaterial(brt('2026-12-04T09:05'))
confere('04/12 9h05: ainda não fez 3 dias (ligou 01/12 9h29)', (await pedidos(z.id)).length === 0, r)
const antes = (await msgsPara(z, OPER)).length + (await msgsPara(z, DONO)).length
r = await M.rotinaMaterial(brt('2026-12-04T10:05'))
let pd = (await pedidos(z.id))[0]
confere('04/12 10h05: monta o pedido do próximo lote', r.some(f => f.negocio === z.id && f.pedido) && pd?.detalhe?.status === 'aprovar_equipe', r)
confere('nada vai pra loja antes da equipe aprovar', (await msgsPara(z, OPER)).length + (await msgsPara(z, DONO)).length === antes)
confere('a equipe é avisada, com o link da prévia', (await avisos(z.id, /pedido de material pra aprovar/)).length === 1 && /\/maia\/material\//.test((await avisos(z.id, /pedido de material pra aprovar/))[0].detalhe.texto))
const its = pd.detalhe.itens
confere('3 itens: 2 no jeito do que funcionou + 1 de teste (sem vencedor lido: vídeo)', its.length === 3 && its.filter(i => i.estilo === 'vencedor').length === 2 && its[2].estilo === 'teste' && its[0].tipo === 'video' && its[2].tipo === 'foto', its)
confere('sem emoji e com o padrão onde a IA deixou vazio (enquadramento, duração)', !/[\u{1F300}-\u{1FAFF}]/u.test(JSON.stringify(its)) && its.every(i => /em pé/i.test(i.enquadramento) && i.duracao))
const pedIA = pedidosIA.filter(p => /PEDIDO DE MATERIAL/.test(p.sis)).at(-1)
confere('o pedido da IA leva a campanha, o que cada anúncio mostrava e as regras de jogo', /NO AR HÁ 2 DIAS|NO AR HÁ 3 DIAS/.test(pedIA.txt) && /vídeo do Rodrigo explicando a tabela/.test(pedIA.txt) && /JOGO\/APOSTA/.test(pedIA.sis) && /ÂNGULOS NOVOS/.test(pedIA.sis), pedIA?.txt?.slice(0, 400))
confere('a base guarda a campanha e os anúncios (simulado: sem número da Meta)', pd.detalhe.base.campanha_id === c.id && pd.detalhe.base.anuncios.length === 2 && pd.detalhe.base.simulado === true)
await M.rotinaMaterial(brt('2026-12-04T11:05'))
confere('11h05: não repete (já tem pedido esperando)', (await pedidos(z.id)).length === 1)
confere('acha pelo token', (await M.pedidoDoToken(pd.detalhe.token))?.id === pd.id && (await M.pedidoDoToken('y'.repeat(32))) === null)
const pend = await PEND.pendentesDaEquipe()
confere('aparece no "Esperando a equipe aprovar" (tela Hoje)', pend.pautas.some(p => p.id === pd.id && p.tipo === 'material'))

console.log('\n2) A página, editar, refazer e aprovar')
let html = await PG.htmlMaterial(pd, await zN())
confere('a página: prévia, noindex, um cartão por item, enquadramento, duração e "como mandar"', /Prévia:/.test(html) && /noindex/.test(html) && ['Gravação 1', 'Gravação 2', 'Gravação 3'].every(t => html.includes(t)) && /Enquadramento/.test(html) && /Duração/.test(html) && /Como mandar/.test(html) && !/[\u{1F300}-\u{1FAFF}]/u.test(html))
confere('a página não mostra dinheiro pra loja', !/R\$/.test(html))
await M.equipeEditaPedido(pd.id, [{ n: 2, titulo: 'A vitrine dos bolões', onde: 'na vitrine da frente' }], 'Guto')
pd = (await pedidos(z.id))[0]
confere('editar: muda o item 2 e mantém o resto', pd.detalhe.itens[1].titulo === 'A vitrine dos bolões' && pd.detalhe.itens[1].onde === 'na vitrine da frente' && pd.detalhe.itens[0].titulo === 'Gravação 1')
confere('editar sem título: recusa', /título/.test(await erroDe(() => M.equipeEditaPedido(pd.id, [{ n: 1, titulo: '' }], 'Guto')) || ''))
const ia0 = pedidosIA.length
iaRuim = 1
await M.refazPedido(pd.id, 'Guto', 'mais a vitrine', brt('2026-12-04T14:00'))
const refeitos = pedidosIA.slice(ia0).filter(p => /PEDIDO DE MATERIAL/.test(p.sis))
pd = (await pedidos(z.id))[0]
confere('refazer: a IA recebe o pedido da equipe; valor inventado (R$ 777) é corrigido antes', refeitos.length === 2 && /A EQUIPE PEDIU PRA REFAZER: mais a vitrine/.test(refeitos[0].txt) && /CORRIGE: item 1: valor "R\$ 777"/.test(refeitos[1].txt) && !/777/.test(JSON.stringify(pd.detalhe.itens)))
iaRuim = 2
const ia1 = pedidosIA.length
await M.refazPedido(pd.id, 'Guto', '', brt('2026-12-04T14:10'))
pd = (await pedidos(z.id))[0]
confere('a IA errou 2 vezes: vai o pedido padrão (sem valor inventado)', pedidosIA.length - ia1 === 2 && /No jeito do que funcionou/.test(pd.detalhe.itens[0].titulo) && !/777/.test(JSON.stringify(pd.detalhe.itens)), pd.detalhe.itens[0])
iaRuim = 0
await M.refazPedido(pd.id, 'Guto', '', brt('2026-12-04T14:20'))
pd = (await pedidos(z.id))[0]
const apr = await M.equipeAprovaPedido(pd.id, 'Guto', brt('2026-12-04T14:30'))
const tOp = (await msgsPara(z, OPER)).at(-1)?.texto || ''
confere('aprovado: a Amanda (operação) recebe a mensagem curta com o link e o prazo de 3 dias', apr.ok && new RegExp(`^O pedido de vídeos e fotos pros próximos anúncios está aqui: http\\S+/maia/material/${pd.detalhe.token}\\nGrava até segunda \\(07/12\\) e manda aqui mesmo\\.$`).test(tOp), tOp)
confere('o dono não recebe o operacional', (await msgsPara(z, DONO)).length === 0)
pd = (await pedidos(z.id))[0]
confere('fica "aberta" (mandado), com quem aprovou e o prazo', pd.detalhe.status === 'aberta' && pd.detalhe.aprovado_por === 'Guto' && pd.detalhe.prazo === '2026-12-07')
confere('o pedido antigo que estava aberto foi substituído', (await M.pautas(z.id)).find(e => e.detalhe.chave === 'implantacao-2026-12-01')?.detalhe.status === 'substituida')
confere('aprovar de novo: recusa', /não está esperando aprovação/.test(await erroDe(() => M.equipeAprovaPedido(pd.id, 'Guto')) || ''))
confere('fora da janela de 24 h o modelo diz o que é', C.resumoDaFila([{ tipo: 'texto', texto: tOp }]) === 'o pedido de vídeos e fotos pros anúncios', C.resumoDaFila([{ tipo: 'texto', texto: tOp }]))
html = await PG.htmlMaterial(pd, await zN())
confere('a página depois de aprovada: sem prévia, com o prazo', !/Prévia:/.test(html) && /segunda, 07\/12/.test(html))
const pedDono = await PEND.pendenciasDoDono(await zN()).catch(() => null)
void pedDono

console.log('\n3) Chegou o material')
await M.sobeMidia(await zN(), { buf: MP4, mime: 'video/mp4', nome: 'tabela nova', por: 'dono' })
await M.sobeMidia(await zN(), { buf: JPG, mime: 'image/jpeg', nome: 'vitrine', por: 'dono' })
pd = (await pedidos(z.id))[0]
confere('chegaram 1 vídeo e 1 foto: ainda falta 1 vídeo', pd.detalhe.status === 'aberta' && pd.detalhe.recebidas.length === 2 && pd.detalhe.falta_agora.videos === 1 && pd.detalhe.falta_agora.fotos === 0, pd.detalhe.falta_agora)
await M.sobeMidia(await zN(), { buf: MP4, mime: 'video/mp4', nome: 'outra cena', por: 'dono' })
pd = (await pedidos(z.id))[0]
confere('chegou tudo: o pedido fecha sozinho', pd.detalhe.status === 'atendida')
r = await M.rotinaMaterial(brt('2026-12-05T10:05'))
confere('com o pedido da campanha atendido, não pede de novo pra mesma campanha', (await pedidos(z.id)).length === 1, r)
await db.atualiza('campanhas', { id: c.id }, { status: 'pausada' })
await campanha(await zN(), '2026-12-05T13:00:00.000Z')
await M.rotinaMaterial(brt('2026-12-07T10:05'))
confere('campanha nova: só depois de 3 dias', (await pedidos(z.id)).length === 1)
await M.rotinaMaterial(brt('2026-12-08T10:05'))
confere('campanha nova no ar há 3 dias: o próximo pedido', (await pedidos(z.id)).length === 2 && (await pedidos(z.id))[0].detalhe.status === 'aprovar_equipe')

console.log('\n4) Passou do prazo')
const z2 = await lot('Lotérica Prazo', { operacao: { nome: 'Ana', whatsapp: '5500077779002' } })
await campanha(z2, '2026-12-01T12:00:00.000Z')
await M.rotinaMaterial(brt('2026-12-04T10:05'))
let p2 = (await pedidos(z2.id))[0]
await M.equipeAprovaPedido(p2.id, 'Guto', brt('2026-12-04T11:00'))
await M.rotinaMaterial(brt('2026-12-07T10:05'))
confere('no dia do prazo ainda não vence', (await pedidos(z2.id))[0].detalhe.status === 'aberta')
await M.rotinaMaterial(brt('2026-12-08T10:05')); await M.rotinaMaterial(brt('2026-12-08T11:05'))
p2 = (await pedidos(z2.id))[0]
confere('passou do prazo sem chegar: avisa a equipe UMA vez e vence', p2.detalhe.status === 'vencida' && (await avisos(z2.id, /material dos anúncios não chegou/)).length === 1)

console.log('\n5) Atrelado à estratégia da quinzena')
const z3 = await lot('Lotérica Estratégia', { operacao: { nome: 'Bia', whatsapp: '5500077779003' } })
await campanha(z3, '2026-12-01T12:00:00.000Z')
const est = await db.insere('estrategias', { negocio_id: z3.id, ciclo_de: '2026-11-28', ciclo_ate: '2026-12-12', motivo: 'quinzena', status: 'aprovar_dono', texto: 'x', proposta: { acoes: [{ tipo: 'sazonal', texto: 'Mega da Virada: anúncio do bolão no ar já' }] } })
await M.rotinaMaterial(brt('2026-12-04T10:05'))
let p3 = (await pedidos(z3.id))[0]
confere('estratégia esperando aprovação: o pedido fica segurado (e a equipe sabe)', p3?.detalhe?.status === 'segurado_estrategia' && (await avisos(z3.id, /esperando a estratégia/)).length === 1 && !(p3.detalhe.itens || []).length)
confere('segurado não pode ser aprovado', /não está esperando aprovação/.test(await erroDe(() => M.equipeAprovaPedido(p3.id, 'Guto')) || ''))
const painel = await M.pedidosDoPainel(await db.um('negocios', { id: z3.id }))
confere('o painel diz "esperando a estratégia ser aprovada"', painel[0].status_nome === 'esperando a estratégia ser aprovada')
await M.rotinaMaterial(brt('2026-12-04T11:05'))
confere('enquanto a estratégia espera, continua segurado', (await pedidos(z3.id))[0].detalhe.status === 'segurado_estrategia')
await db.atualiza('estrategias', { id: est.id }, { status: 'aprovada' })
const ia2 = pedidosIA.length
await M.rotinaMaterial(brt('2026-12-04T12:05'))
p3 = (await pedidos(z3.id))[0]
const pedEst = pedidosIA.slice(ia2).find(p => /PEDIDO DE MATERIAL/.test(p.sis))
confere('estratégia aprovada: o pedido sai pra equipe aprovar, com as ações dela', p3.detalhe.status === 'aprovar_equipe' && p3.detalhe.estrategia?.acoes?.[0] === 'Mega da Virada: anúncio do bolão no ar já' && /ESTRATÉGIA DA QUINZENA APROVADA/.test(pedEst?.txt || '') && /Mega da Virada: anúncio do bolão/.test(pedEst?.txt || ''))
confere('a página fala do plano aprovado', /plano da quinzena que já foi aprovado/.test(await PG.htmlMaterial(p3, await db.um('negocios', { id: z3.id }))))
const z4 = await lot('Lotérica Estratégia Velha')
await campanha(z4, '2026-12-01T12:00:00.000Z')
await db.insere('estrategias', { negocio_id: z4.id, ciclo_de: '2026-11-01', ciclo_ate: '2026-11-15', motivo: 'quinzena', status: 'aprovar_equipe', texto: 'x', proposta: { acoes: [] } })
await M.rotinaMaterial(brt('2026-12-04T10:05'))
confere('estratégia de quinzena que já passou não segura nada', (await pedidos(z4.id))[0]?.detalhe?.status === 'aprovar_equipe')

console.log('\n6) Na mão, descartar e os outros negócios')
const z5 = await lot('Lotérica Botão')
await campanha(z5, '2026-12-03T12:00:00.000Z')
const mao = await M.pedidoPerformanceAgora(await db.um('negocios', { id: z5.id }), 'Guto')
confere('"Montar o pedido agora": sai mesmo antes dos 3 dias', mao.pauta?.detalhe?.status === 'aprovar_equipe')
confere('com um pedido em andamento, o botão recusa', /já tem um pedido em andamento/.test(await erroDe(() => M.pedidoPerformanceAgora(z5, 'Guto')) || ''))
await M.descartaPedido(mao.pauta.id, 'Guto')
confere('descartar: some da espera, a loja não recebe nada', (await pedidos(z5.id))[0].detalhe.status === 'descartada' && (await db.lista('msgs', { negocio_id: z5.id })).length === 0)
const velho = await db.insere('negocios', { nome: 'Copos Antigo', nicho: 'gravação a laser', plano: 'completa', status: 'ativo', dono_whatsapp: '5500077770999', contexto: { mais_vendido: 'copo térmico' } })
r = await M.rotinaMaterial(brt('2026-12-12T10:05'))
const pv = (await M.pautas(velho.id))[0]
confere('negócio sem o modo performance: dia 12 segue pedindo direto, como antes', pv?.detalhe?.lote === 'meio' && pv.detalhe.status === 'aberta' && !pv.detalhe.modo && (await db.lista('msgs', { negocio_id: velho.id })).length === 1)
const desl = await lot('Lotérica Desligada', { captacao: false })
await campanha(desl, '2026-12-01T12:00:00.000Z')
await M.rotinaMaterial(brt('2026-12-04T10:05'))
confere('meta.captacao = false desliga tudo, até o modo performance', (await M.pautas(desl.id)).length === 0)
confere('contaDoLote: anúncio de foto venceu → 2 fotos + 1 vídeo de teste', JSON.stringify(M.contaDoLote({ tipo: 'foto' }).map(x => x.tipo)) === '["foto","foto","video"]')

console.log(`\n${ok} de ${ok + falha} conferências passaram.`)
process.exit(falha ? 1 : 0)
