// Maia: quando a conversa está com gente (07/11, piloto).
//   - conversa de cliente passada pro dono/equipe (modo 'humano') VOLTA pra Maia sozinha depois de 24 h sem o dono ou a equipe
//     falar nela, ou na hora em que o dono pede no WhatsApp ("devolve pra Maia")
//   - pergunta de cliente que a Maia passou pro dono e ele não respondeu: lembra o dono em 1 h e avisa a equipe em 3 h
// A rotina de hora em hora chama devolveSozinha e cobraPerguntas. Mensagem pro dono só de dia (horario.ts).
import { maiaDb as db } from './db'
import { conversaDoDono, conversaDaOperacao, mandaTexto, avisaEquipe } from './canal'
import { emConfiguracao } from './wa-negocio'
import { podeFalar } from './horario'

export const VOLTA_HORAS = 24
const H = 3600e3
const primeiro = (s: any) => String(s || '').trim().split(' ')[0]
const semAcento = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export async function devolve(cv: any, motivo: string, por: string) {
  await db.atualiza('conversas', { id: cv.id }, { modo: 'ia' })
  await db.evento('conversa_devolvida', cv.negocio_id, { conversa_id: cv.id, motivo, por })
}

// quando foi a última vez que alguém (dono ou equipe) mexeu numa conversa que está com gente
async function ultimaVezHumano(cv: any) {
  const msgs = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em', desc: true, limite: 50 })
  const m = msgs.find(x => x.autor === 'dono' || x.autor === 'equipe')
  const ev = (await db.lista('eventos', { negocio_id: cv.negocio_id, tipo: 'modo_humano' }, { ordem: 'criado_em', desc: true, limite: 50 })).find(e => e.detalhe?.conversa_id === cv.id)
  const ts = [m?.criado_em, ev?.criado_em].filter(Boolean).map((x: string) => Date.parse(x))
  return ts.length ? Math.max(...ts) : Date.parse(cv.ultima_msg_em || cv.criado_em)
}

// a rotina: 24 h sem o dono/equipe falar → volta pra Maia (e o dono fica sabendo)
export async function devolveSozinha(relogio = new Date()) {
  const feitos: any[] = []
  for (const cv of await db.lista('conversas', { canal: 'cliente', modo: 'humano' })) {
    const neg = await db.um('negocios', { id: cv.negocio_id })
    if (!neg || neg.status === 'cancelado') continue
    if (emConfiguracao(neg)) continue   // 28/11: configurando: a conversa não volta pra Maia nem avisa o dono
    if (Date.now() - (await ultimaVezHumano(cv)) < VOLTA_HORAS * H) continue
    if (!podeFalar(neg, relogio)) continue
    await devolve(cv, '24h_sem_humano', 'rotina')
    const esperando = (await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]?.autor === 'cliente'
    if (neg.dono_whatsapp) await mandaTexto(await conversaDaOperacao(neg), `A conversa com ${cv.nome || cv.telefone} voltou pra mim: passou 24 h sem ninguém responder por aí. Se quiser seguir tu, é só responder ele pelo celular.`).catch(() => null)
    if (esperando) await avisaEquipe('cliente esperando resposta', `${neg.nome}: ${cv.nome || cv.telefone} ficou 24 h com o dono sem resposta. A conversa voltou pra Maia.`, neg.id)
    feitos.push({ conversa: cv.id })
  }
  return feitos
}

// o dono pediu no WhatsApp pra Maia voltar a atender
export const pedeDevolver = (t: string) => {
  const s = semAcento(t)
  return /\bdevolv\w*\b/.test(s) && /\b(maia|ti|pra voce|conversa|atendimento|atender)\b/.test(s) || /\b(maia|tu)\b[^.?!]*\b(pode|volta|voltar|podes)\b[^.?!]*\batend/.test(s)
}

// devolve as conversas que estão com gente: as do nome citado, ou todas se não citou ninguém
export async function devolvePeloDono(neg: any, texto?: string | null, nome?: string | null) {
  const humanas = await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente', modo: 'humano' })
  if (!humanas.length) return []
  const alvo = semAcento(nome || '') || null
  const t = semAcento(texto || '')
  let escolhidas = humanas.filter(c => { const p = semAcento(primeiro(c.nome)); return p && (alvo ? alvo.includes(p) || p.includes(alvo.split(' ')[0]) : new RegExp('\\b' + p + '\\b').test(t)) })
  if (!escolhidas.length && !alvo) escolhidas = humanas
  for (const c of escolhidas) await devolve(c, 'dono_pediu', 'dono')
  return escolhidas.map(c => c.nome || c.telefone)
}

