// Maia: o teste da MANHÃ (30/11): o pedido diário dos bolões (lib/maia/pedido-boloes.ts), o histórico do Instagram
// (lib/maia/ig-historico.ts), a pauta semanal de gravação (lib/maia/pauta-semana.ts) e o post montado na véspera (grade-social.ts).
// Roda os módulos direto (sem servidor), em MODO LOCAL (.maia-teste/manha), com a IA SIMULADA e telefones de simulação (55000...),
// fora um telefone "de verdade" sem WhatsApp configurado (testa a fila + modelo fora da janela sem sair nada pra Meta).
// Uso: node scripts/maia-teste-manha.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/manha'
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
Object.assign(process.env, { MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: PASTA, MAIA_SEM_AVISO: '1', MAIA_SEM_IA_MIDIA: '1', MAIA_SOCIAL_LIGADO: '1', ANTHROPIC_API_KEY: 'teste' })
for (const k of ['MAIA_META_REAL', 'MAIA_SOCIAL_TOKEN', 'MAIA_ADS_TOKEN', 'FB_ADS_TOKEN', 'OITO_WA_PHONE_ID', 'OITO_WA_TOKEN', 'MAIA_CLIENTES_LIGADO']) delete process.env[k]
process.chdir(RAIZ)

// ---------- a IA simulada ----------
const pedidosIA = []
let pautaRuim = 0          // quantas respostas seguidas da pauta vêm com valor inventado (a trava tem que pegar)
const resp = (j) => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(j) }], usage: { input_tokens: 10, output_tokens: 10 }, stop_reason: 'end_turn' }), { status: 200, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url))
  if (u.host !== 'api.anthropic.com') throw new Error('fetch fora do roteiro: ' + url)
  const corpo = JSON.parse(opts.body)
  const sis = JSON.stringify(corpo.system)
  const txt = corpo.messages[0].content.map(c => c.text || '').join('\n')
  pedidosIA.push({ sis, txt })
  if (/PAUTA DE GRAVAÇÃO/.test(sis)) {
    const dias = [...txt.matchAll(/"dia":"(\d{4}-\d\d-\d\d)"/g)].map(m => m[1])
    const formatos = ['video', 'carrossel', 'video']
    const ruim = pautaRuim > 0 ? (pautaRuim--, true) : false
    return resp({ itens: dias.map((dia, i) => ({ dia, formato: formatos[i % 3], titulo: `Post ${i + 1} 🎯`, o_que_gravar: i === 0 ? `O dono explica a tabela da Caixa com outro jogo${ruim ? ', cota de R$ 999' : ''}.` : 'A equipe responde uma pergunta, 5 segundos cada.', como: 'Celular em pé, 30 segundos, de frente pra janela.', porque: 'o vídeo da tabela de 11/11 foi o que mais engajou', pergunta: i === 1 ? 'E tu?' : null })) })
  }
  if (/posts ORGÂNICOS da semana/.test(sis)) {
    const linhas = txt.split('\n')
    const ids = linhas.filter(l => /^- [\w-]+ · (foto|video)/.test(l)).map(l => ({ id: l.slice(2).split(' · ')[0], tipo: l.split(' · ')[1].split(' ')[0] }))
    const posts = linhas.filter(l => /^- slot \d+:/.test(l)).map(l => {
      const slot = Number(l.match(/slot (\d+)/)[1])
      // a IA "erra" de propósito: escolhe a última mídia do tipo (a trava da pauta tem que pôr a gravada pro post)
      const tipo = /REELS/.test(l) ? 'video' : 'foto'
      const doTipo = ids.filter(x => x.tipo === tipo).map(x => x.id)
      return { slot, midia_ids: /CARROSSEL/.test(l) ? doTipo.slice(-4) : doTipo.slice(-1), tema: 'Tema ' + slot, legenda: `Legenda do slot ${slot}, útil pro seguidor. #estrela` }
    })
    return resp({ posts })
  }
  throw new Error('IA chamada fora do roteiro: ' + sis.slice(0, 120))
}

const placar = []
const confere = (ok, o, extra) => { placar.push(!!ok); console.log((ok ? '  ✔ ' : '  ✘ ') + o + (ok || extra === undefined ? '' : ' → ' + JSON.stringify(extra).slice(0, 500))) }

const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const PB = await jiti.import(path.join(RAIZ, 'lib/maia/pedido-boloes.ts'))
const H = await jiti.import(path.join(RAIZ, 'lib/maia/ig-historico.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/pauta-semana.ts'))
const C = await jiti.import(path.join(RAIZ, 'lib/maia/canal.ts'))
const S = await jiti.import(path.join(RAIZ, 'lib/maia/social.ts'))
const G = await jiti.import(path.join(RAIZ, 'lib/maia/grade-social.ts'))
const D = await jiti.import(path.join(RAIZ, 'lib/maia/dono.ts'))
const PG = await jiti.import(path.join(RAIZ, 'lib/maia/pagina-gravacao.ts'))

