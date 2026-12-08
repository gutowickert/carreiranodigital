// Maia: as REGRAS DE CONTEÚDO da loja (08/12, Guto pras duas lotéricas). Duas regras que a equipe da loja pediu e que a Maia
// furava porque ficavam só soltas em contexto.evitar (texto no meio do JSON, cortado no prompt):
//   1) arte de bolão NÃO vai pro feed (é só story);
//   2) nunca falar de sorteio que já passou: conferir a data do sorteio antes de publicar.
// Onde ficam as regras de cada negócio: as regras da equipe são eventos 'regra' (aprendizado.ts), copiadas pra
// negocios.contexto.regras_aprendidas (area 'criacao' = posts, stories, legendas e anúncios; 'atendimento' = clientes). O que a loja
// pediu no cadastro fica em contexto.evitar. Este arquivo junta as duas coisas num bloco só pros prompts de criação
// (jeitoDaLegenda em social.ts: grade da semana, carrossel e ajuste de legenda; pauta-semana.ts) e faz a TRAVA no código:
//   - travaDoFeed: post de feed com arte de bolão, ou que cita sorteio com data que já passou (ou "sorteio hoje" escrito noutro dia),
//     não é publicado: volta pra revisão da equipe com o motivo (social.ts, publica). Na criação o motivo já vai pra nota da equipe.
//   - sorteioPassou: o bolão com sorteio no passado não entra no story (stories.ts).
import { maiaDb as db } from './db'
import { textoRegrasAprendidas } from './aprendizado'

const sem = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
// a data de Brasília (AAAA-MM-DD)
export const diaBR = (d = new Date()) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10)
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const somaDias = (iso: string, n: number) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10)

// negócio de loteria/jogo (as regras fixas de bolão só valem pra ele)
export const ehLoterica = (neg: any) => /loter|bolao|aposta/.test(sem(`${neg?.nicho || ''} ${neg?.nome || ''}`))

// a descrição da mídia (o que a IA viu quando ela chegou) é de arte de bolão, recibo ou bilhete? Mesmo critério dos stories e do
// boloes.ts: arte/divulgação de bolão, foto do recibo/bilhete/comprovante da aposta, ou a lista dos bolões
export function ehMaterialDeBolao(desc: string) {
  const d = sem(desc)
  if (/\brecibo\b|comprovante de aposta|lista (de|dos) boloes/.test(d)) return true
  if (/bilhete/.test(d) && /bolao|boloes|cota/.test(d)) return true
  return /bolao|boloes/.test(d) && /\barte\b|divulga|\bcotas?\b|preco|premio estimado|r\$/.test(d)
}

// o bloco que entra nos prompts de criação (legenda, carrossel, grade, pauta). Vazio quando o negócio não tem nada
export function regrasDeConteudo(neg: any, agora = new Date()): string {
  const linhas: string[] = []
  const ev = neg?.contexto?.evitar
  const evitar = Array.isArray(ev) ? ev.map(String).join(' ') : String(ev || '').trim()
  if (evitar) linhas.push(`- O QUE A LOJA PEDIU PRA EVITAR: ${evitar}`)
  const aprendidas = textoRegrasAprendidas(neg, 'criacao').trim()
  if (ehLoterica(neg)) {
    // as duas regras fixas de lotérica (se a equipe já gravou a mesma regra no negócio, não repete)
    if (!/so story/.test(sem(aprendidas))) linhas.push('- Arte de bolão (a arte, a lista ou o recibo do bolão do dia) é SÓ story: nunca vai pro feed (post, carrossel ou reels).')
    if (!/sorteio que ja passou/.test(sem(aprendidas))) linhas.push('- Nunca fala de sorteio que já passou: se o sorteio ou concurso já aconteceu, não cita (nem o concurso, nem o prêmio).')
    linhas.push(`- HOJE é ${ddmm(diaBR(agora))}: confere a data de todo sorteio ou concurso antes de citar. Na dúvida sobre a data, não põe data nem "hoje". O post pode sair dias depois de escrito: prefere o dia da semana com a data ("sorteio de sábado, 12/12") a "hoje" ou "amanhã".`)
  }
  if (!linhas.length && !aprendidas) return ''
  return `\nREGRAS DA LOJA PRA CONTEÚDO (valem sempre, acima do teu gosto):\n${linhas.join('\n')}${aprendidas ? '\n' + aprendidas : ''}`
}

