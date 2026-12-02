// Maia: os BOLÕES DO DIA da lotérica (28/11, Lotérica do Zart).
// Toda manhã alguém da equipe manda pro número da Maia a lista (texto) ou a arte (foto) dos bolões do dia. A Maia lê com a IA,
// grava o evento 'boloes_do_dia' e passa a atender só com essa lista. "Esgotou o de 10" marca o item como esgotado.
// A lista do dia também vira o story do bolão do dia (stories.ts, bolaoDoDiaChegou).
import { maiaDb as db } from './db'
import { emJson } from './ia'

export type Bolao = { jogo: string; concurso?: string | null; sorteio?: string | null; premio_estimado?: string | null; numeros_por_jogo?: number | null; jogos?: number | null; cotas?: number | null; preco_cota?: number | null; obs?: string | null; esgotado?: boolean; foto?: string | null }

const semAc = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)

// só negócio de bolão: nicho lotérica, ou o cadastro fala de bolão
export const vendeBolao = (neg: any) => /loter/.test(semAc(neg?.nicho)) || /bolao|boloes/.test(semAc(JSON.stringify(neg?.contexto || {})))
const JOGOS = /\b(mega|quina|lotofacil|lotomania|timemania|dupla ?sena|dia de sorte|super ?sete|milionaria|federal|loteca|virada)\b/

