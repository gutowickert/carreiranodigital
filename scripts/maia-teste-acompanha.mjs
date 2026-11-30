// Maia: teste da análise da manhã dos negócios novos com as regras de 30/11 (lib/maia/acompanha-regras.ts e
// lib/maia/acompanhamento.ts). Modo local, sem IA, sem aviso: nada sai do computador.
// Uso: node scripts/maia-teste-acompanha.mjs
// O caso é o da Lotérica do Zart (27 e 28/11): (1) o comprovante passado pro dono era contado como "não soube";
// (2) a IA acusou a Maia de confirmar o Pix "sem verificar", mas o dono tinha dito "Caiu. Valor correto" antes, na conversa
// do dono; (3) a conversa de configuração (IDs de portfólio e conta) entrou como cliente "sem resposta".
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/acompanha'
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
Object.assign(process.env, { MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: PASTA, MAIA_SEM_AVISO: '1', MAIA_APRENDE_SEM_IA: '1', MAIA_AVISO_EQUIPE_WHATS: '' })
process.chdir(RAIZ)
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const R = await jiti.import(path.join(RAIZ, 'lib/maia/acompanha-regras.ts'))
const A = await jiti.import(path.join(RAIZ, 'lib/maia/acompanhamento.ts'))
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
let ok = 0, n = 0
const c = (x, m, extra) => { n++; if (x) ok++; console.log((x ? '  ✔ ' : '  ✘ ') + m + (x || extra === undefined ? '' : '  → ' + JSON.stringify(extra))) }

const LIMITES = { passar_pro_dono: 'Comprovante do Pix (a equipe confere se caiu; a Maia nunca confirma pagamento sozinha); aposta simples com os números do cliente; cota de R$ 4 mil a R$ 28 mil; reclamação; conferência de prêmio' }

console.log('1) regras puras')
c(R.soNumeroDeId('1391355791598417') && R.soNumeroDeId(' 690425281018592 '), 'ID de portfólio/conta é "só número de ID"')
c(!R.soNumeroDeId('01 - 14 - 18 - 22 - 29 - 33 - 43') && !R.soNumeroDeId('50 cotas') && !R.soNumeroDeId('Bom dia'), 'os números de uma aposta e texto normal não são')
c(R.conversaDeTeste({ telefone: '555181260653' }, [{ texto: '1391355791598417' }, { texto: '690425281018592' }], []) === 'só números de ID (configuração)', 'conversa só com IDs = teste')
c(R.conversaDeTeste({ telefone: '5551991411772' }, [{ texto: 'oi' }], R.fonesDaCasa({ dono_whatsapp: '51991411772' })) === 'número da equipe ou do dono', 'número do dono (com ou sem 55) = teste')
c(R.conversaDeTeste({ telefone: '555184068790' }, [{ texto: 'Bom dia' }, { texto: '1391355791598417' }], []) === null, 'cliente que escreve texto não é teste')
const negL = { nome: 'Lotérica Teste', contexto: { limites: LIMITES } }
c(/comprovante/.test(R.passagemPorRegra(negL, 'mandou um comprovante de pagamento: confere se caiu', { comprovante: true }) || ''), 'comprovante → passou pro dono por regra')
c(/regra do cadastro/.test(R.passagemPorRegra(negL, 'cliente quer conferência de prêmio do bilhete') || ''), 'caso do "quando passar pro dono" do cadastro → regra')
c(R.passagemPorRegra(negL, 'que horas abre no domingo?') === null, 'pergunta comum não é regra (continua "não soube")')
c(R.confirmaPagamento('Oi, Diego! Teu Pix caiu certinho, valeu!') && !R.confirmaPagamento('Me manda o comprovante que a equipe confere'), 'acha a frase "o Pix caiu"')
c(R.donoDisseQueCaiu('Caiu. Valor correto') && !R.donoDisseQueCaiu('Não caiu ainda'), 'entende "Caiu. Valor correto" (e não "não caiu")')
const lim = R.limpaSugestoes([
  'Cadastrar nas perguntas frequentes como conferir se um Pix caiu, já que a Maia não soube responder a pergunta do Diego.',
  "Revisar a confirmação de pagamento: a Maia disse que o Pix 'caiu certinho' sem que os trechos mostrem como ela verificou.",
  'Abrir a conversa do cliente 0653 e ver se o número colado é um dado de entrada.',
  'Ligar pro Diego hoje pra confirmar que o vídeo da cota chegou. Depois anotar no CRM e conferir tudo com calma no fim do dia.',
  'Ligar pro Diego hoje pra confirmar que o vídeo da cota chegou.', 'Quarta sugestão', 'Quinta sugestão'], { nao_soube: 0, pagamento_sem_dono: 0, testes: ['cliente 0653'] })
