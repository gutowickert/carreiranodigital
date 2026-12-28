// Maia: os BOLÕES DO DIA da lotérica (28/11, Lotérica do Zart).
// Toda manhã alguém da equipe manda pro número da Maia a lista (texto) ou a arte (foto) dos bolões do dia. A Maia lê com a IA,
// grava o evento 'boloes_do_dia' e passa a atender só com essa lista. "Esgotou o de 10" marca o item como esgotado.
// A lista do dia também vira o story do bolão do dia (stories.ts, bolaoDoDiaChegou).
import { createHash } from 'node:crypto'
import { maiaDb as db } from './db'
import { emJson } from './ia'
import { doNeg } from './artigo'
import { horaLocal, fusoDo, podeFalar } from './horario'
import { premioDasMsgs, doJogo } from './premio-codigo'
import { lotericaDo } from './ramo'

export type Bolao = { recebido?: string | null; hash?: string | null; jogo: string; concurso?: string | null; sorteio?: string | null; premio_estimado?: string | null; numeros_por_jogo?: number | null; jogos?: number | null; cotas?: number | null; preco_cota?: number | null; obs?: string | null; esgotado?: boolean; foto?: string | null }

const semAc = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)

// só negócio de bolão: nicho lotérica, ou o cadastro fala de bolão
// 12/12 (ramo.ts): o ramo decide primeiro (lotérica sim; advocacia, ótica etc. nunca). Sem ramo definido, como era
export const vendeBolao = (neg: any) => { const l = lotericaDo(neg); return l !== null ? l : /loter/.test(semAc(neg?.nicho)) || /bolao|boloes/.test(semAc(JSON.stringify(neg?.contexto || {}))) }
const JOGOS = /\b(mega|quina|lotofacil|lotomania|timemania|dupla ?sena|dia de sorte|super ?sete|milionaria|federal|loteca|virada)\b/

// "esgotou o de 10", "acabou o bolão da quina", "o de 25 esgotou"
export function ehEsgotou(neg: any, texto: string) {
  if (!vendeBolao(neg)) return false
  const s = semAc(texto)
  return /\b(esgot\w*|acabou|acabaram|nao tem mais|nao temos mais|nao ha mais|nao tem mais cota|sem cota|vendeu tudo|vendemos tudo|zerou|zeraram|nao ofere\w* mais|para\w* de oferecer|tira\w* (da lista|da venda|de oferecer))\b/.test(s) && s.length < 200   // 10/12: "não ofereça mais" também; 01/12: "não temos mais bolão da Timemania" não tirava da venda
}

// a lista do dia: texto com bolão + jogo + (cotas ou preço), ou a foto da arte (descrição com bolão/jogo/cota)
export function ehListaDeBoloes(neg: any, texto: string) {
  if (!vendeBolao(neg)) return false
  const s = semAc(texto)
  if (ehEsgotou(neg, texto)) return true
  const temJogo = JOGOS.test(s)
  const temValor = /r\$\s*\d|\bcotas?\b|\bdezenas?\b|\bnumeros\b/.test(s)
  const pareceLista = /\bbol(ao|oes)\b/.test(s) || /\b(hoje|do dia)\b/.test(s)
  // foto: o recebeDoDono já descreveu ("(mandou uma foto: ...)"); se a descrição fala de bolão/jogo e cota, é a arte do dia
  if (/^\(mandou uma foto/.test(s)) return temJogo && (/\bbol(ao|oes)\b|\bcotas?\b/.test(s))
  return temJogo && temValor && pareceLista
}

// 01/12 (Lotérica do Zart): a Amanda manda 8 artes de uma vez. Cada foto é lida ao mesmo tempo e cada uma gravava a lista
// "de antes" sem as outras (a última apagava as anteriores). Agora a lista de hoje é montada com TODOS os eventos do dia, na
// ordem: foto SOMA (troca o mesmo bolão), lista em texto ou "esgotou" SUBSTITUI a lista inteira.
export async function boloesDeHoje(neg: any): Promise<{ data: string; itens: Bolao[]; criado_em?: string; evento_id?: any } | null> {
  const evs = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 60 }))
    .filter((x: any) => x.detalhe?.data === hojeBR()).reverse()
  if (!evs.length) return null
  let itens: Bolao[] = []
  for (const e of evs) {
    const novos: Bolao[] = e.detalhe?.itens || []
    if (e.detalhe?.foto) {
      const daFoto = novos.filter(b => b.foto === e.detalhe.foto)
      const lidos = daFoto.length ? daFoto : novos
      const ch = new Set(lidos.map(chave))
      itens = [...itens.filter(b => !ch.has(chave(b))), ...lidos]
    } else itens = novos
  }
  const ult = evs[evs.length - 1]
  return { data: ult.detalhe.data, itens, criado_em: ult.criado_em, evento_id: ult.id }
}
// o último registro de bolão de hoje (pra saber se chegou outro depois)
export async function ultimoBolaoId(neg: any) {
  const e = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
  return e?.id ?? null
}
// a confirmação de tudo que chegou (uma mensagem só, depois da última foto)
export const textoConfirmacao = (itens: Bolao[]) => {
  const v = itens.filter(b => !b.esgotado)
  return v.length ? `Anotei os bolões de hoje (${v.length}): ${v.map(nomeCurto).join('; ')}. Tá certo? Se algum esgotar, me avisa aqui ("esgotou o de R$ 25").` : 'Não achei bolão à venda nessas artes. Me manda de novo ou escreve em texto.'
}

const SIS = 'Tu lês a lista de bolões de loteria que a equipe de uma lotérica mandou (texto, foto da arte ou foto do RECIBO/BILHETE do bolão). Extrai cada bolão exatamente como está escrito, sem inventar nada. PREÇO DA COTA = o valor que o cliente paga por uma cota, COM a tarifa: num recibo da Caixa é o "PREÇO TOTAL" (valor da cota + tarifa de serviço), NUNCA só o "valor da cota" sem a tarifa (ex.: valor da cota R$ 18,66 + tarifa R$ 6,53 = preço total R$ 25,19 → preco_cota 25.19). Num recibo, cotas = o total de cotas do bolão ("cota 4/17" → 17) e numeros_por_jogo = quantos números tem cada jogo. Campo que não aparece fica null. Números em reais viram número (R$ 25 → 25; R$ 405,40 → 405.4). Prêmio estimado fica como texto ("R$ 82 milhões"). Bolão do concurso ESPECIAL DA VIRADA (sorteio em 1º/01 às 11h, apostas até 31/12 às 22h; o recibo pode trazer 31/12 ou 01/01, ou a arte fala em Virada): jogo = "Mega da Virada".'
const FORMATO = `Devolve {"itens":[{"jogo":"Mega-Sena","concurso":null,"sorteio":"29/11","premio_estimado":"R$ 82 milhões","numeros_por_jogo":10,"jogos":1,"cotas":34,"preco_cota":50,"obs":null}]}`

// 28/11 (Guto: "a menina vai enviar as fotos dos bolões do dia, que precisam ser adicionadas às artes de story"): cada bolão lido de
// uma foto guarda o caminho dela (foto), e o story do bolão usa a foto. Foto nova no mesmo dia SOMA na lista (ela pode mandar uma
// foto por bolão); o mesmo bolão (jogo + números + preço da cota) é trocado pelo mais novo. Lista em texto troca a lista inteira,
// mas o bolão que já tinha foto continua com ela.
const chave = (b: Bolao) => [semAc(b.jogo).replace(/[^a-z0-9+]/g, ''), b.numeros_por_jogo ?? '', b.preco_cota ?? ''].join('|')
export async function registraBoloes(neg: any, d: { texto: string; imagem?: { b64: string; mime: string } | null; foto?: string | null; contexto?: string }, por: string): Promise<any> {
  const hoje = await boloesDeHoje(neg)
  // "esgotou o de X" / "não ofereça mais": 10/12 olha as DUAS listas (do dia e da Virada) junto com a conversa logo antes
  if (ehEsgotou(neg, d.texto) && !d.imagem) { const r = await marcaEsgotados(neg, d.texto, d.contexto || '', por); if (r) return r }
  const r = await emJson<{ itens: Bolao[] }>(SIS, `${d.imagem ? 'A foto é a arte dos bolões do dia.' : ''}\nTEXTO DA EQUIPE: ${d.texto}\n\n${FORMATO}`, d.imagem ? [d.imagem] : [], { uso: { tipo: 'dono', negocio_id: neg.id } })
  const lidosTodos: Bolao[] = (r.itens || []).filter(b => b && b.jogo).map(b => ({ ...b, esgotado: false, foto: d.foto || null }))
  if (!lidosTodos.length) return { ok: false, itens: [], resposta: 'Não consegui ler os bolões dessa mensagem. Manda em texto, um por linha: jogo, números, cotas e preço da cota.' }
  // 02/12 (Zart, Amanda e Rodrigo: "a Maia precisa mandar as fotos do bolão da Mega da Virada e dos bolões do dia, separados"):
  // bolão da VIRADA não entra na lista do dia; vai pra lista da Virada, que vale até o fim das apostas (31/12 às 22h; o sorteio é 1º/01 às 11h) sem precisar mandar todo dia
  const daVirada = lidosTodos.filter(ehVirada), lidos = lidosTodos.filter(b => !ehVirada(b))
  let respVirada = ''
  if (daVirada.length) {
    // 10/12: a mesma arte mandada de novo não entra repetida; "no lugar" / "outra numeração" tira o antigo igual da venda
    const hash = d.imagem?.b64 ? createHash('md5').update(d.imagem.b64).digest('hex') : null
    const trocar = TROCA.test(semAc(`${d.contexto || ''} ${d.texto}`))
    const sx = await somaVirada(neg, daVirada.map(b => ({ ...b, hash, recebido: hojeBR() })), d.texto, por, trocar)
    const v = sx.itens, aVenda = [...new Set(v.filter(b => !b.esgotado).map(nomeCurto))]
    respVirada = sx.repetida ? `Essa arte da Virada eu já tinha, segue igual. Da Virada estou oferecendo: ${aVenda.join('; ') || 'nenhum'}.`
      : `Anotei ${sx.trocou.length ? `o bolão novo da Virada no lugar do antigo (${[...new Set(sx.trocou.map(nomeCurto))].join('; ')}, que não ofereço mais)` : 'os bolões da Mega da Virada'}. Da Virada estou oferecendo: ${aVenda.join('; ') || 'nenhum'}. Ficam valendo até o sorteio. Se algum esgotar, me avisa ("esgotou a Virada de R$ 405").`
    if (!lidos.length) return { ok: true, itens: hoje?.itens || [], virada: v, soVirada: true, resposta: respVirada }
  }
  const antes = hoje?.itens || []
  let itens: Bolao[]
  if (d.foto && antes.length) {
    const novas = new Set(lidos.map(chave))
    itens = [...antes.filter(b => !novas.has(chave(b))), ...lidos]
  } else itens = lidos.map(b => ({ ...b, foto: b.foto || antes.find(a => chave(a) === chave(b))?.foto || null }))
  await db.evento('boloes_do_dia', neg.id, { data: hojeBR(), itens, fonte: d.texto.slice(0, 500), por, ...(d.foto ? { foto: d.foto } : {}) })
  const somou = itens.length > lidos.length
  if (respVirada) return { ok: true, itens, resposta: respVirada + ' ' + (somou ? `A lista de hoje ficou com ${itens.length}: ${itens.map(nomeCurto).join('; ')}.` : `Recebi também ${itens.length} ${itens.length === 1 ? 'bolão' : 'bolões'} de hoje: ${itens.map(nomeCurto).join('; ')}.`) }
  return { ok: true, itens, resposta: somou
    ? `Recebi ${lidos.length === 1 ? 'o bolão' : `${lidos.length} bolões`} dessa foto: ${lidos.map(nomeCurto).join('; ')}. A lista de hoje ficou com ${itens.length}: ${itens.map(nomeCurto).join('; ')}. Tá certo? Se algum esgotar, me avisa aqui ("esgotou o de R$ 50").`
    : `Recebi ${itens.length} ${itens.length === 1 ? 'bolão' : 'bolões'} de hoje: ${itens.map(nomeCurto).join('; ')}. Tá certo? Se algum esgotar, me avisa aqui ("esgotou o de R$ 50").` }
}