const brt = (s) => new Date(s + '-03:00')
const msgsPara = async (neg, tel) => { const cv = await db.um('conversas', { negocio_id: neg.id, canal: 'dono', telefone: tel }); return cv ? db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }) : [] }
const CONTEXTO = { produto: 'bolões da Mega-Sena, Quina e Lotofácil', mais_vendido: 'bolão da Mega da Virada', whatsapp_publico: '(51) 99983-1949', regras: ['quem confere o prêmio é o cliente chamando'] }
let nDono = 100
const lot = (nome, extra = {}) => db.insere('negocios', { nome, nicho: 'lotérica', cidade: 'Estrela', plano: 'completa', status: 'ativo', dono_nome: 'Rodrigo Zart', dono_whatsapp: '550009990' + (++nDono), equipe_whatsapp: ['550009991' + nDono], contexto: CONTEXTO, ...extra,
  meta: { atendimento: { dias: [1, 2, 3, 4, 5, 6] }, stories: { ligado: true }, page_id: 'P1', ig_id: 'IG1', manha: { bolao: true, pauta: true }, ...(extra.meta || {}) } })

console.log('Maia · teste da manhã (modo local, IA simulada)')

// ===================== 1. o pedido diário dos bolões
console.log('\n=== 1. Pedido dos bolões (terça 01/12)')
const z = await lot('Lotérica Teste', { dono_whatsapp: '5500055550000', equipe_whatsapp: ['5500055550001'] })
const EQ = '5500055550001', DONO = '5500055550000'
confere((await PB.pedidoBoloes(z, brt('2026-12-01T07:30'))) === null && (await msgsPara(z, EQ)).length === 0, '7h30: ainda não pede')
const r745 = await PB.pedidoBoloes(z, brt('2026-12-01T07:45'))
let mEq = await msgsPara(z, EQ)
confere(r745?.pediu && mEq.length === 1 && (await msgsPara(z, DONO)).length === 0, '7h45: pede pra EQUIPE (o dono não recebe quando tem equipe)', { r745, mEq })
confere(mEq[0]?.texto === 'Bom dia! Me manda aqui a lista ou as fotos dos bolões de hoje? Com ela eu monto o story do bolão do dia.', 'o texto: curto, "tu", sem emoji, e só promete o que está ligado (story; o atendimento está desligado)', mEq[0]?.texto)
await PB.pedidoBoloes(z, brt('2026-12-01T08:05'))
confere((await msgsPara(z, EQ)).length === 1, '8h05 (rotina de hora em hora): não repete')
await PB.pedidoBoloes(z, brt('2026-12-01T09:50'))
confere((await msgsPara(z, EQ)).length === 1, '9h50: ainda não lembra')
const r10 = await PB.pedidoBoloes(z, brt('2026-12-01T10:05'))
mEq = await msgsPara(z, EQ)
confere(r10?.lembrou && mEq.length === 2 && /^Ó, ainda não chegou a lista dos bolões de hoje\./.test(mEq[1].texto), '10h05 sem a lista: lembra uma vez', mEq.map(m => m.texto))
await PB.pedidoBoloes(z, brt('2026-12-01T11:05'))
confere((await msgsPara(z, EQ)).length === 2, '11h05: não lembra de novo')

console.log('\n=== Quarta 02/12: a lista chegou antes das 7h45')
await db.evento('boloes_do_dia', z.id, { data: '2026-12-02', itens: [{ jogo: 'Mega-Sena', preco_cota: 50 }], por: 'teste' })
await PB.pedidoBoloes(z, brt('2026-12-02T07:45')); await PB.pedidoBoloes(z, brt('2026-12-02T10:05'))
confere((await msgsPara(z, EQ)).length === 2, 'a lista já chegou: nem pedido nem lembrete')

console.log('\n=== Quinta 03/12: a lista chega às 9h')
await PB.pedidoBoloes(z, brt('2026-12-03T07:45'))
await db.evento('boloes_do_dia', z.id, { data: '2026-12-03', itens: [{ jogo: 'Quina', preco_cota: 25 }], por: 'teste' })
await PB.pedidoBoloes(z, brt('2026-12-03T10:05'))
confere((await msgsPara(z, EQ)).length === 3, 'pede às 7h45 e, com a lista chegando às 9h, não lembra às 10h')

