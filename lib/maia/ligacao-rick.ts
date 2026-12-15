// Maia: a LIGAÇÃO DE 15 MIN COM O RICK no funil regional (30/11, página "Atendimento da Maia" + decisões do Guto e do Nando).
// A vendedora oferece horários REAIS da agenda do Rick e marca direto na agenda dele (agenda_eventos da escola).
//   - Horários: grade fixa (HORARIOS abaixo, ou configuracoes 'maia.ligacao' {horarios, duracao_min, dias_uteis, folgas}),
//     nos próximos 2 dias úteis, pelo menos 2 h à frente, sem bater em nada da agenda dele (compromisso dele ou em que ele
//     participa, e encontro de entrega combinado com ele). Dia inteiro (que não seja tarefa) bloqueia o dia.
//   - A ligação marcada é um compromisso tipo 'ligacao', dono = Rick, criado_por VAZIO (quem criou foi a Maia, não uma pessoa).
//     É assim que a agenda do Rick (que só mostra o que ele cria, app/api/agenda) reconhece e mostra a ligação.
//   - Aviso pro Rick no WhatsApp dele (51 98126-0498), pelo número da Maia: com a janela de 24 h aberta vai o texto inteiro;
//     fechada, vai o modelo aprovado maia_novidades com o resumo. E de novo antes da ligação (rotina de hora em hora).
// Em teste: globalThis.__maiaAgendaFake { ocupado(de, ate), cria(ev), ligacoes(de, ate) } substitui o banco da escola.

export const RICK = {
  id: '73c588d5-da34-45f3-921c-e65ff7000684',   // Ricardo Vognach (usuarios_perfil = auth.users)
  nome: 'Rick',
  whatsapp: '5551981260498',
}
const HORARIOS = ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00']
const DURACAO = 15
const DIAS_UTEIS = 2
const FOLGAS = ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01']
const ANTECEDENCIA_MIN = 120
const H = 3600e3, MIN = 60e3

type Conf = { horarios: string[]; duracao_min: number; dias_uteis: number; folgas: string[] }
type Intervalo = { ini: number; fim: number; diaTodo?: string | null }
type Agenda = {
  ocupado(de: string, ate: string): Promise<Intervalo[]>
  cria(ev: { inicio: string; fim: string; titulo: string; descricao: string; lead_id: string | null }): Promise<{ id: string }>
  ligacoes(de: string, ate: string): Promise<{ id: string; inicio: string; titulo: string; descricao: string | null; lead_id: string | null }[]>
  conf(): Promise<Partial<Conf>>
}