const reais = (v: any) => (v == null ? '' : 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(',00', ''))
export const nomeCurto = (b: Bolao) => [b.jogo, b.numeros_por_jogo ? `${b.jogos && b.jogos > 1 ? b.jogos + ' jogos de ' : ''}${b.numeros_por_jogo} números` : '', b.preco_cota != null ? reais(b.preco_cota) : ''].filter(Boolean).join(' ')
// 06/12: a mesma linha (4 bilhetes iguais da Virada) aparece 1 vez só pra IA
// 24/12 (Zart): são 4 bolões de 20 números, cada um com os seus números, e a Maia dizia "é um só". A linha diz quantos são
export const semLinhasRepetidas = (bs: Bolao[]) => [...new Set(bs.map(b => linha(b)))].map(l => {
  const n = new Set(bs.filter(b => linha(b) === l && b.foto).map(b => b.foto)).size
  return n > 1 ? `${l} · SÃO ${n} BOLÕES DIFERENTES assim, cada um com os seus números (se perguntarem quantos tem, são ${n})` : l
})
export const linha = (b: Bolao) => [b.jogo, b.concurso ? 'concurso ' + b.concurso : '', b.sorteio ? 'sorteio ' + b.sorteio : '', b.premio_estimado ? 'prêmio estimado ' + b.premio_estimado : '',
  b.numeros_por_jogo ? `${b.jogos || 1} jogo(s) de ${b.numeros_por_jogo} números` : '', b.cotas ? b.cotas + ' cotas' : '', b.preco_cota != null ? reais(b.preco_cota) + ' a cota' : '', b.obs || '', b.esgotado ? 'ESGOTADO' : ''].filter(Boolean).join(' · ')

// o jogo que o cliente citou, conferido na lista de hoje pelo sistema (o modelo barato às vezes não olha a lista):
// tem → a linha exata; esgotou → diz que esgotou; não está na lista → hoje não tem (sem perguntar à equipe)
const NOMES: [RegExp, RegExp][] = [
  [/\bmega\b(?!.*virada)|mega ?sena/, /mega/], [/virada/, /virada/], [/\bquina\b/, /quina/], [/lotofacil|loto facil/, /lotofacil/], [/lotomania/, /lotomania/],
  [/timemania/, /timemania/], [/dupla ?sena/, /dupla/], [/dia de sorte/, /dia de sorte/], [/super ?sete/, /super ?sete/], [/milionaria/, /milionaria/], [/federal/, /federal/],
]
export async function blocoDoPedido(neg: any, textoCliente: string) {
  if (!vendeBolao(neg) || !textoCliente) return ''
  const h = await boloesDeHoje(neg).catch(() => null)
  if (!h?.itens?.length) return ''
  const s = semAc(textoCliente), linhas: string[] = []
  for (const [i, [noCliente, naLista]] of NOMES.entries()) {
    if (!noCliente.test(s)) continue
    const virada = i === 1
    const daLista = h.itens.filter(b => naLista.test(semAc(b.jogo + ' ' + (b.obs || ''))) && !(i === 0 && /virada/.test(semAc(b.jogo))))
    const nome = virada ? 'Mega da Virada' : (daLista[0]?.jogo || textoCliente.match(new RegExp(noCliente.source, 'i'))?.[0] || 'esse jogo')
    if (virada && !daLista.length) {
      // 02/12: a lista da Virada que a equipe mandou (todos, do mais barato pro mais caro); sem ela, a Virada mora no cadastro
      const v = (await boloesVirada(neg).catch(() => [] as Bolao[])).filter(b => !b.esgotado)
      // 06/12: sem despejo: no máximo 3 (o mais barato, um do meio e o maior) e "Tenho mais opções, quer ver?"
      if (v.length) linhas.push(`O CLIENTE PERGUNTOU DA MEGA DA VIRADA: estes são os bolões da Virada, do mais barato pro mais caro. ${mostraTodos(neg) ? 'Se for mostrar em texto, mostra TODOS, do mais barato pro maior, uma linha cada (números e valor da cota)' : 'Se for mostrar em texto, mostra no MÁXIMO 3 (o mais barato, um do meio e o maior), uma linha cada (números e valor da cota), e pergunta "Tenho mais opções, quer ver?". A lista inteira só se ele pedir'}.${regraBarato(neg, v)} Lista: ${semLinhasRepetidas(v).join(' | ')}`)
      continue
    }
    const abertos = daLista.filter(b => !b.esgotado), esg = daLista.filter(b => b.esgotado)
    if (abertos.length) linhas.push(`O CLIENTE PERGUNTOU DE ${nome.toUpperCase()}: hoje TEM, e é este (responde com ele primeiro): ${abertos.map(linha).join(' | ')}`)
    else if (esg.length) linhas.push(`O CLIENTE PERGUNTOU DE ${nome.toUpperCase()}: o bolão de hoje (${esg.map(nomeCurto).join('; ')}) ESGOTOU. Diz que esgotou e oferece outro da lista de hoje. Não pergunta à equipe.`)
    else linhas.push(`O CLIENTE PERGUNTOU DE ${nome.toUpperCase()}: hoje NÃO tem bolão desse jogo (a lista de hoje está completa). Diz isso e oferece os da lista. Não pergunta à equipe nem promete retorno.`)
  }
  return linhas.length ? '\n' + linhas.join('\n') : ''
}

// trava do perguntar_ao_dono: "tem bolão de X hoje?" não vai pro dono quando a equipe já mandou a lista do dia.
// Devolve o texto pra IA (o que a lista diz) ou null (a pergunta é outra coisa: prêmio, resultado, conferência, horário...)
export async function respostaDaLista(neg: any, pergunta: string) {
  if (!vendeBolao(neg)) return null
  const s = semAc(pergunta)
  if (/\b(premi|ganh|result|confer|sorteou|horario|abre|fecha|endereco|pix|pagamento|comprovante|cpf)\w*/.test(s)) return null
  if (!(JOGOS.test(s) || /\bbol(ao|oes)\b|\bcotas?\b/.test(s))) return null
  const h = await boloesDeHoje(neg).catch(() => null)
  if (!h?.itens?.length) return null
  const especifico = await blocoDoPedido(neg, pergunta)
  const abertos = h.itens.filter(b => !b.esgotado)
  return (especifico ? especifico.trim() + ' ' : '') + `A lista de hoje já responde (não precisa do dono): ${abertos.map(linha).join(' | ') || 'todos esgotaram'}. Responde o cliente com ela agora, sem prometer confirmar.`
}

// o bloco que entra no pedido do atendente (só pra quem vende bolão)
// 06/12 (2ª lotérica): a apresentação vem do negócio (contexto.apresentacao, ex. "Aqui é da Resolve"), nunca de outro cliente
export const apresentacaoDo = (neg: any) => {
  const a = String(neg?.contexto?.apresentacao || '').trim().replace(/[.!\s]+$/, '')
  return a || `Aqui é ${doNeg(neg)}${neg?.cidade ? `, de ${neg.cidade}` : ''}`
}
export async function blocoParaAtender(neg: any) {
  if (!vendeBolao(neg)) return ''
  const tf0 = await temFotos(neg).catch(() => ({ dia: false, virada: false }))
  // 02/12 (áudio do Rodrigo): fora do horário comercial a Maia vende só a Mega da Virada (24 h); os bolões do dia ficam pra manhã
  const aberto = lotericaAberta(neg)
  const tf = { dia: tf0.dia && aberto, virada: tf0.virada }
  const foraHorario = aberto ? '' : `\nAGORA É FORA DO HORÁRIO COMERCIAL DA LOTÉRICA (${String(neg?.contexto?.horario || '').replace(/^Atendimento pelo WhatsApp:\s*/i, '')}). Regra da lotérica (VALE MAIS que as outras): a MEGA DA VIRADA vende normalmente, 24 horas: mostra, tira as dúvidas e, se a pessoa quiser, pede o nome completo e o CPF pra cota e, depois que ela mandar, passa o Pix. Depois do Pix, deixa BEM CLARO: a cota fica garantida e a confirmação dela (a foto ou o vídeo da cota, do jeito que está no que tu sabe do negócio) chega assim que a equipe retomar o atendimento, quando a lotérica abrir (é quando a equipe confere o comprovante). Diz isso com naturalidade, sem parecer problema. Os BOLÕES DO DIA não oferece agora: se a pessoa perguntar deles (ou de outro jogo, como Mega-Sena, Lotofácil ou Quina, ou "pra amanhã"), NUNCA ignora o pedido: diz com jeito que os bolões do dia ficam prontos de manhã, quando a lotérica abrir, e que de manhã ela recebe aqui; enquanto isso, se quiser, tem a Mega da Virada. (O sistema manda os do dia de manhã pra quem perguntou.)`
  // 02/12 (vídeo da Amanda): com foto pra mandar, a Maia não escreve a lista: abre em 1 linha e o sistema manda as fotos e pergunta
  const comoMostrar = (tf.dia || tf.virada ? `
COMO MOSTRAR OS BOLÕES (02/12, igual a equipe faz; VALE MAIS que as instruções de listar acima): quando for mostrar os bolões (cliente chegou, pediu os bolões, perguntou da Virada ou do jogo de hoje), NÃO escreve a lista em texto e NÃO pergunta qual ele quer. Escreve só UMA linha curta de abertura, ex.: "Oi! ${apresentacaoDo(neg)}. Vou te enviar nossas opções de bolões." O sistema manda logo depois as fotos${tf.dia ? " dos bolões de hoje" : ""}${tf.dia && tf.virada ? " e" : ""}${tf.virada ? " da Mega da Virada" : ""}${tf.virada && viradaPrimeiros(neg) ? `: da Virada, primeiro só ${viradaPrimeiros(neg)}, os que a lotérica escolheu (NUNCA diz que são os mais baratos, nem que são todos), e fecha perguntando se quer ver as outras` : mostraTodos(neg) ? (Array.isArray(neg?.meta?.boloes?.ordem_virada) ? ': TODAS, em preços misturados (NUNCA diz "do menor pro maior preço")' : ': TODAS, do menor pro maior preço') + ', sem repetir (não fala em "mais opções": ele já recebe todas)' : ': no MÁXIMO 3 (as 3 mais baratas), sem repetir, e fecha com "Tenho mais opções, quer ver?"'}. Se o cliente pedir pra ver mais opções, disser que não gostou de nenhum (ou disser sim pro "quer ver?"), ou pedir pra ver de novo, escreve só UMA linha curta ("Claro, seguem as outras opções:") e o sistema manda as fotos. Se o cliente perguntar de um bolão específico, de preço, de cotas ou de como funciona, aí responde em texto normal e curto. Se as fotos já foram mandadas nesta conversa, não oferece mandar de novo.
O ANÚNCIO (13/12): quem chega pelo anúncio veio pelos bolões da Mega da Virada. NUNCA diz que não consegue ver o anúncio, que não sabe qual é ou pede pro cliente descrever. Se ele pedir "as do anúncio", "mais dezenas" ou "com mais números", são os bolões da Virada com mais números: escreve só UMA linha curta ("Claro, seguem as outras opções:") e o sistema manda.` : "") + foraHorario + `
NUNCA PROMETE MANDAR MENSAGEM DEPOIS (02/12): tu não escreves pro cliente sozinha. Nada de "amanhã te mando os bolões", "te chamo amanhã", "te aviso quando chegar". Se a pessoa vai pensar ou voltar depois, diz que é só chamar aqui quando quiser. Única exceção: os bolões do dia de manhã (o sistema manda), e só se ELA perguntou dos bolões do dia ou de outro jogo: quem veio pela Mega da Virada e só falou da Virada não ouve nada sobre os bolões do dia.`
  // 03/12 (venda do Samuel): ele respondeu "Essa" em cima da foto e a Maia perguntou qual era; e ela pediu o CPF e mandou o Pix
  // juntos, ele pagou sem mandar o CPF e a Amanda teve que pedir
  const fechamento = `
QUANDO O CLIENTE RESPONDE EM CIMA DE UMA FOTO (03/12, VALE MAIS que as outras regras): a mensagem dele chega com "(respondendo a: ...)" dizendo qual foto ele marcou. Esse é o bolão que ele escolheu: NÃO pergunta qual foi. Confirma em 1 linha o bolão e o valor e segue pro fechamento.
ORDEM DO FECHAMENTO (03/12, VALE MAIS que o caminho da venda do cadastro): 1º pede o nome completo e o CPF (explica em 1 linha o porquê). NÃO manda a chave Pix nessa mesma mensagem. 2º Só DEPOIS que a pessoa mandar o nome e o CPF, manda a chave Pix com o valor exato e pede o comprovante aqui. Se ela pedir o Pix antes, passa o Pix e lembra que precisa do nome e do CPF pra cota.`
  return (aberto ? await blocoDoDia(neg) : '') + (await blocoVirada(neg)) + comoMostrar + fechamento
}