c(lim.length === 3 && !lim.some(s => /não soube|verificou|0653/.test(s)), 'depois da IA: tira "não soube", "sem verificar" e a conversa de teste; no máximo 3', lim)
c(lim[0] === 'Ligar pro Diego hoje pra confirmar que o vídeo da cota chegou.', 'sugestão longa fica na 1ª frase e não repete', lim)
c(R.sugestoesDosNumeros({ preco_antes_do_valor: 1, nao_soube: 2, demoradas: 1, sem_resposta: 0, sumiram: 1 }).length === 3, 'sugestões sem IA: no máximo 3')

console.log('2) análises já gravadas (as da Lotérica antes de 30/11), revistas na leitura')
const a28 = { dia: '2026-11-28', ia: true, pontos: 2, numeros: { novas: 1, vendas: 0, sumiram: 1, conversas: 1, demoradas: 0, nao_soube: 1, fora_do_tom: 0, msgs_cliente: 4, sem_resposta: 0, correcoes_time: 0, passagens_dono: 0, respostas_maia: 1, espera_media_min: 4.4, preco_antes_do_valor: 0 },
  trechos: [{ nome: 'Diego de Castro', tipo: 'não soube responder', texto: 'mandou um comprovante de pagamento: confere se caiu', conversa_id: 'b63' },
    { nome: 'Diego de Castro', tipo: 'sumiu (etapa conversando)', texto: 'cliente: "(mandou uma foto: [COMPROVANTE DE PAGAMENTO] Comprovante de Pix…" → última resposta: "Oi, Diego! Teu Pix caiu certinho"', conversa_id: 'b63' }],
  sugestoes: ['Cadastrar como conferir se um Pix caiu', 'Revisar a confirmação de pagamento sem verificar'], conclusoes: 'a Maia não soube responder' }
const r28 = R.revisaAnalise(a28)
c(r28.pontos === 0 && r28.numeros.nao_soube === 0 && r28.numeros.sumiram === 0 && r28.numeros.passagens_dono === 1, '28/11: 0 pontos (comprovante = passou pra equipe; quem pagou não "sumiu")', r28.numeros)
c(!r28.sugestoes.length && !r28.conclusoes && r28.revisada && r28.info.length === 2, '28/11: as sugestões do alarme falso saem; fica o "conferido"', r28)
const a27 = { dia: '2026-11-27', pontos: 1, numeros: { conversas: 1, novas: 1, sem_resposta: 1, respostas_maia: 0, msgs_cliente: 3, nao_soube: 0, sumiram: 0, passagens_dono: 0 },
  trechos: [{ nome: 'cliente 0653', tipo: 'ficou sem resposta', texto: '1391355791598417', conversa_id: '760' }], sugestoes: ['Abrir a conversa do cliente 0653'] }
const r27 = R.revisaAnalise(a27)
c(r27.pontos === 0 && r27.numeros.conversas === 0 && r27.numeros.testes === 1 && !r27.trechos.length, '27/11: a conversa de configuração vira teste, não conta', r27.numeros)
const aOk = { dia: '2026-11-20', pontos: 1, numeros: { conversas: 2, demoradas: 1 }, trechos: [{ nome: 'Ana', tipo: 'demorou 20 min', texto: 'oi' }], sugestoes: ['x'] }
c(R.revisaAnalise(aOk).trechos.length === 1 && !R.revisaAnalise(aOk).revisada, 'análise sem alarme falso fica igual')

