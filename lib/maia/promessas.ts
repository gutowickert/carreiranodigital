// Maia · 23/12 (Deck 645 e 646, pedidos 635 e 636 do Guto, leitura das conversas de 22/12): promessa sem retorno vira aviso,
// e a retomada não sai pra quem está esperando resposta NOSSA. Nenhuma mudança no banco (maia_msgs, maia_lead_eventos, maia_eventos).
//
// 645 · PROMESSA. Quando alguém promete voltar pro cliente, nasce uma pendência com prazo:
//   - a equipe (autor 'dono': painel ou celular): "já te passo", "vou ver com o Anderson", "te mando o orçamento amanhã"...
//   - a Maia, só quando depende de gente: "isso eu confirmo com a equipe", "o advogado vai te ligar", "te volto amanhã até as 10h"
//     (o "vou te enviar as opções" que ela mesma cumpre na hora não conta). Se a promessa dela já virou pergunta pro dono
//     (pergunta_cliente na mesma hora) ou a conversa foi passada pro dono (modo humano), segue o caminho que já existe (humano.ts,
//     pendencias.ts), que agora também usa o prazo.
//   Prazo (sugestão do Guto): pergunta que só o dono responde / voltar com a resposta = 2 h; horário ou orçamento prometido =
//   1 dia útil (domingo não conta); hora escrita na promessa ("amanhã até as 10h") = a hora escrita. Pedido completo sem
//   vendedor (cliente quer fechar) é o 'fechar' das pendências do dono: 1ª cobrança aos 30 min (pendencias.ts).
//   Some sozinha com resposta de GENTE: a equipe escreve de verdade na conversa (cumprimento curto ou "ok" não fecha, como na TRES),
//   a pergunta é respondida (pergunta_respondida), ou o contato vira ganho/perdido. A Maia nunca fecha promessa (nem a dela).
//   Venceu: avisa quem atende o negócio (conversaDaOperacao) e a equipe CND, uma vez por promessa (maia_eventos 'promessa_vencida').
//   A rotina é de hora em hora: o aviso sai até ~1 h depois do prazo.
// 646 · RETOMADA (decideRetomada, chamada em rotina.ts antes de mandar):
//   1. pendência nossa aberta (pergunta do cliente sem resposta, comprovante esperando conferência, promessa aberta) → não manda;
//      avisa a equipe uma vez e a retomada espera (volta a valer quando a pendência fecha);
//   2. já pagou (venda nas últimas 72 h) → não manda convite: a retomada é cancelada;
//   3. a última resposta da equipe vai no pedido do texto como palavra final, e o texto é conferido (contradizRespondida): se
//      diz que "ainda confirma com a equipe" depois de a equipe ter respondido, não sai;
//   4. o cliente disse não ("não quero", "sem interesse", "pode parar", "agora não") → cancela as próximas.
import { maiaDb as db } from './db'
import { conversaDaOperacao, mandaTexto, avisaEquipe, nomeDaOperacao } from './canal'
import { podeFalar } from './horario'
import { emConfiguracao } from './wa-negocio'

const MIN = 60e3, H = 60 * MIN, D = 24 * H
export const sa = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export type TipoPromessa = 'retorno' | 'orcamento_horario'
export type Promessa = { msg_id: string; conversa_id: string; autor: string; tipo: TipoPromessa; texto: string; desde: string; prazo: string }
export type DecisaoRetomada = { manda: true; palavraFinal: string | null } | { manda: false; acao: 'esperar' | 'cancelar'; motivo: string; chave?: string; aviso?: string }