console.log('\n=== Domingo, negócio sem a chave, sem equipe, e a rotina atrasada')
confere((await PB.pedidoBoloes(z, brt('2026-12-06T07:45'))) === null, 'domingo (o negócio não abre): não pede')
const semChave = await lot('Lotérica Sem Chave', { meta: { manha: { bolao: false } } })
confere((await PB.rotinaPedidoBoloes(brt('2026-12-01T07:45'))).every(f => f.negocio !== semChave.id), 'sem meta.manha.bolao: não pede (desligado por padrão)')
const doceria = await db.insere('negocios', { nome: 'Doceria', nicho: 'doceria', plano: 'completa', status: 'ativo', dono_whatsapp: '5500055551111', meta: { manha: { bolao: true } }, contexto: { produto: 'cookies' } })
confere((await PB.pedidoBoloes(doceria, brt('2026-12-01T07:45'))) === null, 'negócio que não vende bolão: não pede, mesmo com a chave')
const soDono = await lot('Lotérica Só Dono', { equipe_whatsapp: [], dono_whatsapp: '5500055552222' })
await PB.pedidoBoloes(soDono, brt('2026-12-01T07:45'))
confere((await msgsPara(soDono, '5500055552222')).length === 1, 'sem equipe cadastrada: o pedido vai pro dono')
const atrasada = await lot('Lotérica Atrasada', { equipe_whatsapp: ['5500055553333'], dono_whatsapp: '5500055553330' })
await PB.pedidoBoloes(atrasada, brt('2026-12-01T10:05')); await PB.pedidoBoloes(atrasada, brt('2026-12-01T11:05'))
confere((await msgsPara(atrasada, '5500055553333')).length === 1, 'rotina atrasada (primeira rodada às 10h05): manda só o pedido, sem lembrete em seguida')

console.log('\n=== Fora da janela de 24 h: fila + modelo maia_novidades')
const real = await lot('Lotérica Janela', { equipe_whatsapp: ['5551999990001'], dono_whatsapp: '5551999990000' })
await PB.pedidoBoloes(real, brt('2026-12-01T07:45'))
const cvReal = await db.um('conversas', { negocio_id: real.id, canal: 'dono', telefone: '5551999990001' })
const filaReal = (await db.lista('eventos', { negocio_id: real.id, tipo: 'fila_dono' })).filter(e => e.detalhe.conversa_id === cvReal.id && !e.detalhe.enviado)
const modeloReal = await db.lista('eventos', { negocio_id: real.id, tipo: 'modelo_dono' })
confere(filaReal.length === 1 && modeloReal.length === 1 && modeloReal[0].detalhe.conversa_id === cvReal.id, 'equipe fora da janela: o pedido fica na fila e sai o modelo aprovado (aqui sem WhatsApp configurado: só tenta)', { fila: filaReal.length, modelo: modeloReal.length })
confere(C.resumoDaFila([{ tipo: 'texto', texto: PB.textoPedido(real) }]) === 'o pedido da lista dos bolões de hoje', 'o modelo diz "novidades ... pra ti: o pedido da lista dos bolões de hoje"', C.resumoDaFila([{ tipo: 'texto', texto: PB.textoPedido(real) }]))
// o dono também tem coisa na fila na mesma manhã: o modelo dele sai (antes o modelo da equipe segurava o do dono por 6 h)
const cvDonoReal = await C.conversaDoDono(real)
await C.mandaTexto(cvDonoReal, 'Pauta de gravação da semana (08/12 a 12/12) teste')
const modelos2 = await db.lista('eventos', { negocio_id: real.id, tipo: 'modelo_dono' })
confere(modelos2.length === 2 && modelos2.some(e => e.detalhe.conversa_id === cvDonoReal.id), 'o modelo pro dono sai mesmo com o da equipe mandado na mesma manhã (6 h é por conversa)', modelos2.map(e => e.detalhe))
confere(C.resumoDaFila([{ tipo: 'texto', texto: 'Pauta de gravação da semana (08/12 a 12/12)' }]) === 'a pauta do que gravar pros posts da semana', 'a pauta tem nome próprio no modelo')
const descartou = await PB.descartaPedidoNaFila(real, cvReal.id)
confere(descartou === 1 && (await db.lista('eventos', { negocio_id: real.id, tipo: 'fila_dono' })).filter(e => e.detalhe.conversa_id === cvReal.id && !e.detalhe.enviado).length === 0, 'a lista chegou: o pedido que esperava na fila não sai mais')

console.log('\n=== A equipe escreve: a conversa DELA abre a janela de 24 h')
const eqNeg = await lot('Lotérica Equipe', { equipe_whatsapp: ['5500055554444'], dono_whatsapp: '5500055554440', meta: { stories: { ligado: false } } })
const cvEq0 = await C.conversa(eqNeg.id, 'dono', '5500055554444')
await D.recebeDoDono(eqNeg, { id: 'wamid-eq-1', from: '5500055554444', type: 'text', text: { body: 'bom dia, já vou mandar' } }, 'Ana')
const cvEq1 = await db.um('conversas', { id: cvEq0.id })
confere(cvEq1.janela_ate > new Date().toISOString() && cvEq1.nome === 'Ana', 'a conversa da pessoa da equipe fica com a janela aberta e o nome dela', cvEq1)