// 02/12: a lotérica está aberta agora? Lê o horário do cadastro ("segunda a sexta, das 8h45 às 18h; sábado, das 8h45 às 12h;
// domingo fechado"). Sem horário legível, usa a janela padrão da Maia (podeFalar)
export function lotericaAberta(neg: any, agora = new Date()) {
  const txt = semAc(String(neg?.contexto?.horario || ''))
  const h = horaLocal(agora, fusoDo(neg))
  const dia = h.diaSemana   // 0 = domingo
  const min = h.hora * 60 + h.minuto
  // 06/12 (2ª lotérica: sábado das 8h às 12h e das 13h30 às 16h): o trecho do dia pode ter mais de uma faixa; vale qualquer uma
  const hm = String.raw`(\d{1,2})h(\d{2})?\s*(?:as|a|ate|-)\s*(\d{1,2})h(\d{2})?`
  const faixas = (inicio: string) => {
    const t = txt.match(new RegExp(inicio + String.raw`[^;.]*`))?.[0]
    if (!t) return null
    const fs = [...t.matchAll(new RegExp(hm, 'g'))].map(m => [+m[1] * 60 + (+m[2] || 0), +m[3] * 60 + (+m[4] || 0)] as const)
    return fs.length ? fs : null
  }
  const semana = faixas('segunda a sexta'), sabado = faixas('sabado')
  if (!semana) return podeFalar(neg, agora)
  const f = dia === 0 ? null : dia === 6 ? sabado : semana
  return !!f && f.some(([a, b]) => min >= a && min < b)
}
// 13/12 (Zart, Juleida): sábado 7h16 a Maia disse "hoje já passou do nosso horário, a confirmação chega na segunda", mas sábado a
// loja abre às 8h45. O pedido levava só o dia (HOJE/AMANHÃ), não a hora nem quando a loja abre. Agora vai a hora de agora, se a
// lotérica está aberta e, fechada, quando abre de novo (achado andando de 15 em 15 min pelo mesmo horário do cadastro)
const SEMANA_BR = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const hBR = (h: { hora: number; minuto: number }) => h.minuto ? `${h.hora}h${String(h.minuto).padStart(2, '0')}` : `${h.hora}h`
export function proximaVirada(neg: any, agora = new Date()): Date | null {
  const aberto = lotericaAberta(neg, agora), q = 15 * 60e3
  for (let t = Math.ceil(agora.getTime() / q) * q, fim = agora.getTime() + 4 * 86400e3; t < fim; t += q)
    if (lotericaAberta(neg, new Date(t)) !== aberto) return new Date(t)
  return null
}
export function momentoDaLoterica(neg: any, agora = new Date()) {
  if (!vendeBolao(neg)) return ''
  const fuso = fusoDo(neg), h = horaLocal(agora, fuso), quando = proximaVirada(neg, agora)
  const agoraTxt = `AGORA: ${SEMANA_BR[h.diaSemana]}, ${hBR(h)}.`
  if (!quando) return agoraTxt
  const q = horaLocal(quando, fuso)
  const dias = Math.round((Date.parse(q.data) - Date.parse(h.data)) / 86400e3)
  const dia = dias <= 0 ? 'hoje' : dias === 1 ? `amanhã (${SEMANA_BR[q.diaSemana]})` : SEMANA_BR[q.diaSemana]
  if (lotericaAberta(neg, agora)) return `${agoraTxt} A lotérica está ABERTA agora e a equipe está trabalhando (fecha hoje às ${hBR(q)}).`
  return `${agoraTxt} A lotérica está fechada agora e ABRE ${dia.toUpperCase()} ÀS ${hBR(q)}: é aí que a equipe confere o Pix e responde o que ficou pendente.${dias <= 0 ? ' Ela ainda vai abrir HOJE: NÃO diz que "já passou do horário", que "já fechou" nem que a equipe só volta outro dia.' : ''} Quando falar de quando a equipe responde ou confere, usa esse dia e hora, e diz isso UMA vez só na conversa.`
}
// o prazo que a Maia promete pra resposta da equipe numa lotérica: fechada, 2 h depois de abrir (não "hoje até as 15h" com a loja
// fechada até segunda); aberta, 2 h ou até o fechamento
export function prazoDaLoterica(neg: any, agora = new Date()): string | null {
  if (!vendeBolao(neg)) return null
  const fuso = fusoDo(neg), quando = proximaVirada(neg, agora)
  if (!quando) return null
  const aberto = lotericaAberta(neg, agora)
  const alvo = aberto ? new Date(Math.min(agora.getTime() + 2 * 3600e3, quando.getTime())) : new Date(quando.getTime() + 2 * 3600e3)
  const a = horaLocal(alvo, fuso), hj = horaLocal(agora, fuso)
  const horaCheia = a.minuto > 0 ? a.hora + 1 : a.hora
  const dias = Math.round((Date.parse(a.data) - Date.parse(hj.data)) / 86400e3)
  return `${dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : SEMANA_BR[a.diaSemana]} até as ${horaCheia}h`
}
// 18/12 (Resolve, Joicy: a retomada escreveu "a mais em conta é a de R$ 17"): com barato_so_se_pedir, a IA também não puxa os baratos
function regraBarato(neg: any, ab: Bolao[]) {
  const piso = pisoBarato(neg)
  if (!piso) return ''
  const baratos = ab.filter(b => b.preco_cota != null && Number(b.preco_cota) < piso), caros = ab.filter(b => Number(b.preco_cota) >= piso).sort((a, b) => Number(a.preco_cota) - Number(b.preco_cota))
  if (!baratos.length || !caros.length) return ''
  return ` ATENÇÃO (pedido do dono): os bolões de ${baratos.map(nomeCurto).join('; ')} NÃO são oferecidos nem citados por conta própria (nem em retomada, nem como "o mais em conta"); só fala deles se o cliente pedir um mais barato ou perguntar o menor valor. Quando for citar um valor de entrada, cita o de ${nomeCurto(caros[0])}.`
}
// pra retomada (atendente.ts textoRetomada), que não leva a lista: não puxa valor abaixo do piso
export function avisoBaratoRetomada(neg: any) {
  const piso = Number(neg?.meta?.boloes?.barato_so_se_pedir) || 0
  return piso ? `\nATENÇÃO (pedido do dono): não cita bolão de menos de R$ ${piso} nem fala em "o mais em conta"; se citar valor, cita o primeiro bolão que a conversa mostrou acima de R$ ${piso}, ou não cita valor.` : ''
}
// 02/12 (Zart): a lista da Virada vai junto, separada da do dia
async function blocoVirada(neg: any) {
  const v = await boloesVirada(neg).catch(() => [] as Bolao[])
  if (!v.length) return ''
  const ab = v.filter(b => !b.esgotado), esg = v.filter(b => b.esgotado)
  return `\nBOLÕES DA MEGA DA VIRADA (lista da equipe; vale até o sorteio e SUBSTITUI os bolões da Virada do cadastro): quando o cliente falar da Virada e for mostrar em texto, ${mostraTodos(neg) ? 'mostra TODOS, do mais barato pro maior, uma linha cada (números e valor da cota).' : 'mostra no MÁXIMO 3 (o mais barato, um do meio e o maior), uma linha cada (números e valor da cota), e pergunta "Tenho mais opções, quer ver?". A lista inteira só se ele pedir.'} As fotos vão junto, separadas das do dia. Não junta com os bolões do dia na mesma lista.${regraBarato(neg, ab)}\n${semLinhasRepetidas(ab).map(l => '- ' + l).join('\n') || '- (todos esgotados)'}${esg.length ? `\nESGOTADOS DA VIRADA: ${esg.map(nomeCurto).join('; ')}` : ''}`
}
async function blocoDoDia(neg: any) {
  const h = await boloesDeHoje(neg).catch(() => null)
  // 11/12 (Resolve: "os do dia vamos fazer a partir de segunda"): meta.boloes_do_dia_desde = 'AAAA-MM-DD'. Antes disso não tem bolão
  // do dia e a Maia não pergunta pra equipe nem promete retorno (só a Virada)
  const desde = String(neg?.meta?.boloes_do_dia_desde || '')
  if (!h?.itens?.length && /^\d{4}-\d{2}-\d{2}$/.test(desde) && hojeBR() < desde) return `\nBOLÕES DE HOJE: a lotérica ainda NÃO faz bolão do dia a dia pelo WhatsApp: começa em ${desde.slice(8, 10)}/${desde.slice(5, 7)}. Até lá só tem os bolões da Mega da Virada. Se perguntarem de bolão de outro jogo, diz isso numa frase e oferece os da Virada (o jogo próprio é no balcão). NÃO pergunta à equipe nem ao dono e NÃO promete retorno sobre isso.`
  if (!h?.itens?.length) return '\nBOLÕES DE HOJE: a equipe ainda não mandou a lista de hoje. NÃO ofereça nem invente bolão de concurso específico (Mega, Quina etc.) que não esteja no cadastro; usa só os bolões fixos do cadastro e diz que confirma com a equipe os bolões de hoje.'
  const abertos = h.itens.filter(b => !b.esgotado), esg = h.itens.filter(b => b.esgotado)
  return `\nBOLÕES DE HOJE (lista da equipe, use só estes; os esgotados não oferece). PRIORIDADE: os bolões do dia a dia que aparecem no cadastro (jogos e valores de cota) são EXEMPLOS ANTIGOS e NÃO valem hoje; pra bolão do dia a dia vale SÓ esta lista. Os bolões especiais do cadastro (Mega da Virada) continuam valendo, mas quando o cliente pergunta de um jogo que está nesta lista (ex.: "tem bolão da mega?"), responde PRIMEIRO com o desta lista:\n${abertos.map(b => '- ' + linha(b)).join('\n') || '- (todos esgotados)'}${esg.length ? `\nESGOTADOS HOJE (se perguntarem, diz que esgotou e oferece outro da lista): ${esg.map(nomeCurto).join('; ')}` : ''}\nCOMO RESPONDER QUANDO MOSTRA OS BOLÕES (02/12, pedido da equipe): o sistema manda JUNTO as fotos dos bolões de hoje, pro cliente ver a numeração. Então escreve CURTO: uma linha por bolão (jogo, números e valor da cota), sem prêmio estimado, sem concurso, sem explicar como funciona a cota nem o título ao portador (isso só se o cliente perguntar), e fecha com uma pergunta curta ("Qual tu queres?"). No máximo 4 linhas no total. Esta lista é a COMPLETA de hoje (a equipe mandou de manhã). Se o cliente pedir um jogo que não está nela nem no cadastro, tu JÁ SABE a resposta: hoje não tem bolão desse jogo. Diz isso e oferece os da lista. NÃO pergunta à equipe nem ao dono e NÃO promete retorno sobre isso.`
}