// a Maia só promete de verdade quando depende de gente (a equipe, o dono, o advogado...) ou de um tempo futuro
const GENTE = '(a equipe|o pessoal|o dono|a dona|o responsavel|a responsavel|o advogado|a advogada|o doutor|a doutora|o gerente|a gerente|o atendente|a atendente)'
const RX_DEPENDE = new RegExp([
  `\\b(vou|ja vou|deixa eu|preciso) (ver|verificar|confirmar|consultar|checar|conferir|perguntar|falar|alinhar) com\\b`,
  `\\b(confirmo|vejo|verifico|consulto|pergunto|falo|alinho)( isso)? com ${GENTE}`,
  `\\bainda (confirmo|vejo|verifico)\\b`,
  `\\b${GENTE}( ja)? (vai|vao|ira|deve) te (chamar|ligar|responder|retornar|passar|mandar|enviar|atender|dar retorno)\\b`,
  `\\b(esta|estamos|ta|to|estou) (confirmando|vendo|verificando|conferindo|consultando)\\b`,
  `\\bte (volto|retorno|dou (um )?retorno|respondo|aviso|ligo)\\b.{0,40}\\b(hoje|amanha|ate|daqui|em breve|logo|assim que|mais tarde|com a resposta)\\b`,
  `\\bretorno (contigo|com voce|hoje|amanha|em breve|logo)\\b`,
].join('|'))
// a equipe: também as promessas comuns de atendimento ("já te passo", "vou te mandar", "só um minuto")
const RX_EQUIPE = new RegExp([
  RX_DEPENDE.source,
  `\\b(ja|logo|em seguida) (te |lhe )?(passo|retorno|confirmo|aviso|digo|mando|envio|falo|respondo)\\b`,
  `\\b(te|lhe) (passo|mando|envio|retorno|confirmo|aviso|chamo|ligo|respondo)\\b.{0,50}\\b(ja|logo|em seguida|daqui|hoje|amanha|ate|mais tarde|depois|assim que|segunda|terca|quarta|quinta|sexta|sabado)\\b`,
  `\\b(vou|ja vou|vamos|a gente vai) (te |lhe )?(enviar|mandar|passar|retornar|responder|ligar|confirmar|avisar|fazer o orcamento|preparar)\\b`,
  `\\b(vou|vamos|deixa eu|preciso|ja vou) (ver|verificar|confirmar|consultar|checar|conferir|perguntar|olhar|alinhar)\\b`,
  `\\b(so|aguarda|aguarde) um (minuto|minutinho|instante|instantinho|momento)\\b`,
].join('|'))
const RX_ORC = /\b(orcamento|horario|agendar|agendamento|agenda|visita|proposta|valores|precos?)\b/
// já cumprida na própria mensagem ("segue o orçamento", "te passei")
const RX_CUMPRIDA = /\b(segue|em anexo|anexei|enviei|mandei|te passei|aqui esta|aqui vai)\b/

export function promessaDe(texto: any, autor: 'maia' | 'dono' | string): TipoPromessa | null {
  const s = sa(texto)
  if (!s.trim() || RX_CUMPRIDA.test(s)) return null
  if (!(autor === 'dono' ? RX_EQUIPE : RX_DEPENDE).test(s)) return null
  return RX_ORC.test(s) ? 'orcamento_horario' : 'retorno'
}

// mensagem da equipe que é resposta de verdade (cumprimento curto, "ok", "obrigado" não é voltar com a resposta)
export function respostaDeVerdade(m: any) {
  if (m?.tipo && m.tipo !== 'texto') return true
  const s = sa(m?.texto).trim()
  if (s.length < 4) return false
  if (s.length <= 40 && /^(oi|ola|bom dia|boa tarde|boa noite|tudo bem|tudo bom|td bem|e ai|ok|okay|obrigad|valeu|blz|beleza|certo|perfeito|combinado)/.test(s)
    && !/(segue|anexo|orcamento|valor|preco|r\$|[0-9]|prazo|horario|pedido|entrega|cota|bolao)/.test(s)) return false
  return true
}

// 1 dia útil: amanhã na mesma hora; caiu no domingo (Brasília), vai pra segunda
export function diaUtil(t: number) {
  let d = t + D
  if (new Date(d - 3 * H).getUTCDay() === 0) d += D
  return d
}
// o prazo: a hora escrita ("amanhã até as 10h", "hoje até as 17h", "até as 10h"); senão 2 h ou 1 dia útil
export function prazoDaPromessa(texto: any, tipo: TipoPromessa, t0: number) {
  const s = sa(texto)
  const m = s.match(/\b(amanha|hoje)?\b[^0-9?]{0,25}?\b(?:ate as|ate|as|a partir das)\s*(\d{1,2})\s*(?:h\b|:00|horas)/)
  if (m && +m[2] >= 6 && +m[2] <= 22) {
    const br = new Date(t0 - 3 * H)
    let d = Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate(), +m[2] + 3, 0)
    if (m[1] === 'amanha') d += D
    else if (!m[1] && d <= t0) d += D
    if (d > t0) return d
  }
  return tipo === 'orcamento_horario' ? diaUtil(t0) : t0 + 2 * H
}