// ===================== 2. o histórico do Instagram (o estudo da lotérica, 11/11 a 30/11)
console.log('\n=== 2. Histórico do Instagram')
const post = (dia, tipo, caption, likes, comments = 0) => ({ id: 'm' + dia + likes, caption, media_type: tipo === 'foto' ? 'IMAGE' : 'VIDEO', media_product_type: tipo === 'reels' ? 'REELS' : 'FEED', timestamp: `2026-${dia}T15:00:00+0000`, like_count: likes, comments_count: comments, permalink: 'https://instagram.com/p/' + dia })
const ESTUDO = [
  post('11-11', 'reels', 'Rodrigo explica a TABELA DA CAIXA: 6 a 20 números e as chances', 70, 8),
  post('11-13', 'foto', 'A EQUIPE: se eu ganhar trago uma parte pra vocês', 32, 3),
  post('11-14', 'foto', 'Saiu aqui! Quina paga no balcão', 8),
  post('11-16', 'foto', 'Bolão da Mega: cotas de R$ 25 a R$ 150', 4),
  post('11-17', 'foto', 'Saiu aqui! Lotofácil premiada', 10),
  post('11-19', 'foto', 'Saiu aqui! Mais um prêmio pago', 5),
  post('11-20', 'foto', 'Bolão da Quina: cotas disponíveis', 3),
  post('11-21', 'reels', 'Saiu aqui! Prêmio da Dupla Sena', 6),
  post('11-23', 'reels', 'Mega da Virada mais de R$ 1 bilhão', 23),
  post('11-24', 'foto', 'Saiu aqui! Federal paga', 3),
  post('11-25', 'foto', 'Bolão da Lotofácil com cotas', 5),
  post('11-27', 'reels', 'Quina acumulada em 80 milhões? Como assim? Te explico', 42),
  post('11-27', 'reels', 'Passo a passo do bolão: escolhe, paga, durma e sonhe. E tu, já escolheu o teu?', 14, 5),
  post('11-30', 'foto', 'Rodrigo no Congresso dos Lotéricos', 32, 1),
]
const resumo = H.resumeHistorico(ESTUDO, brt('2026-11-30T20:00'))
confere(/TABELA DA CAIXA/.test(resumo.top5[0].texto) && resumo.top5.length === 5, 'o que mais engajou: a explicação da tabela (11/11) em 1º', resumo.top5)
confere(resumo.repetidos_fracos.some(x => x.assunto === 'saiu aqui' && x.vezes >= 5), '"Saiu aqui!" aparece como repetido e fraco', resumo.repetidos_fracos)
confere(resumo.nunca_usados.includes('carrossel') && !resumo.nunca_usados.includes('reels'), 'carrossel: formato nunca usado', resumo.nunca_usados)
confere(resumo.pergunta_no_fim && resumo.pergunta_no_fim.media_coment > resumo.pergunta_no_fim.media_coment_sem, 'legenda com pergunta no fim gera mais comentário', resumo.pergunta_no_fim)
const txtHist = H.textoDoHistorico(resumo)
confere(/Formato NUNCA usado \(vale testar\): carrossel/.test(txtHist) && /REPETIDO E FRACO.*"saiu aqui\.\.\."/.test(txtHist) && /NÃO repetir tema nem ângulo/.test(txtHist), 'o resumo em texto pra IA leva o top 5, o repetido e fraco, o formato novo e o que não repetir')
let leituras = 0
const ler = async () => { leituras++; return ESTUDO }
await H.historicoIG(z, { agora: brt('2026-11-30T20:00'), ler })
await H.historicoIG(z, { agora: brt('2026-12-03T09:00'), ler })
confere(leituras === 1, 'cache: lido 1 vez, vale por 7 dias (evento ig_historico)')
await H.historicoIG(z, { agora: brt('2026-12-08T09:00'), ler })
confere(leituras === 2, 'passou 7 dias: lê de novo')
const zErro = await lot('Lotérica Sem Permissão')
confere((await H.historicoIG(zErro, { ler: async () => { throw new Error('Meta: (#10) permission') } })) === null, 'erro da Meta (sem permissão): segue sem histórico, não quebra')