// 13/11: o dono respondeu o cliente DIRETO, pelo celular, no número do negócio (o eco chega no webhook): a Maia percebe e tira da
// pendência. A pergunta aberta desse cliente vira respondida (como: 'direto'); a conversa passada já sai da lista sozinha (pendencias.ts
// vê a mensagem do dono depois da passagem). Não muda o modo da conversa: quem devolve pra Maia é o dono (WhatsApp ou painel)
export async function donoFalouNaConversa(neg: any, cv: any) {
  const lead = cv.lead_id ? await db.um('leads', { id: cv.lead_id }) : await db.um('leads', { negocio_id: neg.id, telefone: cv.telefone })
  if (!lead) return 0
  const evs = await db.lista('lead_eventos', { lead_id: lead.id }, { ordem: 'criado_em' })
  const abertas = evs.filter(e => e.tipo === 'pergunta_cliente' && !evs.some(x => x.tipo === 'pergunta_respondida' && x.criado_em > e.criado_em))
  if (!abertas.length) return 0
  await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'pergunta_respondida', autor: 'dono', detalhe: { como: 'direto', perguntas: abertas.map(e => e.id) } })
  return abertas.length
}

// o eco de uma mensagem que o dono mandou pelo celular, no número do negócio (webhook; e o teste local simula)
export async function ecoDoDono(neg: any, e: { to: string; id?: string | null; type?: string; texto: string }) {
  // 04/12 (Zart, Amanda: "tá aparecendo como atendimento minha conversa com o Rodrigo"): a equipe falando com o dono ou com
  // alguém da equipe pelo celular da loja não é atendimento. O eco pra esses números não abre conversa de cliente
  const { ehDaEquipe } = await import('./atendente')
  if (ehDaEquipe(neg, e.to)) return null
  const { conversa } = await import('./canal')
  const cv = await conversa(neg.id, 'cliente', e.to)
  if (e.id && (await db.um('msgs', { wamid: e.id }))) return null
  await db.insere('msgs', { conversa_id: cv.id, negocio_id: neg.id, autor: 'dono', tipo: e.type || 'texto', texto: e.texto, wamid: e.id || null, status: 'enviado' }).catch(() => null)
  // 03/12 (Zart, Rodrigo: "chamei esse cliente hoje cedo, mandei os bolões do dia e agora a Maia está respondendo o cliente"):
  // a equipe escreveu pro cliente pelo celular = a conversa é dela. A Maia fica quieta nela (modo humano) e volta sozinha depois de
  // 24 h sem a equipe falar (devolveSozinha), ou quando o dono pede ("devolve pra Maia") ou pelo painel
  const virouHumano = cv.modo !== 'humano'
  await db.atualiza('conversas', { id: cv.id }, { ultima_msg: e.texto.slice(0, 200), ultima_msg_em: new Date().toISOString(), ...(virouHumano ? { modo: 'humano' } : {}) })
  if (virouHumano) await db.evento('modo_humano', neg.id, { conversa_id: cv.id, por: 'equipe', motivo: 'a equipe escreveu pro cliente pelo celular' })
  const venda = await vendaPelaCota(neg, cv, e.type).catch(() => null)
  return { conversa_id: cv.id, perguntas_resolvidas: await donoFalouNaConversa(neg, cv), virou_humano: virouHumano, ...(venda ? { venda } : {}) }
}