// as promessas abertas de UMA conversa (msgs em ordem; evs = lead_eventos do contato). Fica só a mais nova (não empilha aviso).
export function promessasAbertas(msgs: any[], evs: any[] = [], opc: { lead?: any; conversa?: any; agora?: number; dias?: number } = {}): Promessa[] {
  const agora = opc.agora ?? Date.now(), desde = new Date(agora - (opc.dias ?? 7) * D).toISOString()
  if (opc.lead && ['ganho', 'perdido'].includes(opc.lead.etapa)) return []
  let aberta: Promessa | null = null
  for (const m of msgs) {
    if (!m?.criado_em || m.criado_em < desde || (m.autor !== 'maia' && m.autor !== 'dono')) continue
    const tipo = promessaDe(m.texto, m.autor)
    if (!tipo) continue
    const t = Date.parse(m.criado_em)
    if (m.autor === 'maia') {
      // virou pergunta pro dono, ou a conversa foi passada pro dono: o caminho que já existe cuida (e não duplica aviso)
      if (evs.some(e => e.tipo === 'pergunta_cliente' && Math.abs(Date.parse(e.criado_em) - t) < 3 * MIN)) continue
      if (opc.conversa?.modo === 'humano') continue
    }
    const fechou = msgs.some(x => x.autor === 'dono' && x.criado_em > m.criado_em && x !== m && x.id !== m.id && respostaDeVerdade(x))
      || evs.some(e => ['pergunta_respondida', 'ganho', 'perdido'].includes(e.tipo) && e.criado_em > m.criado_em)
    if (fechou) continue
    aberta = { msg_id: String(m.id), conversa_id: String(m.conversa_id || opc.conversa?.id || ''), autor: m.autor, tipo, texto: String(m.texto).slice(0, 200), desde: m.criado_em, prazo: new Date(prazoDaPromessa(m.texto, tipo, t)).toISOString() }
  }
  return aberta ? [aberta] : []
}

// perguntas do cliente pro dono ainda sem resposta (inclui o comprovante esperando conferência)
export function perguntasAbertas(evs: any[]) {
  return evs.filter(e => e.tipo === 'pergunta_cliente' && !evs.some(x => (x.tipo === 'pergunta_respondida' || (e.detalhe?.comprovante && x.tipo === 'ganho')) && x.criado_em > e.criado_em))
}

const RX_NAO = /\b(nao (quero|tenho (mais )?interesse|preciso( mais)?|vou querer|me interessa|vou (fazer|comprar|jogar|fechar))|sem interesse|pode (parar|tirar|remover)|para de (me )?(mandar|chamar)|nao (me )?(mande|mandem|chame|chamem|manda|chama) mais|desisti|deixa pra (la|proxima)|agora nao|fica pra (proxima|outra))\b/
// o cliente disse não (mensagem curta, sem pedir outra coisa: "não quero o de 11, quero o de 12" não é não)
export function disseNao(texto: any) {
  const s = sa(texto).trim()
  if (!s || s.length > 120 || /\?/.test(s)) return false
  if (!RX_NAO.test(s)) return false
  return !/\b(quero|queria|prefiro|me (manda|passa)) (o|a|um|uma|os|as|outro|outra|so)\b/.test(s.replace(RX_NAO, ''))
}

// o texto da retomada não pode dizer que "ainda confirma com a equipe" quando a equipe já respondeu
const RX_AINDA = /\b((ainda|vou|ja) (confirmo|vejo|verifico|confirmar|ver|verificar|consultar)|confirmo|verifico|vejo) (isso )?com (a equipe|o pessoal|o dono|a dona|o responsavel)|\bainda (estou|to|estamos|esta|ta) (confirmando|vendo|verificando)|\b(aguardando|esperando) (a )?(confirmacao|resposta|retorno) (da|do) (equipe|dono|dona|pessoal)/
export function contradizRespondida(texto: any) { return RX_AINDA.test(sa(texto)) }

// a última palavra da equipe (escrita direto na conversa, ou passada pela Maia como resposta à pergunta do cliente)
export function palavraFinalDaEquipe(msgs: any[], evs: any[]) {
  const daConversa = [...msgs].reverse().find(m => m.autor === 'dono' && m.texto && respostaDeVerdade(m))
  const passada = [...evs].reverse().find(e => e.tipo === 'pergunta_respondida' && e.detalhe?.mensagem)
  const a = daConversa ? { t: daConversa.criado_em, texto: daConversa.texto } : null
  const b = passada ? { t: passada.criado_em, texto: passada.detalhe.mensagem } : null
  const x = a && b ? (a.t > b.t ? a : b) : a || b
  return x ? String(x.texto).slice(0, 400) : null
}