// ===================== 3. a pauta semanal
// 01/12: a pauta é MONTADA na quarta 8h e espera a equipe aprovar no painel; só aprovada vai pra loja, com o link da página
console.log('\n=== 3. Pauta da semana (quarta 02/12 8h → semana de 07/12, a equipe aprova)')
const msgsAntes = (await msgsPara(z, DONO)).length + (await msgsPara(z, EQ)).length
let rot = await P.rotinaPauta(brt('2026-12-02T07:05'))
confere(!rot.some(f => f.negocio === z.id && f.pauta), '7h05 de quarta: ainda não')
const iaAntes = pedidosIA.length
rot = await P.rotinaPauta(brt('2026-12-02T08:05'))
let pz = (await P.pautasDe(z.id))[0]
confere(rot.some(f => f.negocio === z.id && f.pauta === '2026-12-07') && pz?.detalhe?.dias?.join(',') === '2026-12-08,2026-12-10,2026-12-12', '8h05 de quarta: monta a pauta da semana de 07/12 (ter 08, qui 10, sáb 12)', { rot, dias: pz?.detalhe?.dias })
confere(pz?.detalhe?.status === 'aprovar_equipe' && (await msgsPara(z, DONO)).length + (await msgsPara(z, EQ)).length === msgsAntes, 'fica esperando a equipe aprovar: nada vai pra loja', pz?.detalhe?.status)
confere(typeof pz?.detalhe?.token === 'string' && pz.detalhe.token.length >= 30, 'tem o token longo e aleatório da página')
confere((await db.lista('eventos', { negocio_id: z.id, tipo: 'aviso_equipe' })).filter(e => /pauta da semana pra aprovar/.test(e.detalhe.titulo) && /\/maia\/pauta\//.test(e.detalhe.texto)).length === 1, 'a equipe é avisada que tem pauta pra aprovar, com o link da prévia')
confere((await P.pautaDoToken(pz.detalhe.token))?.id === pz.id && (await P.pautaDoToken('x'.repeat(32))) === null, 'acha a pauta pelo token (e token errado não acha nada)')
const ped = pedidosIA.slice(iaAntes).find(p => /PAUTA DE GRAVAÇÃO/.test(p.sis))
confere(ped && /COMEÇA PELO QUE FUNCIONA/.test(ped.sis) && /NÃO REPETE tema nem ângulo das últimas 3 semanas/.test(ped.sis) && /NUNCA usado/.test(ped.sis) && /pergunta simples/.test(ped.sis) && /oferta com lista de preço não vai pro feed/.test(ped.sis), 'o pedido da IA leva as regras gerais (o que funciona, não repetir, formato novo, pergunta, oferta fora do feed)')
confere(/NEGÓCIO DE JOGO\/APOSTA: só maiores de 18/.test(ped.sis) && /prêmio estimado/.test(ped.sis), 'lotérica: as regras de jogo (18+, "prêmio estimado", nunca "o que mais sai")')
confere(/HISTÓRICO DO INSTAGRAM/.test(ped.txt) && /TABELA DA CAIXA/.test(ped.txt) && /saiu aqui/.test(ped.txt) && /CUIDADOS DO RAMO: .*18 anos/.test(ped.txt), 'o pedido leva o histórico do Instagram e os cuidados do ramo', ped?.txt?.slice(0, 300))
confere(/"onde":"\.\.\."/.test(ped.txt) && /"fala":null/.test(ped.txt) && /"exemplo":"\.\.\."/.test(ped.txt) && /O ROTEIRO DE CADA ITEM/.test(ped.sis), 'o pedido da IA pede o roteiro da página (onde, quem, duração, fala, luz e som, exemplo)')
const tLonga = pz.detalhe.texto
confere(/1\) Terça, 08\/12 · vídeo curto\nPost 1\nO que gravar: .+\nComo: .+\nPor quê: .+/.test(tLonga) && /2\) Quinta, 10\/12 · 4 fotos pra carrossel/.test(tLonga) && /3\) Sábado, 12\/12 · vídeo curto/.test(tLonga), 'o texto guardado: dia, formato, o que gravar, como e por quê', tLonga)
confere(!/[\u{1F300}-\u{1FAFF}]/u.test(JSON.stringify(pz.detalhe.itens)), 'sem emoji (o da IA é tirado)')
confere(pz.detalhe.itens.every(i => i.duracao && i.luz_som), 'a IA não mandou duração nem luz: entra o padrão do formato', pz.detalhe.itens[0])
let html = await PG.htmlPauta(pz, z)
confere(/Prévia: esta página ainda não foi mandada/.test(html) && /<meta name="robots" content="noindex,nofollow">/.test(html) && /Semana de 08\/12 a 12\/12/.test(html), 'a página: prévia (antes de aprovar), noindex, o título da semana')
confere(['Post 1', 'Post 2', 'Post 3'].every(t => html.includes(t)) && /Como segurar o celular/.test(html) && /Em pé \(na vertical\)|em pé/i.test(html) && /Duração/.test(html) && /Luz e som/.test(html) && /Como mandar/.test(html) && /Grava até segunda, 07\/12/.test(html.replace(/<[^>]+>/g, '')), 'a página: um cartão por gravação (celular em pé, duração, luz e som) e o "como mandar" com o prazo')
confere(!/[\u{1F300}-\u{1FAFF}]/u.test(html) && /width=device-width/.test(html), 'a página: sem emoji, feita pro celular')
await P.rotinaPauta(brt('2026-12-02T15:05'))
confere((await P.pautasDe(z.id)).length === 1, '15h05: não monta de novo')

console.log('\n=== Quinta 12h sem aprovação: avisa a equipe uma vez (e nunca manda sozinha)')
await P.rotinaPauta(brt('2026-12-03T11:05'))
const cobra = async () => (await db.lista('eventos', { negocio_id: z.id, tipo: 'aviso_equipe' })).filter(e => /pauta da semana sem aprovação/.test(e.detalhe.titulo))
confere((await cobra()).length === 0, 'quinta 11h05: ainda não avisa')
await P.rotinaPauta(brt('2026-12-03T12:05')); await P.rotinaPauta(brt('2026-12-03T13:05'))
confere((await cobra()).length === 1 && (await msgsPara(z, DONO)).length + (await msgsPara(z, EQ)).length === msgsAntes && (await P.pautasDe(z.id))[0].detalhe.status === 'aprovar_equipe', 'quinta 12h05: avisa a equipe UMA vez; a loja não recebe nada', (await cobra()).length)