// 02/12 (Zart, vídeo da Amanda): é assim que ela manda pro cliente: uma linha ("vou te enviar nossas opções de bolões"), o álbum
// dos bolões do dia ("Pra hoje tenho essas opções"), o álbum da Mega da Virada ("Mega da Virada, essas") e "Queres alguma?".
// Sem lista em texto. As fotos vão do menor pro maior preço: a arte pronta da equipe como veio, ou o bilhete limpo do código.
// Cada grupo vai 1 vez por dia em cada conversa.
type Foto = { caminho: string; titulo: string; preco: number; arte: boolean; moldura?: boolean }
// 06/12 (Zart, Elis): a Virada tem 4 bilhetes de 20 números com o mesmo preço e o cliente recebia o mesmo card 4 vezes (até 10 em
// outras conversas). Pro cliente é a mesma opção: mesmo jogo + mesmo preço (ou a mesma imagem) = 1 foto só, em todo envio
const chaveFoto = (titulo: string, preco: number) => semAc(titulo).replace(/\s+/g, ' ').trim() + '|' + preco
function semRepetidas(fotos: Foto[]) {
  const vistos = new Set<string>()
  return fotos.filter(f => {
    const k = chaveFoto(f.titulo, f.preco), kc = 'c:' + f.caminho
    if (vistos.has(k) || vistos.has(kc)) return false
    vistos.add(k); vistos.add(kc); return true
  })
}
// 06/12: no máximo 3 de cada vez. 11/12 (Guto, Zart): eram a mais barata, uma do meio e a maior, e a cota de R$ 3.139 da Virada
// assustava quem chegava (quem fechou escolheu as de R$ 29 a R$ 81). Agora vão as 3 MAIS BARATAS; as grandes só se a pessoa pedir
// (a lista já vem do menor pro maior preço)
export function tresOpcoes<T>(lista: T[], max = 3): T[] {
  if (max <= 0) return []
  return lista.slice(0, max)
}
// a resposta do cliente em cima de uma foto chega com "(respondendo a: (imagem) ...)": isso não é o que ele escreveu
export const semCitacao = (t: string) => String(t || '').replace(/\(respondendo a:(?:[^()]|\([^()]*\))*\)/gi, ' ')
// 06/12: o cliente pediu (ou mostrou interesse) nos bolões DO DIA. Quem veio pelo anúncio da Virada e só falou da Virada não conta
export const INTERESSE_DIA = /\bbol(ao|oes) (do dia|de hoje|diario|de todo dia)|\b(quina|lotofacil|loto facil|lotomania|timemania|dupla ?sena|dia de sorte|super ?sete|milionaria|federal|loteca)\b|\bmega[ -]?sena\b|\bmega de hoje\b|\boutros? (bol|jogo)|\bpra hoje\b|\bde hoje\b|\b(pra|para|de) amanha\b/
const registroDe = (grupo: 'dia' | 'virada', f: Foto) => (grupo === 'virada' ? 'Mega da Virada: ' : 'Bolão de hoje: ') + f.titulo
const diaBR = (iso: string) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10)
// as fotos que já foram nesta conversa (as do dia: só as de hoje; as da Virada: a conversa toda)
async function enviadasNaConversa(cv: any) {
  const ms = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }).catch(() => [] as any[])
  const dia = new Set<string>(), virada = new Set<string>()
  for (const m of ms) {
    if (m.autor !== 'maia' || !/^\(imagem\) /.test(String(m.texto || ''))) continue
    const t = String(m.texto)
    if (t.startsWith('(imagem) Mega da Virada: ')) virada.add(t)
    else if (t.startsWith('(imagem) Bolão de hoje: ') && diaBR(m.criado_em) === hojeBR()) dia.add(t)
  }
  return { dia, virada }
}
const descArte = (desc: string) => /\barte\b|divulga/.test(desc) && (!/recibo|bilhete|comprovante de aposta/.test(desc) || /arte (de anuncio|da |do |pronta)|pronta para anuncio|whatsapp|18\+/.test(desc))
async function jaMandou(neg: any, cv: any, grupo: 'dia' | 'virada') {
  return (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_fotos_cliente' }, { ordem: 'criado_em', desc: true, limite: 80 }))
    .some((e: any) => e.detalhe?.conversa_id === cv.id && e.detalhe?.data === hojeBR() && (e.detalhe?.grupo || 'dia') === grupo)
}
// as fotos do dia: as dos stories de hoje (bilhete limpo ou arte da equipe), com o preço do bolão de cada uma
async function fotosDoDiaLista(neg: any): Promise<Foto[]> {
  const h = await boloesDeHoje(neg).catch(() => null)
  if (!h?.itens?.length) return []
  const vivos = h.itens.filter(b => !b.esgotado)
  // 07/12 (Zart: "a Maia só oferece a Virada hoje"): lia os 60 stories MAIS ANTIGOS; com 70 no banco, os de hoje ficavam de fora e
  // os bolões do dia sumiam da conversa. Agora lê os 200 mais novos e põe em ordem de chegada
  const lotes = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 200 })).reverse()
    .filter((e: any) => e.detalhe?.data === h.data && e.detalhe?.lote === 'bolao' && ['postado', 'postando', 'aguardando'].includes(e.detalhe?.status) && e.detalhe?.imgs?.[0]?.caminho)
  // 08/12 (stories.ts): o lote do bolão agora leva várias imagens (uma por foto, com im.foto); lote antigo: uma imagem e fotos[0]
  const pares: [string, string][] = lotes.flatMap((e: any) => (e.detalhe.imgs || []).map((im: any) => [im.foto || ((e.detalhe.imgs || []).length === 1 ? (e.detalhe.fotos || [])[0] : null), im.caminho]))
    .filter(([f, c]: any) => f && c)
  const vistos = new Set<string>(), fotos: Foto[] = []
  for (const [f, img] of pares) {
    if (vistos.has(f)) continue   // o story da lista (sem foto) não vai pra conversa
    vistos.add(f)
    const dela = vivos.filter(b => b.foto === f)
    if (!dela.length) continue   // esgotado ou fora da lista de hoje
    const md: any = await db.um('midias', { path: f }).catch(() => null)
    const arte = descArte(semAc(String(md?.descricao || '')))
    // 15/12 (Guto): sempre a imagem com a moldura da lotérica (a do story), nunca o bilhete cru
    const caminho = arte ? f : img
    fotos.push({ caminho, titulo: dela.map(nomeCurto).join(' e '), preco: Math.min(...dela.map(b => b.preco_cota ?? 1e9)), arte, moldura: !arte })
  }
  return semRepetidas(fotos.sort((a, b) => a.preco - b.preco))
}
// as fotos da Virada (bilhete com o código nunca vai cru: ou é arte, ou passa pelo fotoSemCodigo)
// iguais = true: os bilhetes diferentes do mesmo tamanho e preço vão todos (só quando o cliente pediu aquele tamanho)
async function fotosViradaLista(neg: any, iguais = false): Promise<Foto[]> {
  const v = (await boloesVirada(neg)).filter(b => !b.esgotado && b.foto)
  if (!v.length) return []
  const { fotoComMoldura } = await import('./stories')
  const vistos = new Set<string>(), fotos: Foto[] = []
  for (const b of v) {
    const f = String(b.foto)
    if (vistos.has(f)) continue
    vistos.add(f)
    // 06/12: o mesmo bolão (jogo + preço) em outro bilhete não vira outra foto (nem gasta a limpeza do código)
    const titulo = v.filter(x => x.foto === f).map(nomeCurto).join(' e '), preco = b.preco_cota ?? 1e9
    if (!iguais && vistos.has(chaveFoto(titulo, preco))) continue
    const md: any = await db.um('midias', { path: f }).catch(() => null)
    const arte = descArte(semAc(String(md?.descricao || '')))
    // 15/12 (Guto): o bilhete da Virada vai na moldura da lotérica (título "Mega da Virada"), sem código, igual aos do dia
    const caminho = arte ? f : await fotoComMoldura(neg, f, v.filter(x => x.foto === f), { titulo: 'Mega da Virada' }).catch(() => null)
    if (!caminho) continue
    vistos.add(chaveFoto(titulo, preco))
    fotos.push({ caminho, titulo, preco, arte, moldura: !arte })
  }
  return iguais ? ordemVirada(neg, fotos) : semRepetidas(ordemVirada(neg, fotos))
}
// 17/12 (Zart: "os 3 primeiros: R$ 40 de 8 jogos de 8 números, R$ 1.600 de 12 números, R$ 405 de 15 números; depois o restante"):
// meta.boloes.ordem_virada = [{ numeros, preco }] vai na frente, na ordem dada (preço com folga de 3%, mín. R$ 2); o resto do menor pro maior.
// Sem a chave (Resolve), tudo do menor pro maior, como antes. Bolão da regra que não estiver à venda é só pulado.
function ordemVirada(neg: any, fotos: Foto[]): Foto[] {
  const regra: any[] = Array.isArray(neg?.meta?.boloes?.ordem_virada) ? neg.meta.boloes.ordem_virada : []
  const pos = (f: Foto) => { const n = numerosDe([f])[0]; const i = regra.findIndex(r => (!r.numeros || Number(r.numeros) === n) && (!r.preco || Math.abs(f.preco - Number(r.preco)) <= Math.max(2, Number(r.preco) * 0.03))); return i < 0 ? 1e3 : i }
  return fotos.sort((a, b) => pos(a) - pos(b) || a.preco - b.preco)
}
// tem foto pra mostrar? (o atendente usa pra saber se escreve a lista ou só a linha de abertura)
export async function temFotos(neg: any) {
  if (!vendeBolao(neg)) return { dia: false, virada: false }
  const [d, v] = await Promise.all([fotosDoDiaLista(neg).catch(() => [] as Foto[]), fotosViradaLista(neg).catch(() => [] as Foto[])])
  return { dia: d.length > 0, virada: v.length > 0 }
}
// 06/12 (Zart: 11 de 17 que vieram do anúncio receberam 11 a 23 fotos e sumiram). Três jeitos de mandar:
//   'inicio' (o padrão): no máximo `max` fotos (a mais barata, uma do meio e a maior); se esse grupo já foi nesta conversa, não vai de novo
//   'mais'   (o cliente pediu mais opções): só as que ainda não foram nesta conversa
//   'denovo' (o cliente pediu pra ver de novo): no máximo `max`, mesmo as que já foram
// Devolve quantas foram e quantas ficaram sem mandar (pra perguntar "Tenho mais opções, quer ver?")
type Modo = 'inicio' | 'mais' | 'denovo'
// 14/12 (Guto, relatório da Amanda: "a gente quer que ela poste todos os bolões"): com meta.boloes.mostrar_todos = true (Zart) vão
// TODAS as fotos de uma vez, do menor pro maior preço, sem o "Tenho mais opções". Sem a chave (Resolve), seguem as 3 mais baratas
// e a pergunta diz quais são os maiores ("Tenho mais opções, de 12, 15, 16 e 20 números. Quer ver?")
// 17/12 (Guto, Resolve: "só vende bolão de 17"): meta.boloes.barato_so_se_pedir = R$ X. Os bolões da Virada abaixo disso não vão
// no catálogo nem na retomada; só quando o cliente pede mais barato / mais em conta (aí vão os baratos, do menor pro maior)
export const PEDIU_BARATO = /mais em conta|mais barat|bem barat|menor(es)? (preco|valor)|economic|(algum|alguma|uns|umas|outro|outra) barat|tem barat|valor menor|preco menor|mais acessive/
const pisoBarato = (neg: any) => Number(neg?.meta?.boloes?.barato_so_se_pedir) || 0
export function viradaParaMostrar(neg: any, fotos: Foto[], pediuBarato = false) {
  const piso = pisoBarato(neg)
  if (!piso || pediuBarato) return fotos
  const caros = fotos.filter(f => f.preco >= piso)
  return caros.length ? caros : fotos
}
// 22/12 (Zart, áudio da Amanda: "oferecer primeiro o de 40, o de 12 números e o de 15; depois as outras opções"):
// meta.boloes.virada_primeiros = N. Da Virada vão só os N primeiros (na ordem_virada) e a Maia diz quais são os outros; eles vão
// quando a pessoa pedir ou não gostar de nenhum. Vale mais que o mostrar_todos, só na Virada (os bolões do dia seguem iguais)
export const viradaPrimeiros = (neg: any) => Math.max(0, Math.floor(Number(neg?.meta?.boloes?.virada_primeiros) || 0))
export const mostraTodos = (neg: any) => neg?.meta?.boloes?.mostrar_todos === true
const numerosDe = (fs: Foto[]) => [...new Set(fs.map(f => Number((/(\d+)\s*n[uú]meros/i.exec(f.titulo) || [])[1])).filter(x => x > 0))].sort((a, b) => a - b)
export function textoMaisOpcoes(sobra: Foto[] = []) {
  const ns = numerosDe(sobra)
  if (!ns.length) return MAIS_OPCOES
  const lista = ns.length === 1 ? String(ns[0]) : ns.slice(0, -1).join(', ') + ' e ' + ns[ns.length - 1]
  return `Tenho mais opções, de ${lista} números. Quer ver? Se gostou de alguma dessas, me diz qual que eu já separo a tua cota.`
}
async function mandaGrupo(neg: any, cv: any, grupo: 'dia' | 'virada', titulo: string, todas: Foto[], o: { modo: Modo; max: number }): Promise<{ n: number; sobrou: number; sobra: Foto[] }> {
  const env = (await enviadasNaConversa(cv))[grupo]
  const faltam = o.modo === 'denovo' ? todas : todas.filter(f => !env.has('(imagem) ' + registroDe(grupo, f)))
  if (o.modo === 'inicio' && env.size) return { n: 0, sobrou: 0, sobra: [] }   // esse grupo já foi: não manda outra leva sem a pessoa pedir
  if (!faltam.length || o.max <= 0) return { n: 0, sobrou: faltam.length, sobra: faltam }
  const primeiros = grupo === 'virada' && o.modo !== 'mais' ? viradaPrimeiros(neg) : 0
  const fotos = primeiros ? faltam.slice(0, Math.min(primeiros, o.max)) : o.modo === 'mais' || mostraTodos(neg) ? faltam.slice(0, o.max) : tresOpcoes(faltam, Math.min(3, o.max))
  const { mandaImagem, mandaTexto } = await import('./canal')
  await mandaTexto(cv, titulo)
  let n = 0
  for (const f of fotos) {
    const link = await db.link(f.caminho, 3 * 86400).catch(() => null)
    if (!link) continue
    // a arte já mostra o preço (igual a Amanda manda); o bilhete limpo leva a legenda com o bolão
    // 03/12: mesmo sem legenda, a conversa guarda qual bolão é (o cliente responde "essa" em cima da foto)
    const r: any = await mandaImagem(cv, link, f.arte || f.moldura ? '' : f.titulo, 'maia', null, registroDe(grupo, f)).catch(() => null)
    if (r !== null) n++
  }
  if (n) await db.evento('boloes_fotos_cliente', neg.id, { conversa_id: cv.id, data: hojeBR(), fotos: n, grupo, modo: o.modo })
  return { n, sobrou: Math.max(0, faltam.length - fotos.length), sobra: faltam.filter(f => !fotos.includes(f)) }
}
// 16/12 (Guto, Resolve): quem chegou antes do mostrar_todos viu só as 3 mais baratas da Virada. Na retomada escrita (janela
// aberta), vão junto as fotos da Virada que faltaram nessa conversa. Só pra quem já recebeu alguma da Virada e com mostrar_todos ligado
export async function mandaViradaQueFaltou(neg: any, cv: any) {
  if (!vendeBolao(neg) || !mostraTodos(neg) || viradaPrimeiros(neg)) return 0   // 22/12: com virada_primeiros, os outros só se a pessoa pedir
  const env = (await enviadasNaConversa(cv)).virada
  if (!env.size) return 0
  const virada = viradaParaMostrar(neg, await fotosViradaLista(neg).catch(() => [] as Foto[]))
  const x = await mandaGrupo(neg, cv, "virada", "Separei também as opções maiores da Virada, com mais números:", virada, { modo: "mais", max: 12 }).catch(() => ({ n: 0 }))
  return x.n
}
export const MAIS_OPCOES = 'Tenho mais opções, quer ver? Se gostou de alguma dessas, me diz qual que eu já separo a tua cota.'
// 06/12: o cliente pediu pra ver mais opções / de novo? (pela mensagem dele, ou pelo "sim" depois da nossa pergunta)
const SIM = /^\s*(sim|s|ss|quero|quero sim|quero ver|pode|pode ser|pode mandar|manda|mostra|claro|bora|ok|okay|beleza|blz|por favor|isso|aham|uhum)\b/
export function pedidoDeVer(textoCliente: string, nossaAntes = '') {
  const c = semAc(semCitacao(textoCliente)).trim(), a = semAc(nossaAntes)
  // 13/12 (Zart, Adriana): respondeu "Quero este" em cima da foto de R$ 40 e o "quero" virou o sim do "Tenho mais opções, quer
  // ver?": foram mais 4 fotos caras logo depois de ela escolher. Escolha (em cima de uma foto, ou "quero esse/o de 40") não é pedir mais
  const escolheu = /\(respondendo a:\s*\(imagem\)/i.test(String(textoCliente || "")) || /\b(quero|vou querer|fico com|pode ser|vou de|manda)\s+(est[ae]|ess[ae]|aquel[ae]|o de|a de|o do|a do|uma cota|1 cota|uma|um)\b/.test(c)
  // 13/12 (Zart): "Essas do anúncio" / "Demais dezenas" e a Maia respondeu que não via o anúncio: é pedido de mais opções (maiores)
  if (!escolheu && /\b(demais|mais|outras) (dezenas|numeros)\b|\b(com|de) mais (dezenas|numeros)\b|\b(essas?|esses?|as|os|aquel[ae]s?) do anuncio\b/.test(c)) return "mais"
  // 22/12 (Zart): não gostou de nenhum dos que viu = quer ver os outros
  const naoGostou = /\bnao (gostei|curti|me interess\w+|me agrad\w+)( de| por| em)? nenh?um|\bnenh?um(a)? (dess|dest|del)[ea]s\b/.test(c)
  const mais = naoGostou || /\b(mais opcoes|outras opcoes|outros bol\w*|ver mais|ver as outras|ver os outros|ver todas|ver todos|mostra (as |os )?(outr|demais|resto|todas|todos)|manda (as |os )?(outr|demais|resto|todas|todos)|todas as opcoes|todos os bol\w*|tem mais (algum|alguma|opc|bol)|tem (uns |algum |alguma )?(maior|maiores|mais caros?|mais altos?|mais grandes?)|(os|uns|algum) (maiores|mais caros|mais altos)|bol\w* (maiores|mais caros|mais altos))\b/.test(c)
    || (/mais opcoes\b[^?]{0,60}quer ver/.test(a) && SIM.test(c) && !escolheu)
  const denovo = (/\b(de novo|novamente|outra vez)\b/.test(c) && /\b(opco\w*|bol\w*|mostra|manda|ver|fotos?)\b/.test(c))
    || (/(mostre|mostrar|mande|mandar) de novo/.test(a) && SIM.test(c))
  return mais ? 'mais' : denovo ? 'denovo' : null
}
// 02/12: depois da resposta que apresenta os bolões, as fotos vão em grupos (do dia e da Virada), do menor pro maior preço.
// Quem perguntou da Virada vê a Virada primeiro.
// 06/12 (Zart): no máximo 3 opções no total (a mais barata, uma do meio e a maior), sem repetir a mesma, e "Tenho mais opções,
// quer ver?". A lista completa só quando a pessoa pede. "Os bolões do dia eu te mostro de manhã" só pra quem perguntou dos do dia
// 24/12 (Zart, Amanda: "chamam pra saber do bolão de 20 dezenas e a Maia não manda a foto"): os tamanhos que o cliente citou
// ("20 dezenas não tem mais?", "esse jogo de 20 número"). Só com a palavra número/dezena, ou "bolão de 20": "de 40" pode ser preço
export function numerosPedidos(textoCliente: string): number[] {
  const c = semAc(semCitacao(textoCliente))
  return [...new Set([...c.matchAll(/\b(\d{1,2})\s*(?:numeros?|dezenas?|nros?)\b|\bbol(?:ao|oes) (?:de|com|dos?) (\d{1,2})\b(?!\s*(?:reais|real|conto|pila|,|cotas?|jogos?))/g)].map(m => Number(m[1] || m[2])))]
}
export async function mandaFotosDosBoloes(neg: any, cv: any, resposta: string, textoCliente = '') {
  if (!vendeBolao(neg)) return 0
  const r = semAc(resposta), c = semAc(semCitacao(textoCliente))
  // o que a Maia tinha dito antes da última mensagem do cliente (pra entender o "sim" de "quer ver?")
  const ms = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }).catch(() => [] as any[])
  const iCli = ms.map((m: any) => m.autor).lastIndexOf('cliente')
  const nossaAntes = ms.slice(0, Math.max(0, iCli)).filter((m: any) => m.autor === 'maia' && !/^\(imagem\)/.test(String(m.texto || ''))).slice(-2).map((m: any) => m.texto).join(' ')
  // 24/12 (Zart): a Maia disse "seguem as outras opções" sem o cliente usar as palavras de sempre: as fotos vão (antes saía uma lista em texto)
  const pediu = pedidoDeVer(textoCliente, nossaAntes) || (/seguem (as )?outras opcoes/.test(r) ? 'mais' as const : null)
  // 02/12 (bateria de testes): o catálogo só vai quando a Maia anuncia ("vou te enviar as opções") ou quando o CLIENTE pergunta de
  // bolão de forma aberta. Não vai: depois de pergunta de endereço/resultado/prêmio, pra quem já citou um bolão específico
  // (preço), quando a Maia recusou (menor de idade) ou quando a pessoa já está no nome/CPF/Pix.
  // 28/12 (Zart, Amanda: "a Maia não está enviando foto"): quem digitava 1 no menu ouvia "vou te enviar AS NOSSAS opções" e a regra só
  // aceitava "as opções" ou "nossas opções": nenhuma foto saía. Agora aceita as duas juntas, e escolher 1 ou 3 no menu já basta
  const escolheuMenu = textoCliente.split(' / ').some(t => { const n = t.trim(); return (n === '1' || n === '3') && new RegExp(`digite \\*?${n}\\*? para (comprar|avancar)`).test(semAc(nossaAntes)) })
  const anunciou = escolheuMenu || /vou te (enviar|mandar|mostrar) ((as|os|nossas|nossos) )*(opcoes|bol)|te (envio|mando|mostro) ((as|os|nossas|nossos) )*(opcoes|bol)|seguem ((as|os|nossas|nossos) )*(outras )?opcoes/.test(r)
  const perguntouBolao = /\bbol(ao|oes)\b|\bopco|\bcotas?\b|\bvirada\b|\bmega\b|\bquina\b|lotofacil|milionaria|dupla sena|timemania/.test(c)
  const especifico = /r\$\s*\d|\b\d{2,4}(,\d{2})?\s*(reais|real|conto|pila)\b|\bde \d{2,4}\b|\b\d+\s*mil\b|\bquarenta|\btrinta|\bsessenta|\bcinquenta/.test(c)
  const naoTem = /\bnao tem(os)?\b|infelizmente/.test(r)
  if (/maiores? de 18|menor de idade|nao posso (te )?vender/.test(r)) return 0
  // 24/12 (Zart): citou o tamanho ("o de 20 dezenas") e a foto desse bolão ainda não foi nesta conversa: vai ela, só ela
  const tamanhos = pediu ? [] : numerosPedidos(textoCliente)
  if (tamanhos.length) {
    const doDia = INTERESSE_DIA.test(c) && !/virada/.test(c)
    const fs = doDia ? (lotericaAberta(neg) ? await fotosDoDiaLista(neg).catch(() => [] as Foto[]) : []) : await fotosViradaLista(neg, true).catch(() => [] as Foto[])
    const ns = tamanhos.filter(x => fs.some(f => numerosDe([f])[0] === x)), dele = fs.filter(f => ns.includes(numerosDe([f])[0]))
    // já conversou (viu a abertura) ou a Maia não vai abrir o catálogo nesta resposta
    if (dele.length && (!anunciou || (await enviadasNaConversa(cv))[doDia ? 'dia' : 'virada'].size)) {
      const x = await mandaGrupo(neg, cv, doDia ? 'dia' : 'virada', `${dele.length > 1 ? 'Os' : 'O'} de ${ns.join(' e ')} números ${dele.length > 1 ? 'são estes' : 'é este'}:`, dele, { modo: 'mais', max: 4 }).catch(() => ({ n: 0 }))
      if (x.n) return x.n
    }
  }
  if (!pediu && !anunciou && !(perguntouBolao && (!especifico || naoTem))) return 0
  // a Maia ofereceu ("quer que eu te envie as opções?"): espera o sim. Pergunta de resultado também não puxa o catálogo
  if (!pediu && /quer(es)? que eu te (envie|mande|mostre)|se quiser(es)? ver (as )?(fotos|opcoes)|quer(es)? ver (as )?(fotos|opcoes)/.test(r)) return 0
  if (!anunciou && !pediu && /resultado|sorteou|saiu o|numeros sorteados|dezenas sorteadas/.test(c)) return 0
  // 02/12 (teste da Virada): se a pessoa já escolheu (a resposta pede nome e CPF, ou fala do Pix), não manda o catálogo de novo
  if (!pediu && !escolheuMenu && /nome completo|chave pix|\bcnpj\b|\bcpf\b/.test(r) && !/\b(quais|opcoes|mostra|manda as)\b/.test(c)) return 0   // só quando a pessoa não pede pra ver as opções
  const pediuVirada = /virada/.test(c) || (/virada/.test(r) && !/\bhoje\b/.test(c)) || (!!pediu && !INTERESSE_DIA.test(c))
  const [dia, viradaToda] = await Promise.all([fotosDoDiaLista(neg).catch(() => [] as Foto[]), fotosViradaLista(neg).catch(() => [] as Foto[])])
  const pediuBarato = PEDIU_BARATO.test(c)
  // 17/12 (Resolve): pediu mais barato e há bolões guardados abaixo do piso que ainda não foram nesta conversa: vão eles, do menor pro maior
  if (pediuBarato && pisoBarato(neg)) {
    const baratos = viradaToda.filter(f => f.preco < pisoBarato(neg)).sort((a, b) => a.preco - b.preco)
    const x = baratos.length ? await mandaGrupo(neg, cv, 'virada', 'Da Mega da Virada, os mais em conta são estes:', baratos, { modo: 'mais', max: 12 }).catch(() => ({ n: 0 })) : { n: 0 }
    if (x.n) { const { mandaTexto } = await import('./canal'); if (!/gostou de algum|separo a tua cota/.test(r)) await mandaTexto(cv, 'Gostou de algum? Me diz qual que eu já separo a tua cota.'); return x.n }
  }
  const virada = viradaParaMostrar(neg, viradaToda, pediuBarato)
  // o primeiro grupo abre sem "E" ("Da Mega da Virada tenho estes:"); o segundo continua ("E pra hoje tenho estes bolões:")
  // 07/12 (premio-codigo.ts): veio do anúncio do prêmio da vez (#PREMIO-...) e não pediu a Virada nem "mais opções": vão só as
  // fotos dos bolões DESSE jogo. Sem bolão desse jogo hoje, segue como antes (a resposta já disse que não tem e ofereceu os outros)
  const premio = !pediu && !/virada/.test(c) ? premioDasMsgs(ms) : null
  const doPremio = premio ? dia.filter(f => doJogo(premio, f.titulo)) : []
  // 11/12 (Zart, Adriano): voltou pelo anúncio da Virada, as fotos da Virada já tinham ido antes e ele recebeu só os bolões de hoje.
  // Quem pediu só a Virada (sem interesse nos do dia) recebe só a Virada; se ela já foi nesta conversa, vai de novo (as 3 mais baratas)
  const soVirada = pediuVirada && !INTERESSE_DIA.test(c) && !premio
  const grupos: ['dia' | 'virada', string, Foto[]][] = premio && doPremio.length
    ? [['dia', `${premio.artigo === 'do' ? 'Do' : 'Da'} ${premio.nome}, pra hoje tenho estes:`, doPremio]]
    : soVirada
    ? [['virada', 'Da Mega da Virada tenho estes:', virada]]
    : pediuVirada
    ? [['virada', 'Da Mega da Virada tenho estes:', virada], ['dia', 'E pra hoje tenho estes bolões:', dia]]
    : [['dia', 'Pra hoje tenho estes bolões:', dia], ['virada', 'E da Mega da Virada tenho estes:', virada]]
  // 02/12 (Rodrigo): fora do horário só a Virada vai; os do dia ficam pra manhã
  const aberto = lotericaAberta(neg)
  const modo: Modo = pediu || 'inicio'
  let n = 0, sobrou = 0, cota = modo === 'mais' || mostraTodos(neg) ? 12 : 3
  const sobra: Foto[] = []
  for (const [g, t, f] of grupos) {
    if (!aberto && g === 'dia') continue
    const x = await mandaGrupo(neg, cv, g, n ? t : t.replace(/^E (pra|da) /, (_, p) => (p === 'pra' ? 'Pra ' : 'Da ')), f, { modo, max: cota }).catch(() => ({ n: 0, sobrou: 0, sobra: [] as Foto[] }))
    n += x.n; sobrou += x.sobrou; cota -= x.n; sobra.push(...x.sobra)
  }
  if (!n && soVirada && virada.length && modo === 'inicio') {
    const x = await mandaGrupo(neg, cv, 'virada', 'Da Mega da Virada tenho estes:', virada, { modo: 'denovo', max: mostraTodos(neg) ? 12 : 3 }).catch(() => ({ n: 0, sobrou: 0, sobra: [] as Foto[] }))
    n += x.n; sobrou += Math.max(0, virada.length - x.n); sobra.push(...x.sobra)
  }
  // 11/12 (Resolve: "tem maiores?" → "Claro, seguem as outras opções:" e não veio nada): a equipe mandou foto de só alguns
  // bolões. Pediu mais (ou a Maia anunciou as outras) e não sobrou foto: manda em TEXTO os bolões que não foram em foto
  if (!n && (pediu || /seguem (as )?(outras )?opcoes/.test(r))) {
    const env = await enviadasNaConversa(cv).catch(() => ({ dia: new Set<string>(), virada: new Set<string>() }))
    const ja = semAc([...env.virada, ...env.dia].join(' | '))
    const lista: Bolao[] = [...(pediuVirada || !aberto ? (await boloesVirada(neg).catch(() => [] as Bolao[])).filter(b => pediuBarato || !pisoBarato(neg) || Number(b.preco_cota) >= pisoBarato(neg)) : []),
      ...(aberto && !pediuVirada ? ((await boloesDeHoje(neg).catch(() => null))?.itens || []) : [])]
    const resto = lista.filter(b => !b.esgotado && b.preco_cota != null && !ja.includes(semAc(nomeCurto(b))))
      .sort((a, b) => Number(a.preco_cota) - Number(b.preco_cota))
    if (resto.length) {
      const { mandaTexto } = await import('./canal')
      await mandaTexto(cv, [...new Set(resto.map(b => '• ' + nomeCurto(b) + (b.cotas ? ` (${b.cotas} cotas)` : '')))].join('\n'))   // 24/12: a mesma linha saía 4 vezes
      await mandaTexto(cv, 'Gostou de algum? Me diz qual que eu já separo a tua cota.')
      await db.evento('boloes_texto_cliente', neg.id, { conversa_id: cv.id, data: hojeBR(), itens: resto.length })
      return resto.length
    }
    // 17/12 (Resolve, Claudete): pediu "as mais em conta" depois de já ter recebido todas: a Maia disse "seguem as opções" 3 vezes
    // e não foi nada (tudo já tinha ido). Prometeu e não sobrou nada novo: manda de novo as da Virada (as 3 mais baratas se pediu
    // as mais em conta/baratas; senão todas, com o mostrar_todos)
    const env2 = await enviadasNaConversa(cv).catch(() => ({ dia: new Set<string>(), virada: new Set<string>() }))
    if (env2.virada.size) {
      const baratas = /mais em conta|mais barat|menor(es)? (preco|valor)|economic/.test(c + " " + r)
      const x = await mandaGrupo(neg, cv, "virada", "Da Mega da Virada tenho estes:", baratas ? [...viradaToda].sort((x, y) => x.preco - y.preco) : virada, { modo: "denovo", max: baratas ? 3 : (mostraTodos(neg) ? 12 : 3) }).catch(() => ({ n: 0 }))
      if (x.n) { const { mandaTexto } = await import("./canal"); if (!/gostou de algum|separo a tua cota/.test(r)) await mandaTexto(cv, "Gostou de algum? Me diz qual que eu já separo a tua cota."); return x.n }
    }
  }
  if (n) {
    const { mandaTexto } = await import('./canal')
    // 02/12 (bateria): não repete o que a resposta já disse. 06/12: só pra quem perguntou dos bolões do dia (quem veio pela Virada não)
    if (!aberto && INTERESSE_DIA.test(c) && !(/bol(oes|ao) do dia/.test(r) && /manha/.test(r))) await mandaTexto(cv, 'Os bolões do dia eu te mostro de manhã, assim que a lotérica abrir.')
    if (sobrou > 0 && modo !== 'mais') await mandaTexto(cv, textoMaisOpcoes(sobra))
    else if (!/gostou de algum|separo a tua cota/.test(r)) await mandaTexto(cv, 'Gostou de algum? Me diz qual que eu já separo a tua cota.')
  }
  return n
}