// 646: manda ou não a retomada desse contato (msgs da conversa em ordem; evs = lead_eventos em ordem)
export function decideRetomada(d: { msgs: any[]; evs: any[]; lead?: any; conversa?: any; agora?: number }): DecisaoRetomada {
  const agora = d.agora ?? Date.now()
  const ultCliente = [...d.msgs].reverse().find(m => m.autor === 'cliente' && m.texto)
  // 4. disse não (a última mensagem DELE: se depois ele voltou a pedir coisa, vale a mais nova)
  if (ultCliente && disseNao(ultCliente.texto)) return { manda: false, acao: 'cancelar', motivo: 'o cliente disse que não quer' }
  // 2. já pagou
  if (d.evs.some(e => e.tipo === 'ganho' && agora - Date.parse(e.criado_em) < 72 * H)) return { manda: false, acao: 'cancelar', motivo: 'já comprou nos últimos 3 dias' }
  // 1. pendência nossa
  const perg = perguntasAbertas(d.evs).pop()
  if (perg) {
    const comp = !!perg.detalhe?.comprovante
    return { manda: false, acao: 'esperar', chave: 'pergunta:' + perg.id, motivo: comp ? 'comprovante esperando conferência' : 'pergunta do cliente sem resposta',
      aviso: comp ? `mandou comprovante e ninguém conferiu ainda. Não mandei retomada: confere e responde ele.` : `está esperando resposta da pergunta "${String(perg.detalhe?.pergunta || '').slice(0, 120)}". Não mandei retomada: responde ele (ou me responde que eu passo).` }
  }
  const prom = promessasAbertas(d.msgs, d.evs, { lead: d.lead, conversa: d.conversa, agora })[0]
  if (prom) return { manda: false, acao: 'esperar', chave: 'promessa:' + prom.msg_id, motivo: 'promessa nossa sem retorno',
    aviso: `${prom.autor === 'dono' ? 'a equipe' : 'a Maia'} prometeu "${prom.texto.slice(0, 120)}" e ninguém voltou. Não mandei retomada: responde ele.` }
  return { manda: true, palavraFinal: palavraFinalDaEquipe(d.msgs, d.evs) }
}

// ---- 645: a rotina de hora em hora avisa as promessas vencidas ----
const horaTxt = (iso: string) => { const d = new Date(Date.parse(iso) - 3 * H); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` }

export async function cobraPromessas(relogio = new Date()) {
  const agora = Date.now(), feitos: any[] = []
  const desde = new Date(agora - 4 * D).toISOString()
  const negs = (await db.lista('negocios')).filter(n => !['cancelado', 'pausado'].includes(n.status) && !emConfiguracao(n))
  for (const neg of negs) {
    if (!podeFalar(neg, relogio)) continue
    const msgs = await db.lista('msgs', { negocio_id: neg.id }, { desde: ['criado_em', desde], ordem: 'criado_em' })
    if (!msgs.some(m => (m.autor === 'maia' || m.autor === 'dono') && promessaDe(m.texto, m.autor))) continue
    const ja = new Set((await db.lista('eventos', { negocio_id: neg.id, tipo: 'promessa_vencida' }, { desde: ['criado_em', new Date(agora - 8 * D).toISOString()] })).map(e => String(e.detalhe?.msg_id)))
    const porConversa: Record<string, any[]> = {}
    for (const m of msgs) (porConversa[m.conversa_id] ||= []).push(m)
    for (const [cid, ms] of Object.entries(porConversa)) {
      const cv = await db.um('conversas', { id: cid })
      if (!cv || cv.canal !== 'cliente') continue
      if (/^55000/.test(String(cv.telefone || '')) && process.env.MAIA_TESTE_LOCAL !== '1' && process.env.MAIA_LOCAL !== '1') continue   // contato simulado
      const lead = cv.lead_id ? await db.um('leads', { id: cv.lead_id }) : null
      const evs = lead ? await db.lista('lead_eventos', { lead_id: lead.id }, { ordem: 'criado_em' }) : []
      for (const p of promessasAbertas(ms, evs, { lead, conversa: cv, agora })) {
        if (Date.parse(p.prazo) > agora || ja.has(p.msg_id)) continue
        const cliente = lead?.nome || cv.nome || cv.telefone || 'um cliente'
        const quem = p.autor === 'dono' ? 'Vocês prometeram' : 'A Maia prometeu (dependendo de vocês)'
        const nome = String(nomeDaOperacao(neg) || '').trim().split(' ')[0]
        const texto = `${nome ? nome + ', ' : ''}promessa sem retorno: ${quem} pro ${cliente} "${p.texto.slice(0, 140)}", com prazo até ${horaTxt(p.prazo)}, e ninguém voltou. Responde ele por aí, ou me diz aqui a resposta que eu passo.`
        try { await mandaTexto(await conversaDaOperacao(neg), texto) } catch (e: any) { feitos.push({ msg: p.msg_id, erro: String(e?.message || e).slice(0, 120) }) }
        await avisaEquipe('promessa sem retorno', `${neg.nome}: ${cliente} — ${quem.toLowerCase()} "${p.texto.slice(0, 140)}" (prazo ${horaTxt(p.prazo)}). Cobra quem atende.`, neg.id)
        await db.evento('promessa_vencida', neg.id, { msg_id: p.msg_id, conversa_id: cid, lead_id: lead?.id || null, autor: p.autor, tipo: p.tipo, prazo: p.prazo })
        ja.add(p.msg_id)
        feitos.push({ negocio: neg.id, conversa: cid, msg: p.msg_id, autor: p.autor, tipo: p.tipo, prazo: p.prazo })
      }
    }
  }
  return feitos
}