console.log('\n=== O painel: refazer, editar e aprovar')
const ia1 = pedidosIA.length
await P.refazPauta(pz.id, 'Guto', 'menos fala, mais a vitrine', brt('2026-12-03T14:00'))
confere(pedidosIA.slice(ia1).some(p => /A EQUIPE PEDIU PRA REFAZER: menos fala, mais a vitrine/.test(p.txt)) && (await P.pautasDe(z.id))[0].detalhe.token === pz.detalhe.token, 'refazer: a IA escreve de novo com o pedido da equipe, e o link continua o mesmo')
await P.equipeEditaPauta(pz.id, [{ n: 1, fala: 'Oi, eu sou o Rodrigo e vou te mostrar a tabela', onde: 'no balcão, com a vitrine atrás' }], 'Guto')
pz = (await P.pautasDe(z.id))[0]
confere(pz.detalhe.itens[0].fala === 'Oi, eu sou o Rodrigo e vou te mostrar a tabela' && pz.detalhe.itens[0].onde === 'no balcão, com a vitrine atrás' && pz.detalhe.itens[0].titulo === 'Post 1', 'editar: muda só o que veio (fala e onde do item 1)')
confere(/Fala sugerida/.test(await PG.htmlPauta(pz, z)) && /não precisa decorar/.test(await PG.htmlPauta(pz, z)), 'a página mostra a fala sugerida ("não precisa decorar")')
let erroEd = null; try { await P.equipeEditaPauta(pz.id, [{ n: 2, titulo: '' }], 'Guto') } catch (e) { erroEd = e.message }
confere(/título/.test(erroEd || ''), 'editar sem título: recusa')
const apr = await P.equipeAprovaPauta(pz.id, 'Guto', brt('2026-12-03T14:30'))
const tEq = (await msgsPara(z, EQ)).at(-1)?.texto || '', tDono = (await msgsPara(z, DONO)).at(-1)?.texto || ''
confere(apr.ok && tEq === tDono && new RegExp(`^A pauta de gravação da semana que vem está aqui: http\\S+/maia/pauta/${pz.detalhe.token}\\nGrava até segunda \\(07/12\\) e manda aqui mesmo\\.$`).test(tDono), 'aprovada: a loja recebe a mensagem curta com o link e o prazo', tDono)
pz = (await P.pautasDe(z.id))[0]
confere(pz.detalhe.status === 'aberta' && pz.detalhe.aprovada_por === 'Guto' && pz.detalhe.prazo === '2026-12-07', 'a pauta fica "aberta" (mandada), com quem aprovou e o prazo')
html = await PG.htmlPauta(pz, z)
confere(!/Prévia:/.test(html) && /segunda, 07\/12/.test(html), 'a página depois de aprovada: sem a faixa de prévia, com o prazo')
let erroAp = null; try { await P.equipeAprovaPauta(pz.id, 'Guto') } catch (e) { erroAp = e.message }
confere(/não está esperando aprovação/.test(erroAp || ''), 'aprovar de novo: recusa (não manda duas vezes)')
confere(C.resumoDaFila([{ tipo: 'texto', texto: tDono }]) === 'a pauta do que gravar pros posts da semana', 'fora da janela de 24 h, o modelo diz que é a pauta')

console.log('\n=== A trava: valor inventado')
const z2 = await lot('Lotérica Trava', { dono_whatsapp: '5500055556660', equipe_whatsapp: [] })
pautaRuim = 1
let ia0 = pedidosIA.length
const t1 = await P.pautaDaSemana(z2, { semana: 'proxima', agora: brt('2026-12-02T08:05') })
confere(t1.ok && pedidosIA.slice(ia0).filter(p => /PAUTA DE GRAVAÇÃO/.test(p.sis)).length === 2 && /CORRIGE: item 1: valor "R\$ 999"/.test(pedidosIA.at(-1).txt) && !/999/.test(t1.texto), 'R$ 999 que não está no contexto: a IA corrige antes de sair', t1.texto?.slice(0, 200))
const z3 = await lot('Lotérica Trava 2', { dono_whatsapp: '5500055557770', equipe_whatsapp: [] })
pautaRuim = 2
rot = await P.rotinaPauta(brt('2026-12-02T08:05'))
await (pautaRuim = 2, P.rotinaPauta(brt('2026-12-02T15:05')))
const avisos3 = (await db.lista('eventos', { negocio_id: z3.id, tipo: 'aviso_equipe' })).filter(e => /pauta da semana não saiu/.test(e.detalhe.titulo))
confere((await P.pautasDe(z3.id)).length === 0 && (await msgsPara(z3, '5500055557770')).length === 0 && avisos3.length === 1, 'errou 2 vezes: não manda nada, avisa a equipe UMA vez e tenta de novo na hora seguinte', { avisos: avisos3.length })
pautaRuim = 0
const negT = { nicho: 'lotérica', contexto: { zap: '(51) 99983-1949', bolao: { preco_cota: 405.4 }, virada: 'cota de R$ 3.139,56' } }
const trava = (t) => P.travaPauta(negT, [{ n: 1, titulo: t }]).length
confere(trava('cota R$ 999') === 1 && trava('cota R$ 405,40') === 0 && trava('cota de R$ 3.139,56.') === 0 && trava('cota de R$ 50') === 1, 'trava dos valores: o que está no contexto passa (405,40 = 405.4), o inventado não (o 999 do telefone não conta)')
confere(trava('a que mais sai na região') === 1 && trava('chance maior de ganhar') === 1 && trava('resultado garantido') === 1 && trava('o Rodrigo explica a tabela') === 0, 'trava das regras: "a que mais sai", chance maior e promessa')