// "esgotou o de 10", "acabou o bolão da quina", "o de 25 esgotou"
export function ehEsgotou(neg: any, texto: string) {
  if (!vendeBolao(neg)) return false
  const s = semAc(texto)
  return /\b(esgot\w*|acabou|acabaram|nao tem mais|nao temos mais|nao ha mais|nao tem mais cota|sem cota|vendeu tudo|vendemos tudo|zerou|zeraram)\b/.test(s) && s.length < 200   // 01/12: "não temos mais bolão da Timemania" não tirava da venda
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

const SIS = 'Tu lês a lista de bolões de loteria que a equipe de uma lotérica mandou (texto, foto da arte ou foto do RECIBO/BILHETE do bolão). Extrai cada bolão exatamente como está escrito, sem inventar nada. PREÇO DA COTA = o valor que o cliente paga por uma cota, COM a tarifa: num recibo da Caixa é o "PREÇO TOTAL" (valor da cota + tarifa de serviço), NUNCA só o "valor da cota" sem a tarifa (ex.: valor da cota R$ 18,66 + tarifa R$ 6,53 = preço total R$ 25,19 → preco_cota 25.19). Num recibo, cotas = o total de cotas do bolão ("cota 4/17" → 17) e numeros_por_jogo = quantos números tem cada jogo. Campo que não aparece fica null. Números em reais viram número (R$ 25 → 25; R$ 405,40 → 405.4). Prêmio estimado fica como texto ("R$ 82 milhões"). Bolão do concurso ESPECIAL DA VIRADA (sorteio em 31/12, ou o recibo/arte fala em Virada): jogo = "Mega da Virada".'
const FORMATO = `Devolve {"itens":[{"jogo":"Mega-Sena","concurso":null,"sorteio":"29/11","premio_estimado":"R$ 82 milhões","numeros_por_jogo":10,"jogos":1,"cotas":34,"preco_cota":50,"obs":null}]}`

// 28/11 (Guto: "a menina vai enviar as fotos dos bolões do dia, que precisam ser adicionadas às artes de story"): cada bolão lido de
// uma foto guarda o caminho dela (foto), e o story do bolão usa a foto. Foto nova no mesmo dia SOMA na lista (ela pode mandar uma
// foto por bolão); o mesmo bolão (jogo + números + preço da cota) é trocado pelo mais novo. Lista em texto troca a lista inteira,
// mas o bolão que já tinha foto continua com ela.
const chave = (b: Bolao) => [semAc(b.jogo).replace(/[^a-z0-9+]/g, ''), b.numeros_por_jogo ?? '', b.preco_cota ?? ''].join('|')
export async function registraBoloes(neg: any, d: { texto: string; imagem?: { b64: string; mime: string } | null; foto?: string | null }, por: string) {
  const hoje = await boloesDeHoje(neg)
  // 02/12: "esgotou a Virada de R$ 405": marca na lista da Virada
  if (ehEsgotou(neg, d.texto) && /virada/.test(semAc(d.texto))) {
    const v = await boloesVirada(neg)
    if (v.length) {
      const r = await emJson<{ indices: number[] }>('Tu marcas quais bolões da Mega da Virada esgotaram, pela mensagem da equipe. Só os que a mensagem indica.',
        `BOLÕES DA VIRADA:\n${v.map((b, i) => `${i}: ${linha(b)}`).join('\n')}\n\nMENSAGEM DA EQUIPE: ${d.texto}\n\nDevolve {"indices":[0]}`, [], { uso: { tipo: 'dono', negocio_id: neg.id } })
      const idx = new Set((r.indices || []).filter(i => Number.isInteger(i) && i >= 0 && i < v.length))
      if (idx.size) {
        const itens = v.map((b, i) => (idx.has(i) ? { ...b, esgotado: true } : b))
        await db.evento('boloes_virada', neg.id, { itens, fonte: 'esgotou: ' + d.texto.slice(0, 200), por })
        return { ok: true, itens: hoje?.itens || [], resposta: `Anotado: ${itens.filter((_, i) => idx.has(i)).map(nomeCurto).join(' e ')} da Virada não ofereço mais.` }
      }
    }
  }
  // "esgotou o de X": marca na lista de hoje, sem ler tudo de novo
  if (ehEsgotou(neg, d.texto) && hoje?.itens?.length) {
    const r = await emJson<{ indices: number[] }>('Tu marcas quais bolões da lista esgotaram, pela mensagem da equipe. Só os que a mensagem indica.',
      `LISTA DE HOJE:\n${hoje.itens.map((b, i) => `${i}: ${linha(b)}`).join('\n')}\n\nMENSAGEM DA EQUIPE: ${d.texto}\n\nDevolve {"indices":[0]}`, [], { uso: { tipo: 'dono', negocio_id: neg.id } })
    const idx = new Set((r.indices || []).filter(i => Number.isInteger(i) && i >= 0 && i < hoje.itens.length))
    // 02/12 (Zart, Amanda: "não temos mais bolão da Lotofácil", que nem estava na lista): não pergunta de novo, confirma que não oferece
    if (!idx.size) return { ok: true, itens: hoje.itens, resposta: `Anotado, esse não está na lista de hoje, então não ofereço. Os de hoje seguem: ${hoje.itens.filter(b => !b.esgotado).map(nomeCurto).join('; ') || 'nenhum'}.` }
    const itens = hoje.itens.map((b, i) => (idx.has(i) ? { ...b, esgotado: true } : b))
    await db.evento('boloes_do_dia', neg.id, { data: hojeBR(), itens, fonte: 'esgotou: ' + d.texto.slice(0, 200), por })
    const esg = itens.filter((_, i) => idx.has(i)).map(nomeCurto)
    return { ok: true, itens, esgotou: esg, resposta: `Anotado: ${esg.join(' e ')} ${esg.length > 1 ? 'esgotaram' : 'esgotou'}. Não ofereço mais pra ninguém hoje.` }
  }
  const r = await emJson<{ itens: Bolao[] }>(SIS, `${d.imagem ? 'A foto é a arte dos bolões do dia.' : ''}\nTEXTO DA EQUIPE: ${d.texto}\n\n${FORMATO}`, d.imagem ? [d.imagem] : [], { uso: { tipo: 'dono', negocio_id: neg.id } })
  const lidosTodos: Bolao[] = (r.itens || []).filter(b => b && b.jogo).map(b => ({ ...b, esgotado: false, foto: d.foto || null }))
  if (!lidosTodos.length) return { ok: false, itens: [], resposta: 'Não consegui ler os bolões dessa mensagem. Manda em texto, um por linha: jogo, números, cotas e preço da cota.' }
  // 02/12 (Zart, Amanda e Rodrigo: "a Maia precisa mandar as fotos do bolão da Mega da Virada e dos bolões do dia, separados"):
  // bolão da VIRADA não entra na lista do dia; vai pra lista da Virada, que vale até o sorteio (31/12) sem precisar mandar todo dia
  const daVirada = lidosTodos.filter(ehVirada), lidos = lidosTodos.filter(b => !ehVirada(b))
  let respVirada = ''
  if (daVirada.length) {
    const v = await somaVirada(neg, daVirada, d.texto, por)
    respVirada = `Anotei os bolões da Mega da Virada (${v.filter(b => !b.esgotado).length}): ${v.filter(b => !b.esgotado).map(nomeCurto).join('; ')}. Ficam valendo até o sorteio, sem precisar mandar de novo. Se algum esgotar, me avisa ("esgotou a Virada de R$ 405").`
    if (!lidos.length) return { ok: true, itens: hoje?.itens || [], virada: v, resposta: respVirada }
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
      if (v.length) linhas.push(`O CLIENTE PERGUNTOU DA MEGA DA VIRADA: estes são TODOS os bolões da Virada, do mais barato pro mais caro. Lista todos, uma linha cada (números e valor da cota), e pergunta qual ele quer (as fotos vão junto): ${v.map(linha).join(' | ')}`)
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
export async function blocoParaAtender(neg: any) {
  if (!vendeBolao(neg)) return ''
  return (await blocoDoDia(neg)) + (await blocoVirada(neg))
}
// 02/12 (Zart): a lista da Virada vai junto, separada da do dia
async function blocoVirada(neg: any) {
  const v = await boloesVirada(neg).catch(() => [] as Bolao[])
  if (!v.length) return ''
  const ab = v.filter(b => !b.esgotado), esg = v.filter(b => b.esgotado)
  return `\nBOLÕES DA MEGA DA VIRADA (lista da equipe; vale até o sorteio e SUBSTITUI os bolões da Virada do cadastro): quando o cliente falar da Virada, lista TODOS, do mais barato pro mais caro, uma linha cada (números e valor da cota), e pergunta qual ele quer. As fotos deles vão junto, separadas das do dia. Não junta com os bolões do dia na mesma lista.\n${ab.map(b => '- ' + linha(b)).join('\n') || '- (todos esgotados)'}${esg.length ? `\nESGOTADOS DA VIRADA: ${esg.map(nomeCurto).join('; ')}` : ''}`
}
async function blocoDoDia(neg: any) {
  const h = await boloesDeHoje(neg).catch(() => null)
  if (!h?.itens?.length) return '\nBOLÕES DE HOJE: a equipe ainda não mandou a lista de hoje. NÃO ofereça nem invente bolão de concurso específico (Mega, Quina etc.) que não esteja no cadastro; usa só os bolões fixos do cadastro e diz que confirma com a equipe os bolões de hoje.'
  const abertos = h.itens.filter(b => !b.esgotado), esg = h.itens.filter(b => b.esgotado)
  return `\nBOLÕES DE HOJE (lista da equipe, use só estes; os esgotados não oferece). PRIORIDADE: os bolões do dia a dia que aparecem no cadastro (Quina, Mega, Lotofácil com cotas de R$ 25 a R$ 150) são EXEMPLOS ANTIGOS e NÃO valem hoje; pra bolão do dia a dia vale SÓ esta lista. Os bolões especiais do cadastro (Mega da Virada) continuam valendo, mas quando o cliente pergunta de um jogo que está nesta lista (ex.: "tem bolão da mega?"), responde PRIMEIRO com o desta lista:\n${abertos.map(b => '- ' + linha(b)).join('\n') || '- (todos esgotados)'}${esg.length ? `\nESGOTADOS HOJE (se perguntarem, diz que esgotou e oferece outro da lista): ${esg.map(nomeCurto).join('; ')}` : ''}\nCOMO RESPONDER QUANDO MOSTRA OS BOLÕES (02/12, pedido da equipe): o sistema manda JUNTO as fotos dos bolões de hoje, pro cliente ver a numeração. Então escreve CURTO: uma linha por bolão (jogo, números e valor da cota), sem prêmio estimado, sem concurso, sem explicar como funciona a cota nem o título ao portador (isso só se o cliente perguntar), e fecha com uma pergunta curta ("Qual tu queres?"). No máximo 4 linhas no total. Esta lista é a COMPLETA de hoje (a equipe mandou de manhã). Se o cliente pedir um jogo que não está nela nem no cadastro, tu JÁ SABE a resposta: hoje não tem bolão desse jogo. Diz isso e oferece os da lista. NÃO pergunta à equipe nem ao dono e NÃO promete retorno sobre isso.`
}

// 02/12 (Zart, áudio da Amanda): "a Maia não manda foto dos bolões; a gente sempre manda foto pro cliente ver a numeração, e é
// muita mensagem por escrito, o cliente com pressa não lê". Quando a resposta apresenta os bolões, o sistema manda junto as fotos
// de hoje (as dos stories do bolão: o bilhete sem o código, com o cartão do bolão; ou a arte pronta da equipe), uma vez por dia
// em cada conversa. Devolve quantas fotos saíram.
async function fotosDoDia(neg: any, cv: any, resposta: string) {
  if (!vendeBolao(neg)) return 0
  const h = await boloesDeHoje(neg).catch(() => null)
  if (!h?.itens?.length) return 0
  const t = semAc(resposta)
  const citados = h.itens.filter(b => !b.esgotado && (t.includes(semAc(b.jogo).split(' ')[0]) || (b.preco_cota != null && t.includes(String(b.preco_cota).replace('.', ',')))))
  if (!citados.length) return 0
  const hoje = h.data
  const ja = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_fotos_cliente' }, { ordem: 'criado_em', desc: true, limite: 50 }))
    .some((e: any) => e.detalhe?.conversa_id === cv.id && e.detalhe?.data === hoje && (e.detalhe?.grupo || 'dia') === 'dia')
  if (ja) return 0
  const lotes = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: false, limite: 60 }))
    .filter((e: any) => e.detalhe?.data === hoje && e.detalhe?.lote === 'bolao' && ['postado', 'aguardando'].includes(e.detalhe?.status) && e.detalhe?.imgs?.[0]?.caminho)
  // dentro da conversa vai a FOTO do bolão, não o story (o story tem a faixa "Bolões no WhatsApp", sem sentido aqui): a arte pronta
  // da equipe como veio, ou o bilhete já limpo do código (o -limpa.jpg que o story guardou). Sem nenhum dos dois, vai o story.
  const vistos = new Set<string>(), fotos: { caminho: string; titulo: string }[] = []
  for (const e of lotes) {
    const f = (e.detalhe.fotos || [])[0] as string | undefined
    const chave = f || e.detalhe.lista || e.detalhe.imgs[0].caminho
    if (vistos.has(chave)) continue
    vistos.add(chave)
    let caminho = e.detalhe.imgs[0].caminho
    if (f) {
      const md: any = await db.um('midias', { path: f }).catch(() => null)
      const desc = semAc(String(md?.descricao || ''))
      const ehArte = /\barte\b|divulga/.test(desc) && (!/recibo|bilhete|comprovante de aposta/.test(desc) || /arte (de anuncio|da |do |pronta)|pronta para anuncio|whatsapp|18\+/.test(desc))
      const limpa = String(f).replace(/\.[a-z0-9]+$/i, '') + '-limpa.jpg'
      if (ehArte) caminho = f
      else if (await db.baixa(limpa).then((b: any) => !!b?.length).catch(() => false)) caminho = limpa
    }
    fotos.push({ caminho, titulo: e.detalhe.titulo || '' })
  }
  if (!fotos.length) return 0
  const { mandaImagem } = await import('./canal')
  let n = 0
  for (const f of fotos.slice(0, 6)) {
    const link = await db.link(f.caminho, 3 * 86400).catch(() => null)
    if (!link) continue
    const r: any = await mandaImagem(cv, link, f.titulo && f.titulo !== 'lista dos bolões' ? f.titulo : '').catch(() => null)
    if (r !== null) n++
  }
  if (n) await db.evento('boloes_fotos_cliente', neg.id, { conversa_id: cv.id, data: hoje, fotos: n, grupo: 'dia' })
  return n
}

