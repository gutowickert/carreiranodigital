// Maia: o AVISO DAS 9H DO RICK (06/12, pedido do Guto: "cria um aviso no celular do Rick todo dia às 9h de quem ele deve chamar
// e a explicação"). Todo dia (sábado e domingo também), pelo número da Maia, com o mesmo envio dos outros avisos (avisaRick).
//   1) "Hoje:" as ligações que a Maia marcou na agenda do Rick pra hoje (hora, nome, negócio, cidade, nota, o que a pessoa quer,
//      objeção; lotérica com as 5 respostas resumidas).
//   2) "Chamar hoje:" os leads da Maia que precisam de gente (no máximo 8, mais quente primeiro):
//      - quer assinar (etapa proposta) ou passou pro time, e ninguém do time respondeu depois disso;
//      - faltou à ligação de ontem (ligação de ontem não concluída e sem ligação registrada no lead depois);
//      - combinou de voltar hoje (tarefa/compromisso do Rick ligado ao lead hoje, ou prazo prometido no lead pra hoje);
//      - quente ou morno, sem ligação marcada, e a Maia falou por último há mais de 1 dia (ele não respondeu).
//      Pra cada um: por que chamar e o que falar (1 linha cada; a IA lê o fim da conversa; se a IA falhar, vai a regra fixa).
//   3) Nada: "Hoje não tem ninguém pra chamar. A Maia segue atendendo."
// Só nome, negócio, cidade, telefone e o link do lead no CRM (é pro vendedor interno). Nunca CPF.
// Um envio por dia: a marca fica em oito estado 'rick_dia_AAAA-MM-DD'. Prévia (previa=true) monta o texto e não envia nem marca.
import { RICK, avisaRick, diaBR } from './ligacao-rick'

const H = 3600e3, DIA = 24 * H, BR = -3 * H
const SITE = 'www.carreiranodigital.com'
const MAX_CHAMAR = 8
const MODELO = () => process.env.MAIA_MODELO || 'claude-sonnet-5-5'