console.log('\n=== A pauta extra desta semana (na mão, terça 01/12)')
const z4 = await lot('Lotérica Extra', { dono_whatsapp: '5500055558880', equipe_whatsapp: ['5500055558881'] })
const prev = await P.pautaDaSemana(z4, { semana: 'esta', previa: true, agora: brt('2026-12-01T10:00') })
confere(prev.previa && /^Pauta extra desta semana \(qui 03\/12 e sáb 05\/12\)/.test(prev.texto) && (await P.pautasDe(z4.id)).length === 0 && (await msgsPara(z4, '5500055558880')).length === 0, 'prévia: só o texto, não manda nem grava', prev.texto?.slice(0, 80))
const ex = await P.pautaDaSemana(z4, { semana: 'esta', agora: brt('2026-12-01T10:00'), por: 'equipe' })
confere(ex.ok && ex.pauta.detalhe.extra === true && ex.pauta.detalhe.dias.join(',') === '2026-12-03,2026-12-05' && ex.pauta.detalhe.status === 'aprovar_equipe' && (await msgsPara(z4, '5500055558881')).length === 0, 'a extra: só quinta 03 e sábado 05, e também espera a equipe aprovar (feita na mão não vai direto)', ex.pauta?.detalhe)
await P.equipeAprovaPauta(ex.pauta.id, 'equipe', brt('2026-12-01T10:30'))
const tEx = (await msgsPara(z4, '5500055558881')).at(-1)?.texto || ''
confere(/^A pauta de gravação do resto desta semana está aqui: \S+\nGrava até quarta \(02\/12\) e manda aqui mesmo\.$/.test(tEx), 'aprovada a extra: a mensagem curta com o link (prazo: véspera da quinta)', tEx)
const prox = await P.pautaDaSemana(z4, { semana: 'proxima', agora: brt('2026-12-01T10:00') })
confere(prox.ok && !prox.ja && prox.pauta.detalhe.semana === '2026-12-07', 'a da semana seguinte é outra pauta (a extra não segura a normal)')
confere((await P.pautaDaSemana(z4, { semana: 'proxima', agora: brt('2026-12-03T09:05') })).ja === true, 'a rotina de quinta acha a que foi mandada na mão e não repete')

console.log('\n=== Chegou material: marca o item')
const ag = brt('2026-12-04T15:00')
const v1 = await db.insere('midias', { negocio_id: z.id, tipo: 'video', path: `${z.id}/midias/tabela.mp4`, mime: 'video/mp4', descricao: 'vídeo do Rodrigo com a tabela' })
let an = await P.anotaNaPauta(z, v1, ag)
confere(an?.item === 1 && an?.dia === '2026-12-08', 'vídeo → o 1º item de vídeo que falta (terça)', an)
const fotos = []
for (let i = 1; i <= 4; i++) fotos.push(await db.insere('midias', { negocio_id: z.id, tipo: 'foto', path: `${z.id}/midias/passo${i}.jpg`, mime: 'image/jpeg', descricao: 'passo ' + i }))
for (const f of fotos.slice(0, 3)) await P.anotaNaPauta(z, f, ag)
let it2 = (await P.pautasDe(z.id))[0].detalhe.itens[1]
confere(!it2.recebido && it2.midia_ids.length === 3, 'carrossel com 3 fotos: ainda falta 1', it2)
await P.anotaNaPauta(z, fotos[3], ag)
it2 = (await P.pautasDe(z.id))[0].detalhe.itens[1]
confere(it2.recebido && it2.midia_ids.length === 4, 'a 4ª foto fecha o carrossel')