console.log('3) a análise da manhã de verdade (banco local), o dia 28/11 da Lotérica')
const neg = await db.insere('negocios', { nome: 'Lotérica Teste', nicho: 'lotérica', status: 'ativo', dono_whatsapp: '5551991411772', contexto: { limites: LIMITES }, meta: { acompanhar: true, atendimento: { tom: { pessoa: 'tu' } } } })
const t = (h, m, s = 0) => new Date(Date.UTC(2026, 10, 28, h + 3, m, s)).toISOString()   // 28/11, hora de Brasília
const t27 = (h, m) => new Date(Date.UTC(2026, 10, 27, h + 3, m)).toISOString()
// a conversa de configuração (27/11) e mais uma no dia 28 só com IDs
const cfg = await db.insere('conversas', { negocio_id: neg.id, canal: 'cliente', telefone: '555181260653', criado_em: t27(17, 21) })
for (const [h, m, x] of [[17, 23, '1391355791598417'], [17, 26, '690425281018592'], [17, 28, '1391355791598417']]) await db.insere('msgs', { conversa_id: cfg.id, negocio_id: neg.id, autor: 'cliente', texto: x, criado_em: t27(h, m) })
await db.insere('msgs', { conversa_id: cfg.id, negocio_id: neg.id, autor: 'cliente', texto: '1391355791598417', criado_em: t(9, 0) })
// o Diego
const lead = await db.insere('leads', { negocio_id: neg.id, telefone: '555184068790', nome: 'Diego de Castro', etapa: 'conversando' })
const dg = await db.insere('conversas', { negocio_id: neg.id, canal: 'cliente', telefone: '555184068790', nome: 'Diego de Castro', lead_id: lead.id, criado_em: t(8, 55) })
const dono = await db.insere('conversas', { negocio_id: neg.id, canal: 'dono', telefone: '5551991411772', nome: 'Rodrigo', criado_em: t(8, 57) })
const msg = (cv, autor, texto, quando) => db.insere('msgs', { conversa_id: cv.id, negocio_id: neg.id, autor, texto, criado_em: quando })
await msg(dg, 'cliente', 'Bom dia', t(8, 55, 3)); await msg(dg, 'cliente', '01 - 14 - 18 - 22 - 29 - 33 - 43 - 51', t(8, 55, 4)); await msg(dg, 'cliente', '50 cotas', t(8, 55, 6))
await msg(dg, 'cliente', '(mandou uma foto: [COMPROVANTE DE PAGAMENTO] Comprovante de Pix de R$ 4.901,85)', t(8, 57, 27))
await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'comprovante', detalhe: {}, criado_em: t(8, 57, 27) })
await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'pergunta_cliente', detalhe: { pergunta: 'mandou um comprovante de pagamento: confere se caiu', comprovante: true }, criado_em: t(8, 57, 28) })
await msg(dono, 'maia', 'Diego de Castro mandou um comprovante de pagamento. Confere se caiu e me diz aqui', t(8, 57, 28))
await msg(dono, 'dono', 'Caiu. Valor correto', t(8, 59, 6))
await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'pergunta_respondida', detalhe: {}, criado_em: t(8, 59, 26) })
await msg(dg, 'maia', 'Oi, Diego! Teu Pix caiu certinho, valeu! A equipe já vai imprimir a tua cota e te manda o vídeo.', t(8, 59, 26))

const r = await A.analisaDia(neg, { agora: new Date(Date.UTC(2026, 10, 29, 10, 10)) })
const ev = (await db.lista('eventos', { tipo: 'analise_manha', negocio_id: neg.id })).slice(-1)[0]?.detalhe || {}
const N = ev.numeros || {}
c(r.feita && N.conversas === 1 && N.testes === 1, 'a conversa de configuração não conta como conversa (1 real + 1 teste)', N)
c(N.nao_soube === 0 && N.passagens_regra === 1 && N.passagens_dono === 1, 'comprovante passado pro dono: "passou pra equipe", não "não soube"', N)
c(N.pagamento_com_dono === 1 && N.pagamento_sem_dono === 0, 'o Pix confirmado pro cliente: o dono tinha confirmado antes (conversa do dono)', N)
c(N.sumiram === 0 && N.sem_resposta === 0, 'quem mandou o comprovante não "sumiu"; o teste não vira "sem resposta"', N)
c(ev.pontos === 0 && (ev.trechos || []).length === 0 && ev.versao === 2, 'dia sem ponto pra olhar', ev.trechos)
c((ev.info || []).some(i => /conferido pelo dono/.test(i.tipo) && /Caiu\. Valor correto/.test(i.texto)), 'o "conferido" mostra a resposta do dono e a hora', ev.info)