// ── 02/12 (Zart): os bolões da MEGA DA VIRADA, numa lista própria que vale até o sorteio (31/12). A equipe manda as fotos uma vez
// (com "Virada" na mensagem, ou a IA reconhece o concurso especial); "esgotou a Virada de R$ X" tira da venda.
export const ehVirada = (b: Bolao) => /virada/.test(semAc(`${b.jogo} ${b.obs || ''} ${b.concurso || ''}`)) || /^31\/12/.test(String(b.sorteio || ''))
export async function boloesVirada(neg: any): Promise<Bolao[]> {
  const e = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_virada' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
  if (!e) return []
  const ano = String(e.criado_em || '').slice(0, 4)
  if (ano && hojeBR() > `${ano}-12-31`) return []   // passou o sorteio
  return e.detalhe?.itens || []
}
async function somaVirada(neg: any, novos: Bolao[], fonte: string, por: string) {
  const antes = await boloesVirada(neg)
  const ch = new Set(novos.map(chave))
  const itens = [...antes.filter(b => !ch.has(chave(b))), ...novos.map(b => ({ ...b, jogo: /virada/i.test(b.jogo) ? b.jogo : 'Mega da Virada' }))]
    .sort((a, b) => (a.preco_cota ?? 1e9) - (b.preco_cota ?? 1e9))
  await db.evento('boloes_virada', neg.id, { itens, fonte: String(fonte || '').slice(0, 300), por })
  return itens
}
// as fotos da Virada, do mais barato pro mais caro (o bilhete limpo do código, ou a arte pronta da equipe), 1 vez por dia por conversa
async function fotosVirada(neg: any, cv: any) {
  const v = (await boloesVirada(neg)).filter(b => !b.esgotado && b.foto)
  if (!v.length) return 0
  const hoje = hojeBR()
  const ja = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_fotos_cliente' }, { ordem: 'criado_em', desc: true, limite: 50 }))
    .some((e: any) => e.detalhe?.conversa_id === cv.id && e.detalhe?.data === hoje && e.detalhe?.grupo === 'virada')
  if (ja) return 0
  const { mandaImagem } = await import('./canal')
  const { fotoSemCodigo } = await import('./stories')
  const vistos = new Set<string>()
  let n = 0
  for (const b of v) {
    const f = String(b.foto)
    if (vistos.has(f)) continue
    vistos.add(f)
    const md: any = await db.um('midias', { path: f }).catch(() => null)
    const desc = semAc(String(md?.descricao || ''))
    const ehArte = /\barte\b|divulga/.test(desc) && (!/recibo|bilhete|comprovante de aposta/.test(desc) || /arte (de anuncio|da |do |pronta)|pronta para anuncio|whatsapp|18\+/.test(desc))
    const caminho = ehArte ? f : await fotoSemCodigo(neg, f).catch(() => null)   // bilhete com o código nunca vai cru
    if (!caminho) continue
    const link = await db.link(caminho, 3 * 86400).catch(() => null)
    if (!link) continue
    const titulo = v.filter(x => x.foto === f).map(nomeCurto).join(' e ')
    const r: any = await mandaImagem(cv, link, titulo).catch(() => null)
    if (r !== null) n++
    if (n >= 8) break
  }
  if (n) await db.evento('boloes_fotos_cliente', neg.id, { conversa_id: cv.id, data: hoje, fotos: n, grupo: 'virada' })
  return n
}
// a resposta mostrou bolões: as fotos vão junto, a da Virada e a do dia separadas (cada grupo só se a resposta falou dele)
export async function mandaFotosDosBoloes(neg: any, cv: any, resposta: string) {
  if (!vendeBolao(neg)) return 0
  let n = 0
  if (/virada/.test(semAc(resposta))) n += await fotosVirada(neg, cv).catch(() => 0)
  n += await fotosDoDia(neg, cv, resposta.replace(/mega da virada/gi, '')).catch(() => 0)
  return n
}