const fim8 = (x: any) => String(x || '').replace(/\D/g, '').slice(-8)
const so = (x: any) => String(x || '').replace(/\s+/g, ' ').trim()
const corta = (x: any, n: number) => { const s = so(x); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s }
const horaDe = (iso: string) => { const [h, m] = new Date(Date.parse(iso) + BR).toISOString().slice(11, 16).split(':'); return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}` }
export function foneBonito(w: any) {
  let d = String(w || '').replace(/\D/g, '')
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2)
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2)   // celular gravado sem o 9 (formato antigo do WhatsApp)
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return d ? '+' + String(w).replace(/\D/g, '') : ''
}
const nomeCurto = (n: any) => so(n).split(' ').slice(0, 2).map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ') || 'Sem nome'
const negocioDe = (l: any) => {
  const q = l?.qualificacao || {}
  const n = so(q.maia_qualif?.negocio || q.negocio || String(l?.negocio || '').replace(/^Maia · /, ''))
  return /chamou direto/i.test(n) ? '' : corta(n.replace(/\s*[;(].*$/, ''), 50)
}
const cidadeDe = (l: any) => { const q = l?.qualificacao || {}; const c = so(q.maia_qualif?.cidade || q.cidade); const uf = so(q.maia_qualif?.uf || q.uf).toUpperCase(); return c ? c + (uf && uf !== 'RS' ? '/' + uf : '') : '' }
const notaDe = (l: any) => so(l?.qualificacao?.maia_nota).toLowerCase()
const ehLot = (l: any, descricao?: string | null) => l?.qualificacao?.maia_funil === 'loterica' || /#LOTERICA/.test(String(descricao || ''))
const linkLead = (id: string) => `${SITE}/dashboard/crm?lead=${id}`

// as 5 respostas da lotérica, curtinhas
function loteria5(q: any) {
  const f = q?.maia_qualif || {}
  return [
    f.cidade ? `cidade ${f.cidade}${f.uf ? '/' + f.uf : ''}` : '',
    f.vende_whats ? `bolão no WhatsApp: ${corta(f.vende_whats, 40)}` : '',
    f.msgs_dia ? `mensagens/dia: ${corta(f.msgs_dia, 30)}` : '',
    f.posta_insta ? `Instagram: ${corta(f.posta_insta, 40)}` : '',
    f.anuncia ? `anúncio: ${corta(f.anuncia, 40)}` : '',
  ].filter(Boolean).join('; ')
}

type Motivo = 'assinar' | 'time' | 'faltou' | 'combinado' | 'sem_resposta'
type Chamar = { lead: any; motivo: Motivo; detalhe: string; conversa: string; porque?: string; falar?: string }
type Ligacao = { inicio: string; lead: any | null; titulo: string; descricao: string; fone: string; quer?: string }

// ---------- os dados (banco da escola; as conversas do número da Maia moram nas tabelas oito_*) ----------
async function coleta(agora: Date) {
  const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
  const { ORG_CND } = await import('@/lib/org')
  const hoje = diaBR(agora.getTime()), ontem = diaBR(agora.getTime() - DIA)
  const iniHoje = new Date(`${hoje}T00:00:00-03:00`).toISOString(), fimHoje = new Date(`${hoje}T23:59:59-03:00`).toISOString()
  const iniOntem = new Date(`${ontem}T00:00:00-03:00`).toISOString()
  const desde = new Date(agora.getTime() - 45 * DIA).toISOString()

  const [leadsR, ligR, compR] = await Promise.all([
    sb.from('leads').select('id, nome, whatsapp, etapa, negocio, prazo_prometido, qualificacao, criado_em').eq('org_id', ORG_CND)
      .or('qualificacao->>origem.eq.whatsapp_maia,qualificacao->>produto.eq.Maia,codigo_turma.eq.maiaquiz')
      .gte('atualizado_em', desde).order('atualizado_em', { ascending: false }).limit(400),
    // as ligações que a Maia marcou (criado_por vazio), de ontem e de hoje
    sb.from('agenda_eventos').select('id, inicio, titulo, descricao, lead_id, concluido').eq('org_id', ORG_CND).eq('usuario_id', RICK.id)
      .eq('tipo', 'ligacao').is('criado_por', null).gte('inicio', iniOntem).lte('inicio', fimHoje).order('inicio', { ascending: true }).limit(100),
    // o que o Rick combinou pra hoje com um lead (tarefa ou compromisso ligado ao lead, que não seja a ligação da Maia)
    sb.from('agenda_eventos').select('id, inicio, titulo, lead_id, tipo, criado_por, concluido, dia_todo').eq('org_id', ORG_CND)
      .or(`usuario_id.eq.${RICK.id},participantes.cs.{${RICK.id}}`).not('lead_id', 'is', null).eq('concluido', false)
      .gte('inicio', iniHoje).lte('inicio', fimHoje).limit(100),
  ])
  if (leadsR.error) throw new Error('leads da Maia: ' + leadsR.error.message)
  if (ligR.error) throw new Error('ligações do Rick: ' + ligR.error.message)
  const todos = leadsR.data || []
  const porId = new Map<string, any>(todos.map((l: any) => [l.id, l]))
  // lead de ligação que não veio na lista (atualizado há muito tempo): busca direto
  const faltam = [...new Set([...(ligR.data || []), ...(compR.data || [])].map((e: any) => e.lead_id).filter((id: any) => id && !porId.has(id)))]
  if (faltam.length) {
    const { data } = await sb.from('leads').select('id, nome, whatsapp, etapa, negocio, prazo_prometido, qualificacao, criado_em').in('id', faltam)
    for (const l of data || []) porId.set(l.id, l)
  }
  const ativos = [...porId.values()].filter((l: any) => !['ganho', 'perda'].includes(l.etapa) && !['ganho', 'perdido'].includes(l.qualificacao?.maia_etapa))
  const ids = ativos.map((l: any) => l.id)

  // andamentos (pra achar "passou pro time" e se alguém do time já agiu depois) e as conversas do número da Maia
  const andR = ids.length ? await sb.from('lead_andamentos').select('lead_id, vendedor_id, tipo, observacao, criado_em').in('lead_id', ids).order('criado_em', { ascending: false }).limit(3000) : { data: [] as any[] }
  const andamentos = new Map<string, any[]>()
  for (const a of andR.data || []) { const v = andamentos.get(a.lead_id) || []; v.push(a); andamentos.set(a.lead_id, v) }

  const cvR = await sb.from('oito_wa_conversas').select('id, telefone, nome, modo, fase, ultima_msg_em').is('marca', null).gte('atualizado_em', desde).limit(1000)
  const conversas = new Map<string, any>()
  for (const c of cvR.data || []) { const k = fim8(c.telefone); const ja = conversas.get(k); if (!ja || String(c.ultima_msg_em || '') > String(ja.ultima_msg_em || '')) conversas.set(k, c) }

  return { hoje, ontem, todos: porId, ativos, ligacoes: ligR.data || [], compromissos: compR.data || [], andamentos, conversas, sb }
}

async function ultimasMsgs(sb: any, conversa_id: string, n = 12): Promise<any[]> {
  const { data } = await sb.from('oito_wa_msgs').select('autor, texto, criado_em').eq('conversa_id', conversa_id).order('criado_em', { ascending: false }).limit(n)
  return (data || []).reverse()
}
const trecho = (msgs: any[]) => msgs.filter(m => m.texto).map(m => `${m.autor === 'cliente' ? 'Cliente' : m.autor === 'dono' ? 'Time' : 'Maia'}: ${corta(m.texto, 220)}`).join('\n')

// ---------- quem chamar ----------
async function quemChamar(d: Awaited<ReturnType<typeof coleta>>, agora: Date) {
  const time = new Set([RICK.whatsapp, ...String(process.env.MAIA_AVISO_EQUIPE_WHATS || '').split(','), ...String(process.env.MAIA_FONES_EQUIPE || '').split(',')].map(fim8).filter(x => x.length === 8))
  const ligHojeOuFutura = new Set<string>()
  for (const l of d.ativos) { const ini = l.qualificacao?.maia_ligacao?.inicio; if (ini && diaBR(Date.parse(ini)) >= d.hoje) ligHojeOuFutura.add(l.id) }
  for (const e of d.ligacoes) if (e.lead_id && diaBR(Date.parse(e.inicio)) === d.hoje) ligHojeOuFutura.add(e.lead_id)

  const lista = new Map<string, Chamar>()
  const poe = (c: Chamar) => { const ja = lista.get(c.lead.id); if (!ja || ORDEM_MOTIVO[c.motivo] < ORDEM_MOTIVO[ja.motivo]) lista.set(c.lead.id, c) }

  // (c) faltou à ligação de ontem: não concluída e sem ligação registrada no lead depois do horário
  for (const e of d.ligacoes) {
    if (diaBR(Date.parse(e.inicio)) !== d.ontem || e.concluido || !e.lead_id) continue
    const lead = d.todos.get(e.lead_id)
    if (!lead || !d.ativos.includes(lead) || ligHojeOuFutura.has(lead.id)) continue
    const depois = (d.andamentos.get(lead.id) || []).some(a => a.criado_em > e.inicio && (a.tipo === 'ligacao' || a.vendedor_id))
    if (depois) continue
    poe({ lead, motivo: 'faltou', detalhe: `ligação de ontem às ${horaDe(e.inicio)} não ficou como feita`, conversa: '' })
  }
  // (d) combinou de voltar hoje
  for (const e of d.compromissos) {
    if (e.tipo === 'ligacao' && !e.criado_por) continue
    const lead = d.todos.get(e.lead_id)
    if (lead && d.ativos.includes(lead)) poe({ lead, motivo: 'combinado', detalhe: `combinado pra hoje${e.dia_todo ? '' : ' às ' + horaDe(e.inicio)}: ${corta(e.titulo, 80)}`, conversa: '' })
  }
  for (const lead of d.ativos) {
    if (lead.prazo_prometido && diaBR(Date.parse(lead.prazo_prometido)) === d.hoje) poe({ lead, motivo: 'combinado', detalhe: `combinou de voltar hoje (${horaDe(lead.prazo_prometido)})`, conversa: '' })
  }

  for (const lead of d.ativos) {
    const cv = d.conversas.get(fim8(lead.whatsapp))
    if (time.has(fim8(lead.whatsapp))) continue
    const q = lead.qualificacao || {}
    const ands = d.andamentos.get(lead.id) || []
    // (a) quer assinar / passou pro time, sem ninguém do time agir depois
    const passou = ands.find(a => /passou pro time|passa pro time|quer assinar|quer começar|quer a conversa de 20 min/i.test(String(a.observacao || '')))
    const ehProposta = q.maia_etapa === 'proposta'
    if (passou || ehProposta) {
      const desde = passou?.criado_em || lead.criado_em
      const agiu = ands.some(a => a.criado_em > desde && a.vendedor_id)
      let respondeu = false
      if (cv && !agiu) {
        const ms = await ultimasMsgs(d.sb, cv.id, 30)
        respondeu = ms.some(m => m.autor === 'dono' && m.criado_em > desde)
      }
      if (!agiu && !respondeu && Date.parse(desde) > agora.getTime() - 30 * DIA) {
        const motivoTime = (String(passou?.observacao || '').match(/passou pro time \(([^)]*)\)/i) || [])[1]
        poe({ lead, motivo: ehProposta ? 'assinar' : 'time', detalhe: ehProposta ? 'disse que quer começar/assinar' : `passou pro time${motivoTime ? ': ' + corta(motivoTime, 120) : ''}`, conversa: '' })
        continue
      }
    }
    // (b) quente ou morno, sem ligação marcada, a Maia falou por último há mais de 1 dia
    const nota = notaDe(lead)
    if (!['quente', 'morno'].includes(nota) || ligHojeOuFutura.has(lead.id) || !cv) continue
    if (q.maia_nutrir && nota !== 'quente') continue   // nutrir = a própria pessoa disse que não é agora
    const ultima = String(cv.ultima_msg_em || '')
    if (!ultima || Date.parse(ultima) > agora.getTime() - DIA || Date.parse(ultima) < agora.getTime() - 14 * DIA) continue
    const ms = await ultimasMsgs(d.sb, cv.id, 1)
    if (!ms.length || ms[ms.length - 1].autor === 'cliente') continue
    const dias = Math.floor((agora.getTime() - Date.parse(ultima)) / DIA)
    poe({ lead, motivo: 'sem_resposta', detalhe: `${nota}, não responde há ${dias} ${dias === 1 ? 'dia' : 'dias'}`, conversa: '' })
  }

  const peso = (c: Chamar) => ({ quente: 0, morno: 1 } as any)[notaDe(c.lead)] ?? 2
  const ordenados = [...lista.values()].sort((a, b) => peso(a) - peso(b) || ORDEM_MOTIVO[a.motivo] - ORDEM_MOTIVO[b.motivo])
  const escolhidos = ordenados.slice(0, MAX_CHAMAR)
  for (const c of escolhidos) {
    const cv = d.conversas.get(fim8(c.lead.whatsapp))
    if (cv) c.conversa = trecho(await ultimasMsgs(d.sb, cv.id, 12))
  }
  return { escolhidos, sobra: ordenados.length - escolhidos.length }
}
const ORDEM_MOTIVO: Record<Motivo, number> = { assinar: 0, time: 1, faltou: 2, combinado: 3, sem_resposta: 4 }

// ---------- as linhas de "por que" e "o que falar" (a IA lê a conversa; sem IA, a regra fixa) ----------
function regraFixa(c: Chamar) {
  const q = c.lead.qualificacao || {}
  const obj = so(q.maia_qualif?.objecoes)
  const regional = q.maia_oferta !== 'online'
  const porque = c.motivo === 'assinar' ? 'Disse que quer começar e ainda não recebeu a assinatura.'
    : c.motivo === 'time' ? `A Maia passou pra ti: ${c.detalhe.replace(/^passou pro time:?\s*/, '') || 'pediu uma pessoa'}.`
    : c.motivo === 'faltou' ? `Faltou à ligação de ontem (${c.detalhe.replace(/^ligação de ontem /, '')}).`
    : c.motivo === 'combinado' ? `Ficou ${c.detalhe}.`
    : `Lead ${c.detalhe}.`
  const falar = c.motivo === 'assinar' ? (regional ? 'Confirma o interesse e manda a assinatura (R$ 997/mês, no ar em 3 dias úteis).' : 'Confirma o interesse e manda o link do 1º mês.')
    : c.motivo === 'faltou' ? 'Pergunta se foi correria e oferece outro horário de 15 min ainda hoje ou amanhã.'
    : c.motivo === 'time' ? 'Responde primeiro o que ele pediu, depois oferece a conversa de 15 min.'
    : obj ? `Retoma pela objeção dele (${corta(obj, 70)}) e mostra o que ele ganha antes do preço.`
    : 'Retoma pelo negócio dele e oferece a conversa de 15 min.'
  return { porque, falar }
}

async function escreveComIA(chamar: Chamar[], ligacoes: Ligacao[]) {
  if (!process.env.ANTHROPIC_API_KEY || (!chamar.length && !ligacoes.length)) return
  const blocos = [
    ...ligacoes.map((l, i) => `### L${i + 1} (ligação marcada hoje)\nNegócio: ${negocioDe(l.lead) || '?'}\nO que a Maia anotou: ${corta(l.descricao.replace(/^Ligar para[^\n]*\n?/, ''), 900)}`),
    ...chamar.map((c, i) => `### C${i + 1} (motivo: ${c.detalhe})\nNegócio: ${negocioDe(c.lead) || '?'}; cidade: ${cidadeDe(c.lead) || '?'}; nota: ${notaDe(c.lead) || '?'}; oferta: ${c.lead.qualificacao?.maia_funil === 'loterica' ? 'lotérica' : c.lead.qualificacao?.maia_oferta || '?'}\nO que se sabe: ${corta(JSON.stringify(c.lead.qualificacao?.maia_qualif || {}), 500)}\nFim da conversa no WhatsApp:\n${c.conversa || '(sem conversa)'}`),
  ].join('\n\n')
  const pedido = `Tu ajuda o Rick, vendedor da escola Carreira no Digital, a saber quem chamar hoje. Ele vende a Maia (a IA de marketing da escola: anúncios, atendimento 24 h no WhatsApp, retomada, Instagram e relatório). Regional (RS): R$ 997/mês sem fidelidade, no ar em 3 dias úteis. Regra da escola: mostrar o que a pessoa ganha antes do preço.

Pra cada item abaixo, escreve em português do Brasil simples, sem emoji, frases curtas de celular:
- L: "quer" = em 1 linha (até 110 caracteres), o que a pessoa disse ou quer, e a objeção se houver.
- C: "porque" = 1 linha (até 100 caracteres) com o motivo concreto de chamar hoje, tirado da conversa; "falar" = 1 linha (até 120 caracteres) com o que o Rick deve falar, específico pro caso (ex.: "ela parou quando perguntou o preço: passa o valor depois do que ela ganha").
Não invente o que não está escrito. Não cite CPF, e-mail nem dado pessoal além do negócio.

Responde só um JSON: {"L1":{"quer":"..."},"C1":{"porque":"...","falar":"..."}}

${blocos}`
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY as string, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELO(), max_tokens: 2000, messages: [{ role: 'user', content: pedido }] }),
      signal: AbortSignal.timeout(60000),
    })
    const j: any = await r.json()
    if (!r.ok) throw new Error('IA ' + r.status)
    const txt = (j.content || []).map((x: any) => x.text || '').join('')
    const o = JSON.parse((txt.match(/\{[\s\S]*\}/) || ['{}'])[0])
    ligacoes.forEach((l, i) => { const v = o['L' + (i + 1)]; if (v?.quer) l.quer = corta(v.quer, 140) })
    chamar.forEach((c, i) => { const v = o['C' + (i + 1)]; if (v?.porque) c.porque = corta(v.porque, 130); if (v?.falar) c.falar = corta(v.falar, 150) })
  } catch (e: any) { console.log('[rick-dia] IA falhou, vai a regra fixa:', String(e?.message || e).slice(0, 120)) }
}