// 03/12 (Guto, Zart): de noite a Maia mostra só a Virada e diz "os bolões do dia eu te mostro de manhã". Ela precisa CUMPRIR:
// quando a equipe manda a lista do dia (e as fotos já viraram story), quem ficou esperando recebe os bolões do dia com um bom dia.
// Só vai pra quem: ouviu a promessa nas últimas 20 h, a conversa segue com a Maia (a equipe não assumiu nem escreveu depois),
// a janela de 24 h do WhatsApp está aberta e ainda não recebeu as fotos do dia hoje. Espera a lista ficar 15 min parada (a equipe
// manda foto por foto) e só com a lotérica aberta. A rotina de hora em hora chama.
export async function cumprePromessaDoDia(neg: any, agora = new Date()) {
  if (!vendeBolao(neg) || !lotericaAberta(neg, agora)) return []
  const h = await boloesDeHoje(neg).catch(() => null)
  if (!h?.itens?.length || h.data !== hojeBR()) return []
  if (h.criado_em && agora.getTime() - Date.parse(h.criado_em) < 15 * 60e3) return []
  const fotos = await fotosDoDiaLista(neg).catch(() => [] as Foto[])
  if (!fotos.length) return []
  const { janelaAbertaCv } = await import('./canal')
  const desde = new Date(agora.getTime() - 20 * 3600e3).toISOString()
  const feitos: any[] = []
  for (const cv of await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente', modo: 'ia' })) {
    if (cv.optout || String(cv.telefone || '').startsWith('55000') || !janelaAbertaCv(cv)) continue
    if (cv.ultima_msg_em && cv.ultima_msg_em < desde) continue
    const ms = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em', desc: true, limite: 40 })
    const promessa = ms.find((m: any) => m.autor === 'maia' && m.criado_em >= desde && /bol(oes|ao) do dia/.test(semAc(m.texto || '')) && /manha/.test(semAc(m.texto || '')))
    if (!promessa) continue
    // 06/12 (Zart, Ivone e Mauro): vieram pela Virada, não perguntaram dos bolões do dia e receberam "Bom dia! Como eu tinha te
    // falado...". Agora só vai pra quem pediu ou mostrou interesse nos bolões do dia
    if (!ms.some((m: any) => m.autor === 'cliente' && INTERESSE_DIA.test(semAc(semCitacao(m.texto || ''))))) continue
    if (ms.some((m: any) => (m.autor === 'dono' || m.autor === 'equipe') && m.criado_em > promessa.criado_em)) continue   // a equipe já chamou
    if (await jaMandou(neg, cv, 'dia')) continue
    const oi = horaLocal(agora, fusoDo(neg)).hora < 12 ? 'Bom dia' : 'Boa tarde'
    // no máximo 3 (sem repetir o que já foi nesta conversa) e "quer ver mais?" se tiver mais
    const x = await mandaGrupo(neg, cv, 'dia', `${oi}! Como eu tinha te falado, esses são os bolões de hoje:`, fotos, { modo: 'inicio', max: mostraTodos(neg) ? 12 : 3 }).catch(() => ({ n: 0, sobrou: 0, sobra: [] as Foto[] }))
    if (x.n) {
      const { mandaTexto } = await import('./canal')
      await mandaTexto(cv, x.sobrou > 0 ? textoMaisOpcoes(x.sobra) : 'Gostou de algum? Me diz qual que eu já separo a tua cota.')
      feitos.push({ conversa: cv.id, fotos: x.n })
    }
  }
  if (feitos.length) await db.evento('boloes_promessa_cumprida', neg.id, { data: hojeBR(), conversas: feitos.length })
  return feitos
}