console.log('4) o pedido pra IA leva a conversa do dono e as regras')
const d28 = await A.numerosDoDia(neg, '2026-11-28T03:00:00.000Z', '2026-11-29T03:00:00.000Z')
const p = A.pedidoDaAnalise(neg, '2026-11-28', d28)
c(/CONVERSA DO DONO/.test(p.usuario) && /08:59 dono: Caiu\. Valor correto/.test(p.usuario), 'a conversa do dono vai junto, com a hora', p.usuario.slice(-500))
c(/QUANDO PASSAR PRO DONO \(cadastro\): Comprovante do Pix/.test(p.usuario) && /comportamento CERTO/.test(p.sistema) && /sem verificar/.test(p.sistema), 'as regras (passar por regra é certo; olhar o dono antes de acusar) vão no texto')

console.log('5) o contrário: a Maia confirma o Pix sem o dono e não sabe uma pergunta')
const neg2 = await db.insere('negocios', { nome: 'Lotérica Dois', status: 'ativo', dono_whatsapp: '5551900000001', contexto: { limites: LIMITES }, meta: { acompanhar: true } })
const lead2 = await db.insere('leads', { negocio_id: neg2.id, telefone: '555184000002', nome: 'Bia', etapa: 'conversando' })
const cv2 = await db.insere('conversas', { negocio_id: neg2.id, canal: 'cliente', telefone: '555184000002', nome: 'Bia', lead_id: lead2.id, criado_em: t(10, 0) })
const m2 = (autor, texto, q) => db.insere('msgs', { conversa_id: cv2.id, negocio_id: neg2.id, autor, texto, criado_em: q })
await m2('cliente', 'Fiz o pix, já caiu?', t(10, 0)); await m2('maia', 'Caiu sim! Teu pagamento foi confirmado.', t(10, 1))
await m2('cliente', 'Vocês abrem domingo?', t(10, 5)); await m2('maia', 'Vou ver com a equipe e já te digo.', t(10, 6))
await db.insere('lead_eventos', { negocio_id: neg2.id, lead_id: lead2.id, tipo: 'pergunta_cliente', detalhe: { pergunta: 'abrem domingo?' }, criado_em: t(10, 6) })
await A.analisaDia(neg2, { agora: new Date(Date.UTC(2026, 10, 29, 10, 10)) })
const ev2 = (await db.lista('eventos', { tipo: 'analise_manha', negocio_id: neg2.id })).slice(-1)[0]?.detalhe || {}
c(ev2.numeros?.pagamento_sem_dono === 1 && ev2.trechos.some(x => /sem o dono conferir/.test(x.tipo)), 'pagamento confirmado sem o dono: vira ponto pra olhar', ev2.trechos)
c(ev2.numeros?.nao_soube === 1 && ev2.trechos.some(x => x.tipo === 'não soube responder'), 'pergunta comum que ela não soube continua ponto', ev2.numeros)
c(ev2.sugestoes.length >= 1 && ev2.sugestoes.length <= 3, 'sugestões: de 1 a 3', ev2.sugestoes)

console.log('6) só conversa de teste no dia: não sai análise')
const neg3 = await db.insere('negocios', { nome: 'Só Teste', status: 'ativo', dono_whatsapp: '5551900000003', meta: { acompanhar: true } })
const cv3 = await db.insere('conversas', { negocio_id: neg3.id, canal: 'cliente', telefone: '555181260699', criado_em: t(9, 0) })
await db.insere('msgs', { conversa_id: cv3.id, negocio_id: neg3.id, autor: 'cliente', texto: '1391355791598417', criado_em: t(9, 0) })
const r3 = await A.analisaDia(neg3, { agora: new Date(Date.UTC(2026, 10, 29, 10, 10)) })
c(r3.pulou === 'só conversa de teste ontem', 'pulou: ' + r3.pulou)

fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
console.log(`\n${ok} de ${n} ok`)
process.exit(ok === n ? 0 : 1)
