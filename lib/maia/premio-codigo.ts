// Maia: o código do ANÚNCIO DO PRÊMIO DA VEZ na conversa (07/12, pedido do Guto: "colocar a mensagem específica do anúncio pra
// Maia reconhecer quando atender"). O anúncio leva pro /bolao com ?premio=<jogo>-<concurso>; o botão do WhatsApp do site manda
// "Oi! Vi o anúncio da Dupla Sena (concurso 3041, sorteio 07/12) e quero ver os bolões. #PREMIO-DUPLASENA-3041 #Z7K2QF".
// Aqui a Maia:
//   - lê o código (codigoPremio) e guarda no lead de qual anúncio a pessoa veio (marcaPremio: anuncio_ref + evento 'premio_da_vez')
//   - abre a conversa pelos bolões DAQUELE jogo da lista do dia, no máximo 3, explicando a cota antes do preço (blocoDoPremio);
//     sem bolão desse jogo hoje, diz com honestidade, oferece o que tem e passa pra equipe
//   - as fotos que vão junto são só as desse jogo (boloes.ts, mandaFotosDosBoloes usa premioDasMsgs)
// O fluxo da Mega da Virada não muda: sem o código, tudo segue como antes; com o código, a Virada só entra se a pessoa perguntar.
import { maiaDb as db } from './db'

export const JOGOS_PREMIO: Record<string, { nome: string; artigo: 'da' | 'do'; re: RegExp }> = {
  megasena: { nome: 'Mega-Sena', artigo: 'da', re: /^mega[- ]?sena\b/ },
  quina: { nome: 'Quina', artigo: 'da', re: /^quina\b/ },
  lotofacil: { nome: 'Lotofácil', artigo: 'da', re: /^loto ?facil\b/ },
  maismilionaria: { nome: '+Milionária', artigo: 'da', re: /^\+? ?milionaria\b|^mais milionaria\b/ },
  timemania: { nome: 'Timemania', artigo: 'da', re: /^timemania\b/ },
  duplasena: { nome: 'Dupla Sena', artigo: 'da', re: /^dupla ?sena\b/ },
  diadesorte: { nome: 'Dia de Sorte', artigo: 'do', re: /^dia de sorte\b/ },
  lotomania: { nome: 'Lotomania', artigo: 'da', re: /^lotomania\b/ },
  supersete: { nome: 'Super Sete', artigo: 'da', re: /^super ?sete\b/ },
}
const semAc = (s: any) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
export type Premio = { api: string; nome: string; artigo: 'da' | 'do'; concurso: number; codigo: string; ref: string }

const RE = /#PREMIO-([A-Za-z]{4,16})-(\d{1,5})(?![A-Za-z0-9])/
export function codigoPremio(texto: string): Premio | null {
  const m = RE.exec(String(texto || ''))
  if (!m) return null
  const api = m[1].toLowerCase(), j = JOGOS_PREMIO[api]
  if (!j) return null
  const concurso = Number(m[2])
  return { api, nome: j.nome, artigo: j.artigo, concurso, codigo: `#PREMIO-${api.toUpperCase()}-${concurso}`, ref: `premio-da-vez:${api}-${concurso}` }
}
// o bolão (ou a foto, pelo título "Dupla Sena 10 números R$ 25") é desse jogo?
export const doJogo = (p: Pick<Premio, 'api'>, jogoOuTitulo: string) => !!JOGOS_PREMIO[p.api]?.re.test(semAc(jogoOuTitulo)) && !/virada/.test(semAc(jogoOuTitulo))

// o prêmio desta conversa: o código mais recente que o CLIENTE mandou nas últimas 48 h
export function premioDasMsgs(msgs: any[], agora = Date.now()): Premio | null {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]
    if (m?.autor !== 'cliente') continue
    if (m.criado_em && agora - Date.parse(m.criado_em) > 48 * 3600e3) break
    const p = codigoPremio(m.texto)
    if (p) return p
  }
  return null
}