async function agenda(): Promise<Agenda> {
  const fake = (globalThis as any).__maiaAgendaFake
  if (fake) return { conf: async () => ({}), ...fake }
  const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
  const { ORG_CND } = await import('@/lib/org')
  return {
    async conf() {
      const { data } = await sb.from('configuracoes').select('valor').eq('org_id', ORG_CND).eq('chave', 'maia.ligacao').maybeSingle()
      try { return JSON.parse(data?.valor || '{}') || {} } catch { return {} }
    },
    async ocupado(de, ate) {
      const [evs, marcos] = await Promise.all([
        sb.from('agenda_eventos').select('inicio,fim,dia_todo,tipo').eq('org_id', ORG_CND)
          .or(`usuario_id.eq.${RICK.id},participantes.cs.{${RICK.id}}`).gte('inicio', new Date(Date.parse(de) - 24 * H).toISOString()).lte('inicio', ate).limit(500),
        sb.from('projeto_marcos').select('data_combinada,duracao_min,estado').eq('org_id', ORG_CND).eq('responsavel_id', RICK.id)
          .not('data_combinada', 'is', null).gte('data_combinada', de).lte('data_combinada', ate).limit(200),
      ])
      if (evs.error) throw new Error('agenda do Rick: ' + evs.error.message)
      const out: Intervalo[] = []
      for (const e of evs.data || []) {
        const ini = Date.parse(e.inicio)
        if (e.dia_todo) { if (e.tipo !== 'tarefa') out.push({ ini, fim: ini, diaTodo: diaBR(ini) }); continue }
        out.push({ ini, fim: e.fim ? Date.parse(e.fim) : ini + H })
      }
      for (const m of marcos.data || []) {
        if (['concluido', 'cancelado'].includes(m.estado)) continue
        const ini = Date.parse(m.data_combinada)
        out.push({ ini, fim: ini + (m.duracao_min || 60) * MIN })
      }
      return out
    },
    async cria(ev) {
      const { data, error } = await sb.from('agenda_eventos').insert({
        org_id: ORG_CND, usuario_id: RICK.id, criado_por: null, tipo: 'ligacao', publico: false,
        titulo: ev.titulo.slice(0, 200), descricao: ev.descricao.slice(0, 2000), inicio: ev.inicio, fim: ev.fim, dia_todo: false, lead_id: ev.lead_id,
      }).select('id').single()
      if (error || !data) throw new Error('marcar na agenda do Rick: ' + (error?.message || 'sem resposta'))
      return data
    },
    async ligacoes(de, ate) {
      const { data } = await sb.from('agenda_eventos').select('id,inicio,titulo,descricao,lead_id').eq('org_id', ORG_CND)
        .eq('usuario_id', RICK.id).eq('tipo', 'ligacao').is('criado_por', null).eq('concluido', false).gte('inicio', de).lte('inicio', ate).limit(50)
      return data || []
    },
  }
}

// ---------- datas no horário de Brasília (sem horário de verão) ----------
const BR = -3 * H
export const diaBR = (t: number) => new Date(t + BR).toISOString().slice(0, 10)
const semanaBR = (dia: string) => new Date(dia + 'T12:00:00Z').getUTCDay()
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const hora = (hhmm: string) => { const [h, m] = hhmm.split(':'); return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}` }
export function rotulo(iso: string, agora = new Date()): string {
  const t = Date.parse(iso)
  const dia = diaBR(t), hoje = diaBR(agora.getTime()), amanha = diaBR(agora.getTime() + 24 * H)
  const hhmm = new Date(t + BR).toISOString().slice(11, 16)
  const ddmm = `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
  const qual = dia === hoje ? `hoje (${ddmm})` : dia === amanha ? `amanhã, ${SEMANA[semanaBR(dia)]} (${ddmm})` : `${SEMANA[semanaBR(dia)]}, ${ddmm}`
  return `${qual}, às ${hora(hhmm)}`
}
const periodo = (iso: string) => Number(new Date(Date.parse(iso) + BR).toISOString().slice(11, 13)) < 12 ? 'manha' : 'tarde'

async function configuracao(A: Agenda): Promise<Conf> {
  const c = await A.conf().catch(() => ({} as Partial<Conf>))
  const horarios = Array.isArray(c.horarios) && c.horarios.every(h => /^\d{2}:\d{2}$/.test(h)) && c.horarios.length ? c.horarios : HORARIOS
  return {
    horarios, duracao_min: Number(c.duracao_min) > 0 ? Number(c.duracao_min) : DURACAO,
    dias_uteis: Number(c.dias_uteis) > 0 ? Math.min(5, Number(c.dias_uteis)) : DIAS_UTEIS,
    folgas: Array.isArray(c.folgas) ? c.folgas : FOLGAS,
  }
}

// os dias úteis que valem: hoje (se ainda sobra horário) + os próximos N dias úteis
function diasDaGrade(agora: Date, conf: Conf): string[] {
  const dias: string[] = []
  let t = agora.getTime(), uteisDepois = 0
  for (let i = 0; i < 14 && uteisDepois < conf.dias_uteis; i++, t += 24 * H) {
    const d = diaBR(t), s = semanaBR(d)
    if (s === 0 || s === 6 || conf.folgas.includes(d)) continue
    dias.push(d)
    if (i > 0) uteisDepois++
  }
  return dias
}

export type Horario = { inicio: string; rotulo: string; periodo: 'manha' | 'tarde' }