console.log('\n=== Lembrete de segunda 10h (uma vez)')
const antesL = (await msgsPara(z, DONO)).length
await P.rotinaPauta(brt('2026-12-07T09:30'))
confere((await msgsPara(z, DONO)).filter(m => /^Ó, da pauta/.test(m.texto)).length === 0, '9h30: ainda não')
await P.rotinaPauta(brt('2026-12-07T10:05'))
const lemb = (await msgsPara(z, DONO)).filter(m => /^Ó, da pauta/.test(m.texto))
confere(lemb.length === 1 && /Sábado 12\/12, vídeo curto: Post 3/.test(lemb[0].texto) && !/Terça|Quinta/.test(lemb[0].texto), 'lembra só o que falta (o sábado)', lemb[0]?.texto)
confere(/O passo a passo de cada um está aqui: \S+\/maia\/pauta\//.test(lemb[0]?.texto || ''), 'o lembrete leva o link da página')
confere((await msgsPara(z4, '5500055558881')).filter(m => /^Ó, da pauta/.test(m.texto)).length === 0, 'pauta ainda sem aprovação: a loja não recebe lembrete')
await P.rotinaPauta(brt('2026-12-07T11:05'))
confere((await msgsPara(z, DONO)).filter(m => /^Ó, da pauta/.test(m.texto)).length === 1, 'não lembra de novo')

// ===================== 4. a véspera: o post com o material da pauta
console.log('\n=== 4. A véspera (segunda 07/12 9h → post de terça 08/12)')
await db.insere('midias', { negocio_id: z.id, tipo: 'video', path: `${z.id}/midias/antigo.mp4`, mime: 'video/mp4', descricao: 'vídeo antigo da loja' })
await db.insere('midias', { negocio_id: z.id, tipo: 'foto', path: `${z.id}/midias/fachada.jpg`, mime: 'image/jpeg', descricao: 'fachada' })

// a rotina de segunda 10h05 acima já montou a véspera? (montaVespera roda das 9h às 14h)
let postsTer = (await S.posts(z.id)).filter(p => p.detalhe.quando.startsWith('2026-12-08'))
if (!postsTer.length) { await P.montaVespera(z, brt('2026-12-07T09:05')); postsTer = (await S.posts(z.id)).filter(p => p.detalhe.quando.startsWith('2026-12-08')) }
confere(postsTer.length === 1 && postsTer[0].detalhe.tipo === 'reels' && postsTer[0].detalhe.midias[0].caminho.endsWith('tabela.mp4'), 'terça: 1 reels com o vídeo gravado pra pauta (não o que a IA escolheu)', postsTer.map(p => [p.detalhe.tipo, p.detalhe.midias.map(m => m.caminho)]))
const pecaTer = await db.um('pecas', { id: postsTer[0]?.detalhe?.peca_id })
confere(pecaTer?.status === 'revisao_equipe', 'vai pra revisão da equipe (depois o 👍 do dono)')
const pedGrade = pedidosIA.filter(p => /posts ORGÂNICOS/.test(p.sis)).at(-1)
confere(/ASSUNTO DA PAUTA \(foi pra isso que gravaram\): Post 1/.test(pedGrade?.txt || '') && /tabela\.mp4|gravado pra este post/.test(pedGrade?.txt || ''), 'a legenda sai do assunto da pauta')
await P.montaVespera(z, brt('2026-12-07T11:05'))
confere((await S.posts(z.id)).filter(p => p.detalhe.quando.startsWith('2026-12-08')).length === 1, 'rodar de novo na véspera não duplica')
await P.montaVespera(z, brt('2026-12-09T09:05'))
const postsQui = (await S.posts(z.id)).filter(p => p.detalhe.quando.startsWith('2026-12-10'))
confere(postsQui.length === 1 && postsQui[0].detalhe.tipo === 'carrossel' && postsQui[0].detalhe.midias.every(m => /passo\d\.jpg$/.test(m.caminho)), 'quinta: o carrossel com as 4 fotos da pauta', postsQui.map(p => [p.detalhe.tipo, p.detalhe.midias.map(m => m.caminho)]))
await P.montaVespera(z, brt('2026-12-11T09:05'))
const postsSab = (await S.posts(z.id)).filter(p => p.detalhe.quando.startsWith('2026-12-12'))
const avisoSab = (await db.lista('eventos', { negocio_id: z.id, tipo: 'aviso_equipe' })).filter(e => /post sem o material da pauta/.test(e.detalhe.titulo))
confere(postsSab.length === 1 && avisoSab.length === 1, 'sábado sem o material da pauta: usa o melhor que tem e avisa a equipe', { posts: postsSab.length, avisos: avisoSab.length })
confere((await G.gradesDaSemana(brt('2026-12-10T10:00'))).every(r => r.negocio !== z.id), 'com a pauta ligada, a grade de quinta 10h não monta a semana inteira desse negócio')
const grande = P.emPartes('Pauta de gravação\n\n' + Array.from({ length: 3 }, (_, i) => `${i + 1}) ` + 'x'.repeat(1700)).join('\n\n'))
confere(grande.length === 2 && grande.every(p => p.length <= 3800) && /^Pauta/.test(grande[0]) && /^3\)/.test(grande[1]), 'pauta maior que o limite do WhatsApp sai em partes, quebrando entre os itens', grande.map(p => p.length))

const ok = placar.filter(Boolean).length
console.log(`\n${ok}/${placar.length} ok`)
process.exit(ok === placar.length ? 0 : 1)