// ── 02/12 (Zart): os bolões da MEGA DA VIRADA, numa lista própria que vale até o fim das apostas (31/12 às 22h; 11/12: o sorteio é 1º/01/2027 às 11h, não 31/12). A equipe manda as fotos uma vez
// (com "Virada" na mensagem, ou a IA reconhece o concurso especial); "esgotou a Virada de R$ X" tira da venda.
export const ehVirada = (b: Bolao) => /virada/.test(semAc(`${b.jogo} ${b.obs || ''} ${b.concurso || ''}`)) || /^(31\/12|0?1\/0?1)/.test(String(b.sorteio || ''))
// 25/12 (Resolve, ok do Guto): a lotérica pode parar de vender antes das 22h: meta.boloes.virada_ate = 'HH:MM' (horário de Brasília)
export const viradaAte = (neg: any) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(neg?.meta?.boloes?.virada_ate || '') ? neg.meta.boloes.virada_ate as string : '22:00')
export async function boloesVirada(neg: any): Promise<Bolao[]> {
  const e = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_virada' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
  if (!e) return []
  const ano = String(e.criado_em || '').slice(0, 4)
  // 11/12: as apostas da Virada fecham 31/12 às 22h (o sorteio é 1º/01 às 11h): dali em diante não oferece mais
  if (ano && Date.now() >= Date.parse(`${ano}-12-31T${viradaAte(neg)}:00-03:00`)) return []
  return e.detalhe?.itens || []
}
// cada foto é um bolão (a Virada tem vários bolões de 20 números com o mesmo preço, cada um com o seu bilhete): junta pela
// foto; o mesmo bolão sem foto (do texto) é trocado pelo que tem foto
// 10/12 (Zart, Amanda: "coloca esse no lugar", "é outra numeração"): o bolão novo da Virada com o mesmo jogo, números e valor
// TIRA o antigo da venda (antes os dois ficavam oferecidos). A mesma arte mandada de novo (mesmo arquivo) não entra repetida.
const TROCA = /\b(no lugar|substitu\w*|troca\w*|outra numera\w*|numeracao nova|nova numeracao|outros numeros)\b/
async function somaVirada(neg: any, novos: Bolao[], fonte: string, por: string, trocar = false) {
  const antes = await boloesVirada(neg)
  const hashes = new Set(antes.map(b => b.hash).filter(Boolean))
  novos = novos.filter(b => !b.hash || !hashes.has(b.hash))
  if (!novos.length) return { itens: antes, trocou: [] as Bolao[], repetida: true }
  const fotos = new Set(novos.map(b => b.foto).filter(Boolean)), ch = new Set(novos.map(chave))
  const trocou: Bolao[] = []
  const fica = antes.filter(b => (b.foto ? !fotos.has(b.foto) : !ch.has(chave(b))))
    .map(b => { if (trocar && !b.esgotado && ch.has(chave(b))) { trocou.push(b); return { ...b, esgotado: true } } return b })
  const itens = [...fica, ...novos.map(b => ({ ...b, jogo: /virada/i.test(b.jogo) ? b.jogo : 'Mega da Virada' }))]
    .sort((a, b) => (a.preco_cota ?? 1e9) - (b.preco_cota ?? 1e9))
  await db.evento('boloes_virada', neg.id, { itens, fonte: String(fonte || '').slice(0, 300), por, ...(trocou.length ? { trocou: trocou.length } : {}) })
  return { itens, trocou, repetida: false }
}