// os horários livres do Rick (todos, em ordem), pra vendedora escolher 2 ou 3
export async function horariosLivres(agora = new Date()): Promise<Horario[]> {
  const A = await agenda()
  const conf = await configuracao(A)
  const dias = diasDaGrade(agora, conf)
  if (!dias.length) return []
  const de = `${dias[0]}T00:00:00-03:00`, ate = `${dias[dias.length - 1]}T23:59:59-03:00`
  const ocup = await A.ocupado(new Date(de).toISOString(), new Date(ate).toISOString())
  const diasCheios = new Set(ocup.filter(o => o.diaTodo).map(o => o.diaTodo))
  const folga = 15 * MIN   // respiro antes e depois de cada compromisso
  const livres: Horario[] = []
  for (const d of dias) {
    if (diasCheios.has(d)) continue
    for (const h of conf.horarios) {
      const iso = new Date(`${d}T${h}:00-03:00`).toISOString()
      const ini = Date.parse(iso), fim = ini + conf.duracao_min * MIN
      if (ini - agora.getTime() < ANTECEDENCIA_MIN * MIN) continue
      if (ocup.some(o => !o.diaTodo && o.ini < fim + folga && o.fim > ini - folga)) continue
      livres.push({ inicio: iso, rotulo: rotulo(iso, agora), periodo: periodo(iso) as Horario['periodo'] })
    }
  }
  return livres
}

// o texto que vai no pedido da vendedora (o código confere depois que o horário escolhido está nesta lista)
export function horariosNoPedido(lista: Horario[]) {
  if (!lista.length) return 'HORÁRIOS LIVRES DO RICK: nenhum nos próximos 2 dias úteis. Não ofereça horário: pergunte o melhor dia e período e use a ação equipe (motivo: sem horário do Rick).'
  return 'HORÁRIOS LIVRES DO RICK (ligação de 15 min; ofereça 2 ou 3 destes, nunca outro; na tag <horario> devolva o código entre colchetes):\n'
    + lista.slice(0, 12).map(h => `- ${h.rotulo} [${h.inicio}]`).join('\n')
}

// marca a ligação: confere de novo que o horário ainda está livre (outra conversa pode ter pego) e grava na agenda do Rick
export async function marcaLigacao(d: { inicio: string; nome: string; negocio?: string | null; cidade?: string | null; telefone: string; resumo: string; lead_id: string | null }, agora = new Date()) {
  const livres = await horariosLivres(agora)
  const h = livres.find(x => x.inicio === new Date(d.inicio).toISOString())
  if (!h) return { ok: false as const, livres }
  const A = await agenda()
  const conf = await configuracao(A)
  const fim = new Date(Date.parse(h.inicio) + conf.duracao_min * MIN).toISOString()
  const fone = String(d.telefone || '').replace(/\D/g, '')
  const titulo = `Ligação Maia · ${d.nome}${d.negocio ? ' · ' + d.negocio : ''}${d.cidade ? ' (' + d.cidade + ')' : ''}`
  const descricao = `Ligar para ${fone} (${conf.duracao_min} min). Marcada pela Maia no WhatsApp.\n${d.resumo}`
  const ev = await A.cria({ inicio: h.inicio, fim, titulo, descricao, lead_id: d.lead_id })
  return { ok: true as const, id: ev.id, horario: h, titulo, descricao }
}