// 07/12 (Guto, Zart: "a maia só marca essas 3 vendas"): na lotérica a venda fecha no WhatsApp: o cliente manda o comprovante do
// Pix e a equipe responde com a foto/vídeo da cota impressa. Esse par (comprovante do cliente nas últimas 48 h + foto ou vídeo da
// equipe depois dele) é a venda: marca ganho na hora, sem esperar a pergunta das 18h (que a equipe não respondia)
const ARQUIVO_CLIENTE = /^\(mandou (um arquivo|uma foto|um documento|um pdf)/i
export async function vendaPelaCota(neg: any, cv: any, tipo: string | undefined) {
  if (!/lot[eé]rica/i.test(String(neg?.nicho || ''))) return null
  if (!/^(image|imagem|video|vídeo|document|documento)$/i.test(String(tipo || ''))) return null
  const lead = cv.lead_id ? await db.um('leads', { id: cv.lead_id }) : await db.um('leads', { negocio_id: neg.id, telefone: cv.telefone })
  if (!lead || lead.etapa === 'perdido') return null
  // 08/12: quem já comprou só ganha venda nova pela cota se mandou um comprovante NOVO (que ainda espera o "caiu?")
  if (lead.etapa === 'ganho') {
    const { comprovantesAbertos } = await import('./funil')
    if (!comprovantesAbertos(await db.lista('lead_eventos', { lead_id: lead.id }).catch(() => [] as any[])).length) return null
  }
  const desde = new Date(Date.now() - 48 * 3600e3).toISOString()
  const msgs = (await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em', desc: true, limite: 60 })).filter(m => m.criado_em >= desde)
  const comprovante = msgs.find(m => m.autor === 'cliente' && (/^(image|imagem|document|documento)$/i.test(String(m.tipo)) || ARQUIVO_CLIENTE.test(String(m.texto || '').trim())))
  if (!comprovante) return null
  const { ganhou, comprovantesAbertos } = await import('./funil')
  // 08/12: com o valor lido do comprovante, a venda sai com ele (o lead.valor pode ser o de uma proposta antiga); a pergunta do
  // comprovante fecha junto (ganhou), e o "pode marcar venda" atrasado do dono não duplica
  const ab = comprovantesAbertos(await db.lista('lead_eventos', { lead_id: lead.id }).catch(() => [] as any[]))
  const vComp = ab.length && ab[ab.length - 1].detalhe?.valor_comprovante != null ? Number(ab[ab.length - 1].detalhe.valor_comprovante) : null
  const l = await ganhou(lead, vComp ?? lead.valor, lead.produto, 'equipe')
  await db.evento('venda_pela_cota', neg.id, { lead_id: lead.id, conversa_id: cv.id, valor: vComp ?? lead.valor ?? null, produto: lead.produto || null })
  return { lead_id: lead.id, valor: vComp ?? l?.valor ?? lead.valor ?? null }
}

// pergunta de cliente esperando o dono: lembrete pro dono em 1 h (de dia), aviso pra equipe em 3 h
// 13/11 (cobrança por urgência, pendencias.ts): o lembrete pro dono agora é UMA mensagem por negócio com tudo que espera por ele
// (clientes que querem fechar, perguntas, e junto o simples), em 1 h e de novo no dia seguinte. Aqui fica o aviso pra equipe em 3 h,
// que também vale pro cliente que quer fechar e o dono não respondeu
export async function cobraPerguntas(relogio = new Date()) {
  const agora = Date.now(), feitos: any[] = []
  const { cobraDono, pendenciasDoDono } = await import('./pendencias')
  feitos.push(...await cobraDono(relogio))
  for (const neg of (await db.lista('negocios')).filter(n => !['cancelado', 'pausado'].includes(n.status))) {
    for (const p of (await pendenciasDoDono(neg)).filter(p => p.tipo === 'fechar' && agora - Date.parse(p.desde) >= 3 * H)) {
      if ((await db.lista('eventos', { negocio_id: neg.id, tipo: 'fechar_sem_dono' })).some(e => e.detalhe?.chave === p.chave)) continue
      await avisaEquipe('cliente quer fechar e o dono não respondeu', `${neg.nome}: ${p.texto} há ${Math.floor((agora - Date.parse(p.desde)) / H)} h. Cobra o dono.`, neg.id, true)
      await db.evento('fechar_sem_dono', neg.id, { chave: p.chave })
      feitos.push({ chave: p.chave, lembrou: 'equipe' })
    }
  }
  const perguntas = (await db.lista('lead_eventos', { tipo: 'pergunta_cliente' })).filter(e => agora - Date.parse(e.criado_em) < 3 * 86400e3)
  for (const e of perguntas) {
    const evs = await db.lista('lead_eventos', { lead_id: e.lead_id })
    if (evs.some(x => x.tipo === 'pergunta_respondida' && x.criado_em > e.criado_em)) continue
    const lead = await db.um('leads', { id: e.lead_id })
    if (!lead || lead.etapa === 'ganho' || lead.etapa === 'perdido') continue
    const neg = await db.um('negocios', { id: e.negocio_id })
    if (!neg || neg.status === 'cancelado') continue
    const idade = agora - Date.parse(e.criado_em)
    const ja = (nivel: string) => evs.some(x => x.tipo === 'pergunta_lembrete' && x.detalhe?.pergunta_id === e.id && x.detalhe?.nivel === nivel)
    // 23/12 (Deck 645): a equipe é avisada quando vence o PRAZO prometido ao cliente (prazoResposta); sem prazo, em 2 h (antes: 3 h fixas)
    const vence = Date.parse(e.detalhe?.prazo || '') || (Date.parse(e.criado_em) + 2 * H)
    if (agora >= vence && !ja('equipe')) {
      await avisaEquipe('pergunta sem resposta do dono', `${neg.nome}: ${lead.nome || 'um cliente'} perguntou "${String(e.detalhe?.pergunta || '').slice(0, 120)}" há ${Math.floor(idade / H)} h, a resposta foi prometida e o dono não respondeu. Cobra ele ou responde pelo painel.`, neg.id)
      await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'pergunta_lembrete', autor: 'maia', detalhe: { pergunta_id: e.id, nivel: 'equipe' } })
      feitos.push({ pergunta: e.id, lembrou: 'equipe' })
    }
  }
  return feitos
}