// guarda no lead de qual anúncio veio (uma vez por código). Nunca derruba o atendimento (quem chama põe .catch)
export async function marcaPremio(neg: any, lead: any, p: Premio) {
  if (!lead?.id) return
  const ja = (await db.lista('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'premio_da_vez' })).some((e: any) => e.detalhe?.codigo === p.codigo)
  if (!ja) await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'premio_da_vez', autor: 'maia', detalhe: { origem: 'premio-da-vez', jogo: p.api, nome: p.nome, concurso: p.concurso, codigo: p.codigo } })
  if (!lead.anuncio_ref) await db.atualiza('leads', { id: lead.id }, { anuncio_ref: p.ref })
}

// o pedaço do pedido da IA: como abrir a conversa de quem veio do anúncio do prêmio da vez
export async function blocoDoPremio(neg: any, msgs: any[]): Promise<string> {
  const p = premioDasMsgs(msgs)
  if (!p) return ''
  const { boloesDeHoje, lotericaAberta, linha, tresOpcoes } = await import('./boloes')
  const h = await boloesDeHoje(neg).catch(() => null)
  const vivos = (h?.itens || []).filter(b => !b.esgotado)
  const desse = vivos.filter(b => doJogo(p, String(b.jogo || ''))).sort((a, b) => (a.preco_cota ?? 1e9) - (b.preco_cota ?? 1e9))
  const nomeArt = `${p.artigo} ${p.nome}`
  let t = `\nVEIO DO ANÚNCIO DO PRÊMIO DA VEZ (código ${p.codigo} na mensagem): a pessoa viu o anúncio ${nomeArt} (concurso ${p.concurso}). VALE MAIS que o jeito geral de mostrar os bolões: abre pelos bolões ${nomeArt}, NÃO pelo cardápio inteiro e NÃO pela Mega da Virada (a Virada só se ela perguntar). Nunca promete prêmio nem fala em chance.`
  const cota = `Antes de qualquer preço, explica em 1 frase o que é a cota (uma parte do bolão: o grupo joga junto e, se sair prêmio, ele é dividido entre as cotas), depois o valor de cada opção.`
  if (desse.length && lotericaAberta(neg)) {
    t += `\nBOLÕES ${nomeArt.toUpperCase()} NA LISTA DE HOJE (mostra no máximo estes 3: o mais barato, um do meio e o maior):\n${tresOpcoes(desse).map(b => '- ' + linha(b)).join('\n')}\nResponde curto: uma linha dizendo que tem bolão ${nomeArt} hoje. ${cota} O sistema manda as fotos desses bolões logo depois. Fecha perguntando qual ela quer.`
  } else if (desse.length) {
    t += `\nTem bolão ${nomeArt} na lista de hoje, mas a lotérica está FECHADA agora. Diz isso com honestidade e que de manhã, quando abrir, tu mandas as opções ${nomeArt} pra ela escolher (a Virada pode vender agora, se ela quiser). ${cota}`
  } else if (!h?.itens?.length) {
    t += `\nA equipe ainda NÃO mandou a lista de bolões de hoje: NÃO inventa bolão ${nomeArt}. Diz que vai confirmar com a equipe os bolões ${nomeArt} de hoje e chama passar_para_o_dono com o motivo "veio do anúncio ${nomeArt} (${p.codigo}): quer bolão ${nomeArt}, a lista de hoje ainda não chegou".`
  } else {
    t += `\nHoje NÃO tem bolão ${nomeArt} na lista. Diz isso com honestidade, numa frase, oferece no máximo 3 dos bolões que tem hoje (da lista) e chama passar_para_o_dono com o motivo "veio do anúncio ${nomeArt} (${p.codigo}) e não tem bolão ${nomeArt} na lista de hoje", pra equipe ver se monta um. ${cota}`
  }
  return t
}