// ---------- o aviso pro Rick (e pro Guto) no WhatsApp ----------
// 07/12 (Guto: "avisa eu e o rick de cada reunião marcada"): o corpo do aviso virou avisaPessoa, igual pra qualquer pessoa do time.
// Janela de 24 h aberta (no Oito ou na conversa de dono da Maia) = texto inteiro; fechada = modelo aprovado maia_novidades com o resumo.
type Pessoa = { whatsapp: string; nome: string; rotulo: string }
// 15/12 (vigia dos clientes; "todas as minhas notificações pela Maia"): opc.curto = o que vai no modelo com a janela fechada (sem
// ele, as 300 primeiras letras do texto); opc.sem_prefixo tira o "Maia · " do começo. Texto livre recusado (janela que parecia
// aberta) tenta o modelo, pra o aviso não sumir.
type OpcAviso = { curto?: string; sem_prefixo?: boolean }
export async function avisaPessoa(p: Pessoa, titulo: string, texto: string, opc: OpcAviso = {}) {
  if (process.env.MAIA_SEM_AVISO === '1' || process.env.OITO_LOCAL === '1') { console.log(`[aviso ${p.nome}] ${titulo}: ${texto}`); return { ok: true, simulado: true } }
  const { enviaTexto, enviaModelo, conversaDe, janelaAberta } = await import('@/lib/oito/wa')
  const cv: any = await conversaDe(p.whatsapp, { nome: p.rotulo }).catch(() => null)
  // a conversa do time no número da Maia é do time: nem a vendedora nem o agente do Oito respondem (a pessoa toca "Ver agora" e
  // só abre a janela de 24 h, aí os próximos avisos chegam com o texto inteiro)
  if (cv && (cv.fase !== 'equipe' || cv.modo !== 'humano')) {
    const { oitoDb: db } = await import('@/lib/oito/db')
    await db.atualiza('wa_conversas', { id: cv.id }, { fase: 'equipe', modo: 'humano' }).catch(() => null)
  }
  const curto = String(opc.curto || texto).replace(/\s+/g, ' ').trim().slice(0, 300)
  // 03/12 (vitrine.ts): o Rick também é o "dono" da demonstração (Mansinho). O que ele escreve neste número vai pra conversa da
  // Maia com o dono, não pra do Oito: a janela de 24 h aberta por lá também vale (é o mesmo número da Maia)
  let abertaMaia = false
  try {
    const { maiaDb } = await import('./db')
    const agora = new Date().toISOString()
    abertaMaia = (await maiaDb.lista('conversas', { canal: 'dono', telefone: p.whatsapp })).some(c => !!c.janela_ate && c.janela_ate > agora)
  } catch { /* segue só com a conversa do Oito */ }
  const aberta = !!(cv && janelaAberta(cv)) || abertaMaia
  const modelo = () => enviaModelo(p.whatsapp, process.env.MAIA_MODELO_DONO || 'maia_novidades', 'pt_BR', [p.nome, 'Carreira no Digital', curto]).catch(() => null)
  let r: any = aberta ? await enviaTexto(p.whatsapp, `${opc.sem_prefixo ? '' : 'Maia · '}${titulo}\n${texto}`).catch(() => null) : await modelo()
  if (aberta && !r?.ok) r = await modelo()
  return { ok: !!r?.ok, janela: aberta, wamid: (r?.wamid as string | undefined) || null, erro: r?.ok ? undefined : String(r?.erro || 'sem resposta da Meta') }
}

export async function avisaRick(titulo: string, texto: string) {
  try { const { escola } = await import('./vendedora'); await (await escola()).push('Maia · ' + titulo, texto) } catch { /* push é extra */ }
  return avisaPessoa({ whatsapp: RICK.whatsapp, nome: RICK.nome, rotulo: 'Rick (equipe CND)' }, titulo, texto)
}