// ---------- o texto ----------
export async function montaAvisoRick(agora = new Date()) {
  const d = await coleta(agora)
  const ligacoes: Ligacao[] = d.ligacoes.filter((e: any) => diaBR(Date.parse(e.inicio)) === d.hoje).map((e: any) => ({
    inicio: e.inicio, lead: e.lead_id ? d.todos.get(e.lead_id) || null : null, titulo: e.titulo, descricao: String(e.descricao || ''),
    fone: (String(e.descricao || '').match(/Ligar para (\d{10,16})/) || [])[1] || '',
  }))
  const { escolhidos, sobra } = await quemChamar(d, agora)
  await escreveComIA(escolhidos, ligacoes)

  if (!ligacoes.length && !escolhidos.length) return { texto: 'Bom dia, Rick. Hoje não tem ninguém pra chamar. A Maia segue atendendo.', ligacoes: 0, chamar: 0 }

  const partes: string[] = ['Bom dia, Rick. Hoje:']
  if (ligacoes.length) {
    for (const l of ligacoes) {
      const lead = l.lead
      const nome = lead ? nomeCurto(lead.nome) : corta(l.titulo.replace(/^Ligação Maia · /, '').split(' · ')[0], 40)
      const neg = lead ? negocioDe(lead) : so(l.titulo.split(' · ')[2] || '')
      const cid = lead ? cidadeDe(lead) : ''
      const nota = lead ? notaDe(lead) : ''
      const resumo = (l.descricao.match(/Resumo: ([\s\S]*)$/) || [])[1]
      const obj = so(lead?.qualificacao?.maia_qualif?.objecoes)
      const linhas = [`- ${horaDe(l.inicio)} · ${[nome, neg, cid].filter(Boolean).join(' · ')}${nota ? ' (' + nota + ')' : ''}`]
      linhas.push(`  Quer: ${l.quer || corta(resumo || l.descricao.replace(/^Ligar para[^\n]*\n?/, ''), 140)}`)
      if (obj && !l.quer) linhas.push(`  Objeção: ${corta(obj, 100)}`)
      if (ehLot(lead, l.descricao)) { const r5 = loteria5(lead?.qualificacao); if (r5) linhas.push(`  Lotérica: ${r5}`) }
      const fone = foneBonito(l.fone || lead?.whatsapp)
      linhas.push(`  ${[fone, lead ? linkLead(lead.id) : ''].filter(Boolean).join(' · ')}`)
      partes.push(linhas.join('\n'))
    }
  } else partes.push('Nenhuma ligação marcada pela Maia.')

  if (escolhidos.length) {
    partes.push('', 'Chamar hoje:')
    escolhidos.forEach((c, i) => {
      const rf = regraFixa(c)
      const nota = notaDe(c.lead)
      partes.push([
        `${i + 1}. ${[nomeCurto(c.lead.nome), negocioDe(c.lead), cidadeDe(c.lead)].filter(Boolean).join(' · ')}${nota ? ' (' + nota + ')' : ''}`,
        `Por quê: ${c.porque || rf.porque}`,
        `Falar: ${c.falar || rf.falar}`,
        [foneBonito(c.lead.whatsapp), linkLead(c.lead.id)].filter(Boolean).join(' · '),
      ].join('\n'))
    })
    if (sobra > 0) partes.push(`E mais ${sobra} no CRM (${SITE}/dashboard/crm).`)
  } else partes.push('', 'Fora as ligações, hoje não tem ninguém pra chamar. A Maia segue atendendo.')

  return { texto: partes.join('\n'), ligacoes: ligacoes.length, chamar: escolhidos.length }
}

// a rotina das 9h: monta, marca o dia (antes de mandar, pra o cron repetido não duplicar) e manda pelo número da Maia
export async function avisoDiaRick(agora = new Date(), previa = false) {
  const dia = diaBR(agora.getTime())
  const chave = 'rick_dia_' + dia
  const { oitoDb: db } = await import('@/lib/oito/db')
  if (!previa) {
    const ja: any = await db.um('estado', { chave }).catch(() => null)
    if (ja) return { pulou: 'já mandou hoje', dia }
  }
  const m = await montaAvisoRick(agora)
  if (previa) return { previa: true, dia, ...m }
  await db.insere('estado', { chave, valor: { em: agora.toISOString(), ligacoes: m.ligacoes, chamar: m.chamar } })
  const r = await avisaRick('quem chamar hoje', m.texto)
  return { dia, enviado: r.ok, ligacoes: m.ligacoes, chamar: m.chamar }
}