// 10/12 (Zart, Amanda): "o de 15 dezenas da Mega da virada" e "pois o que está oferecendo esgotou" chegaram em mensagens separadas;
// o "esgotou" sem a palavra Virada caía na lista do dia (marcou a Quina) e o de 15 seguia à venda. Agora a IA vê as duas listas e
// a conversa logo antes, e marca onde for. Também é a ferramenta da conversa do dono (bolao_esgotado).
// 14/12 (relatório da Amanda, Zart: a Lotofácil de 11/12 foi lida como "7 jogos de 17 números", era de 16; ela avisou às 9h24 e
// às 16h30 a Maia ainda ofereceu com 17, porque ninguém conseguia corrigir a lista pelo WhatsApp). A equipe diz o certo e o
// bolão é corrigido na lista (do dia ou da Virada): legenda, resposta pro cliente e arte nova saem certas dali em diante
export async function corrigeBolao(neg: any, texto: string, contexto = '', por = 'whatsapp') {
  const hoje = await boloesDeHoje(neg), v = await boloesVirada(neg)
  const dia = hoje?.itens || []
  if (!dia.length && !v.length) return null
  const lst = (bs: Bolao[]) => bs.map((b, i) => `${i}: ${linha(b)}${b.esgotado ? ' (esgotado)' : ''}`).join('\n') || '(nenhum)'
  type Fix = { lista: 'dia' | 'virada'; indices: number[]; numeros_por_jogo?: number | null; jogos?: number | null; preco_cota?: number | null; cotas?: number | null; jogo?: string | null }
  const r = await emJson<{ correcoes: Fix[] }>(
    'A equipe da lotérica está CORRIGINDO um dado de um bolão que a Maia anotou errado (quantos números por jogo, quantos jogos, valor da cota, quantas cotas ou o nome do jogo). Acha qual bolão é (pela mensagem e pela conversa logo antes) e devolve só os campos que mudam, com o valor CERTO. Bolão da Mega da Virada está na lista da Virada; o resto, na de hoje. Campo que a equipe não corrigiu fica de fora.',
    `BOLÕES DE HOJE:\n${lst(dia)}\n\nBOLÕES DA VIRADA:\n${lst(v)}\n\nCONVERSA LOGO ANTES:\n${contexto || '(nada)'}\n\nMENSAGEM DA EQUIPE: ${texto}\n\nDevolve {"correcoes":[{"lista":"dia"|"virada","indices":[0],"numeros_por_jogo":16}]}`, [], { uso: { tipo: 'dono', negocio_id: neg.id } })
  const num = (x: any) => (x == null || x === '' || isNaN(Number(x)) ? undefined : Number(x))
  let itensDia = dia, itensV = v
  const feitos: string[] = []
  for (const c of Array.isArray(r?.correcoes) ? r!.correcoes : []) {
    const base = c.lista === 'virada' ? itensV : itensDia
    const idx = (Array.isArray(c.indices) ? c.indices : []).filter(i => Number.isInteger(i) && i >= 0 && i < base.length)
    if (!idx.length) continue
    const muda: Partial<Bolao> = {}
    if (num(c.numeros_por_jogo) != null) (muda as any).numeros_por_jogo = num(c.numeros_por_jogo)
    if (num(c.jogos) != null) (muda as any).jogos = num(c.jogos)
    if (num(c.preco_cota) != null) (muda as any).preco_cota = num(c.preco_cota)
    if (num(c.cotas) != null) (muda as any).cotas = num(c.cotas)
    if (c.jogo && String(c.jogo).trim()) (muda as any).jogo = String(c.jogo).trim()
    if (!Object.keys(muda).length) continue
    const antes = idx.map(i => nomeCurto(base[i]))
    const novo = base.map((b, i) => (idx.includes(i) ? { ...b, ...muda } : b))
    if (c.lista === 'virada') itensV = novo; else itensDia = novo
    const campos = [(muda as any).jogo ? 'jogo ' + (muda as any).jogo : '', (muda as any).jogos != null ? (muda as any).jogos + ((muda as any).jogos > 1 ? ' jogos' : ' jogo') : '', (muda as any).numeros_por_jogo != null ? (muda as any).numeros_por_jogo + ' números por jogo' : '', (muda as any).preco_cota != null ? 'cota ' + reais((muda as any).preco_cota) : '', (muda as any).cotas != null ? (muda as any).cotas + ' cotas' : ''].filter(Boolean).join(', ')
    feitos.push(`${[...new Set(antes)].join(' e ')} agora com ${campos}`)
  }
  if (!feitos.length) return { ok: true, resposta: 'Não consegui achar qual bolão corrigir. Me diz o jogo, o valor da cota e o que está errado (ex.: "a Lotofácil de R$ 35,26 é de 16 números").' }
  if (itensDia !== dia) await db.evento('boloes_do_dia', neg.id, { data: hoje!.data, itens: itensDia, fonte: 'corrigiu: ' + texto.slice(0, 200), por })
  if (itensV !== v) await db.evento('boloes_virada', neg.id, { itens: itensV, fonte: 'corrigiu: ' + texto.slice(0, 200), por })
  return { ok: true, corrigido: feitos, resposta: `Corrigi: ${feitos.join('; ')}. Daqui pra frente ofereço assim pra todo mundo. Story que já foi postado com o dado errado não muda: se quiserem, apaguem ele.` }
}
export async function marcaEsgotados(neg: any, texto: string, contexto = '', por = 'whatsapp') {
  const hoje = await boloesDeHoje(neg), v = await boloesVirada(neg)
  const dia = hoje?.itens || []
  if (!dia.length && !v.length) return null
  const lst = (bs: Bolao[]) => bs.map((b, i) => `${i}: ${linha(b)}${b.recebido ? ` (arte de ${b.recebido.slice(8, 10)}/${b.recebido.slice(5, 7)})` : ''}${b.esgotado ? ' (JÁ ESGOTADO)' : ''}`).join('\n') || '(nenhum)'
  const r = await emJson<{ dia: number[]; virada: number[] }>(
    'Tu marcas quais bolões esgotaram (ou a equipe mandou parar de oferecer), pela mensagem da equipe e pela conversa logo antes. Só os que ela indica. Bolão da Mega da Virada (concurso 3100, sorteio 1º/01/2027 às 11h, apostas até 31/12 às 22h) está na lista da Virada; o resto, na lista de hoje. Se a mensagem não diz qual, vale o que a conversa logo antes cita. Entre dois iguais da Virada (mesmos números e valor), marca o que ainda NÃO está esgotado e tem arte mais antiga (o "(JÁ ESGOTADO)" já saiu da venda).',
    `BOLÕES DE HOJE:\n${lst(dia)}\n\nBOLÕES DA VIRADA:\n${lst(v)}\n\nCONVERSA LOGO ANTES:\n${contexto || '(nada)'}\n\nMENSAGEM DA EQUIPE: ${texto}\n\nDevolve {"dia":[],"virada":[]}`, [], { uso: { tipo: 'dono', negocio_id: neg.id } })
  const ok = (xs: any, n: number) => new Set<number>((Array.isArray(xs) ? xs : []).filter((i: any) => Number.isInteger(i) && i >= 0 && i < n))
  const iD = ok(r?.dia, dia.length), iV = ok(r?.virada, v.length)
  // 14/12 (Zart, Amanda: "não é pra oferecer o de 15 pra ninguém"): havia dois de 15 números iguais e a escolha caiu no que JÁ
  // estava esgotado; o outro seguiu à venda. Bolão já esgotado escolhido → vale o igual (mesmo jogo, números e valor) que ainda
  // está à venda. E "pra ninguém / nenhum / todos" tira todos os iguais
  const todosIguais = /\b(pra|para) ninguem\b|\bnenhum\b|\btodos os\b|\bnao (oferec|mand)\w* mais (o|os) de\b/.test(semAc(texto))
  const iguais = (bs: Bolao[], sel: Set<number>) => {
    for (const i of [...sel]) {
      const mesmos = bs.map((b, j) => j).filter(j => j !== i && nomeCurto(bs[j]) === nomeCurto(bs[i]) && !bs[j].esgotado)
      if (bs[i].esgotado || todosIguais) for (const j of todosIguais ? mesmos : mesmos.slice(0, 1)) sel.add(j)
    }
  }
  iguais(dia, iD); iguais(v, iV)
  if (!iD.size && !iV.size) return { ok: true, itens: dia, resposta: `Não achei esse bolão nas listas (a de hoje e a da Virada), então ele não está sendo oferecido. Se for outro, me diz o jogo, quantos números e o valor da cota.` }
  const partes: string[] = []
  let itensDia = dia
  if (iD.size) {
    itensDia = dia.map((b, i) => (iD.has(i) ? { ...b, esgotado: true } : b))
    await db.evento('boloes_do_dia', neg.id, { data: hojeBR(), itens: itensDia, fonte: 'esgotou: ' + texto.slice(0, 200), por })
    partes.push([...new Set(dia.filter((_, i) => iD.has(i)).map(nomeCurto))].join(' e ') + ' (de hoje)')
  }
  let fimVirada = ''
  if (iV.size) {
    const itens = v.map((b, i) => (iV.has(i) ? { ...b, esgotado: true } : b))
    await db.evento('boloes_virada', neg.id, { itens, fonte: 'esgotou: ' + texto.slice(0, 200), por })
    partes.push([...new Set(v.filter((_, i) => iV.has(i)).map(nomeCurto))].join(' e ') + ' (da Virada)')
    fimVirada = ` Da Virada sigo oferecendo: ${[...new Set(itens.filter(b => !b.esgotado).map(nomeCurto))].join('; ') || 'nenhum'}.`
  }
  return { ok: true, itens: itensDia, resposta: `Anotado: ${partes.join('; ')}, não ofereço mais pra ninguém.${fimVirada}` }
}