// o WhatsApp do Guto vem do perfil dele na escola (usuarios_perfil), como em lib/oito/entrada.ts; MAIA_GUTO_WHATS troca
let gutoCache: { em: number; w: string | null } | null = null
export async function whatsGuto(): Promise<string | null> {
  const so = (x: any) => String(x || '').replace(/\D/g, '')
  if (process.env.MAIA_GUTO_WHATS) return so(process.env.MAIA_GUTO_WHATS)
  if (gutoCache && Date.now() - gutoCache.em < 10 * 60e3) return gutoCache.w
  let w: string | null = null
  try {
    const { supabaseAdmin } = await import('@/lib/supabase-admin')
    const { data } = await supabaseAdmin.from('usuarios_perfil').select('whatsapp').eq('email', 'guto.wickert@gmail.com').limit(1)
    const d = so(data?.[0]?.whatsapp); if (d) w = d.length <= 11 ? '55' + d : d
  } catch { /* modo local sem banco */ }
  gutoCache = { em: Date.now(), w }
  return w
}
export async function avisaGutoMaia(titulo: string, texto: string, opc: OpcAviso = {}) {
  if (process.env.MAIA_SEM_AVISO === '1' || process.env.OITO_LOCAL === '1') return avisaPessoa({ whatsapp: '0', nome: 'Guto', rotulo: 'Guto' }, titulo, texto, opc)
  const w = await whatsGuto()
  if (!w) return { ok: false, erro: 'sem WhatsApp do Guto no perfil' }
  return avisaPessoa({ whatsapp: w, nome: 'Guto', rotulo: 'Guto (escola)' }, titulo, texto, opc)
}

// 07/12: ligação marcada ou remarcada (regional e lotérica) vai pro Rick E pro Guto, o mesmo texto (o push vai junto do Rick)
export async function avisaLigacaoMarcada(titulo: string, texto: string) {
  const rick = await avisaRick(titulo, texto).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
  const guto = await avisaGutoMaia(titulo, texto).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
  return { rick, guto }
}

// rotina de hora em hora: lembra o Rick das ligações que começam na próxima 1 h e meia (uma vez por ligação)
export async function lembraLigacoes(agora = new Date()) {
  const A = await agenda()
  const lista = await A.ligacoes(agora.toISOString(), new Date(agora.getTime() + 90 * MIN).toISOString())
  if (!lista.length) return 0
  const { oitoDb: db } = await import('@/lib/oito/db')
  let n = 0
  for (const l of lista) {
    const chave = 'lembrete_ligacao_' + l.id
    const ja: any = await db.um('estado', { chave }).catch(() => null)
    if (ja) continue
    await db.insere('estado', { chave, valor: { em: agora.toISOString() } }).catch(() => null)
    const quando = new Date(Date.parse(l.inicio) + BR).toISOString().slice(11, 16)
    await avisaRick(`ligação às ${hora(quando)}`, `${l.titulo.replace(/^Ligação Maia · /, '')}. ${String(l.descricao || '').replace(/\n/g, ' ')}`)
    // 06/12 (funil lotérica): o dono da lotérica também recebe o lembrete, com a porta aberta pra trocar de horário no mesmo dia
    if (/#LOTERICA/.test(String(l.descricao || ''))) await lembraDono(l, hora(quando)).catch(() => null)
    n++
  }
  return n
}

// 06/12 (funil lotérica): o lembrete pro DONO antes da ligação, no número da Maia. Só com a janela de 24 h aberta (ele conversou
// com a Maia há pouco, o normal quando marca pra hoje ou amanhã); fechada, não manda nada (texto livre não sai) e avisa só o Rick.
export async function lembraDono(l: { descricao: string | null }, quando: string) {
  const fone = (String(l.descricao || '').match(/Ligar para (\d{10,16})/) || [])[1]
  if (!fone) return { ok: false, motivo: 'sem telefone' }
  const texto = `Oi! Passando pra lembrar: o Rick te liga hoje às ${quando} (horário de Brasília), neste número, pra conversar sobre a Maia na sua lotérica. São 15 minutos. Se não for dar, me avisa aqui que eu te passo outro horário ainda hoje.`
  if (process.env.MAIA_SEM_AVISO === '1' || process.env.OITO_LOCAL === '1') { console.log(`[lembrete dono ${fone}] ${texto}`); return { ok: true, simulado: true, texto } }
  const { enviaTexto, conversaDe, janelaAberta, registraSaida } = await import('@/lib/oito/wa')
  const cv: any = await conversaDe(fone).catch(() => null)
  if (!cv || !janelaAberta(cv)) return { ok: false, motivo: 'janela fechada' }
  const r = await enviaTexto(fone, texto)
  await registraSaida(cv, 'ia', texto, r).catch(() => null)
  return { ok: !!r?.ok }
}