// as datas citadas perto de sorteio/concurso num texto, em AAAA-MM-DD (o ano é o mais perto do dia em que o texto foi escrito)
const PALAVRA_SORTEIO = /sorteio|sorteia|sortead|concurso|acumul|premio estimado|bolao|boloes|mega|quina|lotofacil|lotomania|timemania|dupla sena|dia de sorte|milionaria|super sete|loteria/
export function datasDeSorteio(texto: string, escritoEm: string): string[] {
  const t = sem(texto)
  if (!PALAVRA_SORTEIO.test(t)) return []
  const out: string[] = []
  for (const m of t.matchAll(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d/])/g)) {
    const d = +m[1], mes = +m[2]
    if (d < 1 || d > 31 || mes < 1 || mes > 12) continue
    // 99983/1949 de telefone não casa (lookbehind); "24/7" (horário) casa como data: só conta se o texto fala de sorteio perto dela
    const perto = t.slice(Math.max(0, (m.index || 0) - 60), (m.index || 0) + m[0].length + 40)
    if (!PALAVRA_SORTEIO.test(perto) && !/\b(hoje|amanha|dia|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(perto)) continue
    let ano = m[3] ? +m[3] : 0
    if (ano && ano < 100) ano += 2000
    if (!ano) {
      const a0 = +escritoEm.slice(0, 4)
      ano = [a0 - 1, a0, a0 + 1].map(a => ({ a, dist: Math.abs(Date.parse(`${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}T12:00:00Z`) - Date.parse(escritoEm + 'T12:00:00Z')) })).sort((x, y) => x.dist - y.dist)[0].a
    }
    out.push(`${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
  }
  return out
}

// o texto cita sorteio que já passou? Devolve os motivos (vazio = pode). escritoEm: o dia (Brasília) em que o texto foi escrito
export function sorteioVencidoNoTexto(texto: string, escritoEm: string, agora = new Date()): string[] {
  const hoje = diaBR(agora), t = sem(texto), out: string[] = []
  for (const d of datasDeSorteio(texto, escritoEm)) if (d < hoje) out.push(`cita sorteio de ${ddmm(d)}, que já passou`)
  if (PALAVRA_SORTEIO.test(t)) {
    // "sorteio hoje" escrito num dia e publicado noutro: o "hoje" virou passado
    if (/\b(sorteio|sorteia|sorteado|concurso)\b[^.!?\n]{0,25}\bhoje\b|\bhoje\b[^.!?\n]{0,25}\b(sorteio|sorteia|tem sorteio|e o sorteio)\b/.test(t) && escritoEm < hoje) out.push(`fala em "sorteio hoje", mas foi escrito em ${ddmm(escritoEm)}`)
    if (/\b(sorteio|sorteia|concurso)\b[^.!?\n]{0,25}\bamanha\b|\bamanha\b[^.!?\n]{0,25}\b(sorteio|sorteia)\b/.test(t) && somaDias(escritoEm, 1) < hoje) out.push(`fala em "sorteio amanhã", mas foi escrito em ${ddmm(escritoEm)} (o sorteio já passou)`)
  }
  return [...new Set(out)]
}

// o bolão (item da lista do dia: sorteio "dd/mm" ou "dd/mm/aaaa") tem sorteio que já passou?
export function sorteioPassou(item: any, agora = new Date()): boolean {
  const hoje = diaBR(agora)
  const s = String(item?.sorteio || '').match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/)
  if (!s) return false
  const ds = datasDeSorteio(`sorteio ${s[0]}`, hoje)
  return !!ds[0] && ds[0] < hoje
}

// a TRAVA do feed: o que impede um post de feed de sair. midias: [{caminho}] (as do post). criadoEm: quando a legenda foi escrita
export async function travaDoFeed(neg: any, d: { legenda: string; midias?: { caminho?: string; url?: string }[]; criadoEm?: string | null }, agora = new Date()): Promise<string[]> {
  const motivos: string[] = []
  if (ehLoterica(neg)) {
    for (const m of d.midias || []) {
      const c = String(m.caminho || '')
      if (/\/(stories|premio-da-vez)\//.test(c)) { motivos.push('arte de bolão não vai pro feed (só story)'); break }
      if (!c) continue
      const md: any = await db.um('midias', { path: c }).catch(() => null)
      if (md && ehMaterialDeBolao(`${md.descricao || ''} ${md.legenda || ''}`)) { motivos.push('arte de bolão não vai pro feed (só story)'); break }
    }
  }
  const escrito = d.criadoEm ? diaBR(new Date(d.criadoEm)) : diaBR(agora)
  motivos.push(...sorteioVencidoNoTexto(d.legenda || '', escrito, agora))
  return motivos
}