// 15/12 (Guto: "depois que a Maia faz a venda no final de semana, ela avisa que o cliente vai receber a sua cota nominal com os
// seus números assim que a equipe confirmar o pagamento e der retorno: evita reclamação se o bolão já tiver finalizado quando a
// equipe tiver acesso"). Comprovante com a lotérica FECHADA: resposta fixa (sem IA), que não diz "garantida" nem cita o bolão.
const QUANDO_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
export function textoComprovanteFechado(neg: any, lead: any, agora = new Date()) {
  const nome = String(lead?.nome || '').trim().split(/\s+/)[0]
  const abre = proximaVirada(neg, agora)
  let quando = ''
  if (abre) {
    const fuso = fusoDo(neg), a = horaLocal(abre, fuso), h = horaLocal(agora, fuso)
    const dias = Math.round((Date.parse(a.data) - Date.parse(h.data)) / 864e5)
    const hora = a.minuto ? `${a.hora}h${String(a.minuto).padStart(2, '0')}` : `${a.hora}h`
    const dia = dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : QUANDO_SEMANA[a.diaSemana]
    quando = ` A lotérica abre ${dia} a partir das ${hora}, e a equipe te responde a partir desse horário.`
  }
  return `Recebi o teu comprovante${nome ? ', ' + nome : ''}, obrigada! Assim que a equipe confirmar o pagamento e te der retorno, tu recebes a tua cota nominal, com os teus números.${quando}`
}
