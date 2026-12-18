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
// 18/12 (funil #MAIA2027, "Contrata a Maia"): nas férias do Rick quem liga é o Mateus (Mateus Colossi, comercial da escola).
// O id veio de usuarios_perfil (nome ilike '%mateus%'). Os avisos dele vão pro WhatsApp da escola (decisão do Guto, 18/12). Antes, sem WhatsApp,
// (usuarios_perfil.whatsapp, ou MAIA_MATEUS_WHATS, ou configuracoes 'maia.ligacao' {mateus_whatsapp}), a ligação vai pra
// agenda DELE, mas o aviso no WhatsApp cai no Rick (e no Guto, que recebe todos).
export type Vendedor = { id: string; nome: string; whatsapp: string | null }
export const MATEUS: Vendedor = {
  id: 'b9c67274-4bb1-4ec6-a965-c7eedfaa9c9b',   // Mateus Colossi (usuarios_perfil = auth.users)
  nome: 'Mateus',
  whatsapp: '5551995054548',                     // 18/12 (Guto): o Mateus atende no WhatsApp da escola (51 99505-4548)
}
// quem liga em cada dia (só no funil que pede escala, o #MAIA2027): fora destas faixas é o Rick. Trocável em
// configuracoes 'maia.ligacao' {escala: [{de, ate, vendedor: 'mateus' | 'rick'}]}.
const ESCALA = [{ de: '2026-12-23', ate: '2026-12-30', vendedor: 'mateus' }]   // 18/12 (Guto): o Mateus vai até 30/12; o Rick volta em 05/01
const HORARIOS = ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00']
// horários do Mateus: os mesmos do Rick por padrão; trocáveis em configuracoes 'maia.ligacao' {horarios_mateus: [...]}
const HORARIOS_MATEUS = HORARIOS
const DURACAO = 15
const DIAS_UTEIS = 2
const FOLGAS = ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01', '2027-01-04']   // 04/01: Mateus já saiu e o Rick volta em 05/01   // valem pro Rick e pro Mateus
const ANTECEDENCIA_MIN = 120
const H = 3600e3, MIN = 60e3

type Escala = { de: string; ate: string; vendedor: string }[]
type Conf = { horarios: string[]; duracao_min: number; dias_uteis: number; folgas: string[]; horarios_mateus: string[]; escala: Escala; mateus_whatsapp: string | null }
type Intervalo = { ini: number; fim: number; diaTodo?: string | null }
type Agenda = {
  ocupado(de: string, ate: string, usuario_id?: string): Promise<Intervalo[]>
  cria(ev: { inicio: string; fim: string; titulo: string; descricao: string; lead_id: string | null; usuario_id?: string }): Promise<{ id: string }>
  ligacoes(de: string, ate: string): Promise<{ id: string; inicio: string; titulo: string; descricao: string | null; lead_id: string | null; usuario_id?: string | null }[]>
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
    async ocupado(de, ate, usuario_id = RICK.id) {
      const [evs, marcos] = await Promise.all([
        sb.from('agenda_eventos').select('inicio,fim,dia_todo,tipo').eq('org_id', ORG_CND)
          .or(`usuario_id.eq.${usuario_id},participantes.cs.{${usuario_id}}`).gte('inicio', new Date(Date.parse(de) - 24 * H).toISOString()).lte('inicio', ate).limit(500),
        sb.from('projeto_marcos').select('data_combinada,duracao_min,estado').eq('org_id', ORG_CND).eq('responsavel_id', usuario_id)
          .not('data_combinada', 'is', null).gte('data_combinada', de).lte('data_combinada', ate).limit(200),
      ])
      if (evs.error) throw new Error('agenda do vendedor: ' + evs.error.message)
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
        org_id: ORG_CND, usuario_id: ev.usuario_id || RICK.id, criado_por: null, tipo: 'ligacao', publico: false,
        titulo: ev.titulo.slice(0, 200), descricao: ev.descricao.slice(0, 2000), inicio: ev.inicio, fim: ev.fim, dia_todo: false, lead_id: ev.lead_id,
      }).select('id').single()
      if (error || !data) throw new Error('marcar na agenda do vendedor: ' + (error?.message || 'sem resposta'))
      return data
    },
    async ligacoes(de, ate) {
      const { data } = await sb.from('agenda_eventos').select('id,inicio,titulo,descricao,lead_id,usuario_id').eq('org_id', ORG_CND)
        .in('usuario_id', [RICK.id, MATEUS.id]).eq('tipo', 'ligacao').is('criado_por', null).eq('concluido', false).gte('inicio', de).lte('inicio', ate).limit(50)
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
  const grade = (x: any, padrao: string[]) => Array.isArray(x) && x.length && x.every((h: any) => /^\d{2}:\d{2}$/.test(String(h))) ? x as string[] : padrao
  const horarios = grade(c.horarios, HORARIOS)
  const escala = Array.isArray(c.escala) && c.escala.every((e: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(e?.de)) && /^\d{4}-\d{2}-\d{2}$/.test(String(e?.ate)) && e?.vendedor) ? c.escala : ESCALA
  const mw = String(c.mateus_whatsapp || process.env.MAIA_MATEUS_WHATS || MATEUS.whatsapp || '').replace(/\D/g, '')
  return {
    horarios, duracao_min: Number(c.duracao_min) > 0 ? Number(c.duracao_min) : DURACAO,
    dias_uteis: Number(c.dias_uteis) > 0 ? Math.min(5, Number(c.dias_uteis)) : DIAS_UTEIS,
    folgas: Array.isArray(c.folgas) ? c.folgas : FOLGAS,
    horarios_mateus: grade(c.horarios_mateus, HORARIOS_MATEUS), escala,
    mateus_whatsapp: mw ? (mw.length <= 11 ? '55' + mw : mw) : null,
  }
}

// 18/12 (#MAIA2027): quem liga num dia (dia no formato AAAA-MM-DD, Brasília). Sem escala = sempre o Rick (regional e lotérica).
export function vendedorDoDia(dia: string, conf?: Pick<Conf, 'escala' | 'mateus_whatsapp'>): Vendedor {
  const esc = conf?.escala || ESCALA
  const faixa = esc.find(e => dia >= e.de && dia <= e.ate)
  if (faixa && /mateus/i.test(faixa.vendedor)) return { ...MATEUS, whatsapp: conf?.mateus_whatsapp ?? MATEUS.whatsapp }
  return RICK
}
const horariosDe = (v: Vendedor, conf: Conf) => v.id === MATEUS.id ? conf.horarios_mateus : conf.horarios
export type OpcLigacao = { escala?: boolean; duracao_min?: number }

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

export type Horario = { inicio: string; rotulo: string; periodo: 'manha' | 'tarde'; vendedor?: Vendedor }

// os horários livres do Rick (todos, em ordem), pra vendedora escolher 2 ou 3. 18/12: com opc.escala (funil #MAIA2027) cada dia
// tem o seu vendedor (vendedorDoDia), com a agenda e os horários dele; sem escala segue tudo como antes (só o Rick).
export async function horariosLivres(agora = new Date(), opc: OpcLigacao = {}): Promise<Horario[]> {
  const A = await agenda()
  const conf = await configuracao(A)
  const dias = diasDaGrade(agora, conf)
  if (!dias.length) return []
  const duracao = opc.duracao_min || conf.duracao_min
  const quemNoDia = new Map(dias.map(d => [d, opc.escala ? vendedorDoDia(d, conf) : RICK]))
  const ocupPorVendedor = new Map<string, Intervalo[]>()
  for (const v of new Set([...quemNoDia.values()])) {
    const seus = dias.filter(d => quemNoDia.get(d) === v)
    const de = `${seus[0]}T00:00:00-03:00`, ate = `${seus[seus.length - 1]}T23:59:59-03:00`
    ocupPorVendedor.set(v.id, await A.ocupado(new Date(de).toISOString(), new Date(ate).toISOString(), v.id))
  }
  const folga = 15 * MIN   // respiro antes e depois de cada compromisso
  const livres: Horario[] = []
  for (const d of dias) {
    const v = quemNoDia.get(d) || RICK
    const ocup = ocupPorVendedor.get(v.id) || []
    if (ocup.some(o => o.diaTodo === d)) continue
    for (const h of horariosDe(v, conf)) {
      const iso = new Date(`${d}T${h}:00-03:00`).toISOString()
      const ini = Date.parse(iso), fim = ini + duracao * MIN
      if (ini - agora.getTime() < ANTECEDENCIA_MIN * MIN) continue
      if (ocup.some(o => !o.diaTodo && o.ini < fim + folga && o.fim > ini - folga)) continue
      livres.push({ inicio: iso, rotulo: rotulo(iso, agora), periodo: periodo(iso) as Horario['periodo'], ...(opc.escala ? { vendedor: v } : {}) })
    }
  }
  return livres
}

// o texto que vai no pedido da vendedora (o código confere depois que o horário escolhido está nesta lista)
export function horariosNoPedido(lista: Horario[], opc: OpcLigacao = {}) {
  if (opc.escala) {
    const min = opc.duracao_min || 20
    if (!lista.length) return 'HORÁRIOS LIVRES DO TIME: nenhum nos próximos 2 dias úteis. Não ofereça horário: pergunte o melhor dia e período e use a ação equipe (motivo: sem horário do time).'
    return `HORÁRIOS LIVRES DO TIME (conversa de ${min} min por ligação; cada horário diz QUEM liga; ofereça 2 ou 3 destes, nunca outro; na tag <horario> devolva o código entre colchetes; na confirmação diga o nome de quem liga):\n`
      + lista.slice(0, 12).map(h => `- ${h.rotulo}, com o ${h.vendedor?.nome || RICK.nome} [${h.inicio}]`).join('\n')
  }
  if (!lista.length) return 'HORÁRIOS LIVRES DO RICK: nenhum nos próximos 2 dias úteis. Não ofereça horário: pergunte o melhor dia e período e use a ação equipe (motivo: sem horário do Rick).'
  return 'HORÁRIOS LIVRES DO RICK (ligação de 15 min; ofereça 2 ou 3 destes, nunca outro; na tag <horario> devolva o código entre colchetes):\n'
    + lista.slice(0, 12).map(h => `- ${h.rotulo} [${h.inicio}]`).join('\n')
}

// marca a ligação: confere de novo que o horário ainda está livre (outra conversa pode ter pego) e grava na agenda do Rick
// (18/12: com opc.escala, na agenda de quem liga naquele dia)
export async function marcaLigacao(d: { inicio: string; nome: string; negocio?: string | null; cidade?: string | null; telefone: string; resumo: string; lead_id: string | null }, agora = new Date(), opc: OpcLigacao = {}) {
  const livres = await horariosLivres(agora, opc)
  const h = livres.find(x => x.inicio === new Date(d.inicio).toISOString())
  if (!h) return { ok: false as const, livres }
  const A = await agenda()
  const conf = await configuracao(A)
  const duracao = opc.duracao_min || conf.duracao_min
  const vendedor = h.vendedor || RICK
  const fim = new Date(Date.parse(h.inicio) + duracao * MIN).toISOString()
  const fone = String(d.telefone || '').replace(/\D/g, '')
  const titulo = `Ligação Maia · ${d.nome}${d.negocio ? ' · ' + d.negocio : ''}${d.cidade ? ' (' + d.cidade + ')' : ''}`
  const descricao = `Ligar para ${fone} (${duracao} min). Marcada pela Maia no WhatsApp.\n${d.resumo}`
  const ev = await A.cria({ inicio: h.inicio, fim, titulo, descricao, lead_id: d.lead_id, usuario_id: vendedor.id })
  return { ok: true as const, id: ev.id, horario: h, titulo, descricao, vendedor }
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

// 18/12 (#MAIA2027): o aviso pro vendedor da vez. Rick = avisaRick. Mateus com WhatsApp = direto pra ele (e o push);
// Mateus sem WhatsApp (TODO do perfil) = cai no Rick, dizendo que é do Mateus, pra o aviso não sumir.
export async function avisaVendedor(v: Vendedor | null | undefined, titulo: string, texto: string) {
  if (!v || v.id === RICK.id) return avisaRick(titulo, texto)
  const w = v.whatsapp || (v.id === MATEUS.id ? String(process.env.MAIA_MATEUS_WHATS || '').replace(/\D/g, '') || null : null)
  if (!w) return avisaRick(`${titulo} (pro ${v.nome})`, `${texto}\n(Sem WhatsApp do ${v.nome} no perfil: avisa ele.)`)
  try { const { escola } = await import('./vendedora'); await (await escola()).push('Maia · ' + titulo, texto) } catch { /* push é extra */ }
  return avisaPessoa({ whatsapp: w.length <= 11 ? '55' + w : w, nome: v.nome, rotulo: `${v.nome} (equipe CND)` }, titulo, texto)
}

// 07/12: ligação marcada ou remarcada (regional e lotérica) vai pro Rick E pro Guto, o mesmo texto (o push vai junto do Rick)
// 18/12: no #MAIA2027 vai pro vendedor da vez (Rick ou Mateus) E pro Guto
export async function avisaLigacaoMarcada(titulo: string, texto: string, vendedor?: Vendedor | null) {
  const rick = await avisaVendedor(vendedor, titulo, texto).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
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
    // 18/12: a ligação do Mateus (#MAIA2027, férias do Rick) lembra o Mateus
    const v = l.usuario_id === MATEUS.id ? vendedorDoDia(diaBR(Date.parse(l.inicio)), await configuracao(A)) : RICK
    await avisaVendedor(v.id === MATEUS.id ? v : RICK, `ligação às ${hora(quando)}`, `${l.titulo.replace(/^Ligação Maia · /, '')}. ${String(l.descricao || '').replace(/\n/g, ' ')}`)
    // 06/12 (funil lotérica): o dono da lotérica também recebe o lembrete, com a porta aberta pra trocar de horário no mesmo dia
    // 18/12: o dono que veio pelo #MAIA2027 também
    if (/#LOTERICA|#MAIA2027|#CONTRATAMAIA/.test(String(l.descricao || ''))) await lembraDono(l, hora(quando), l.usuario_id === MATEUS.id ? MATEUS.nome : RICK.nome).catch(() => null)
    n++
  }
  return n
}

// 06/12 (funil lotérica): o lembrete pro DONO antes da ligação, no número da Maia. Só com a janela de 24 h aberta (ele conversou
// com a Maia há pouco, o normal quando marca pra hoje ou amanhã); fechada, não manda nada (texto livre não sai) e avisa só o Rick.
export async function lembraDono(l: { descricao: string | null }, quando: string, quem = RICK.nome) {
  const fone = (String(l.descricao || '').match(/Ligar para (\d{10,16})/) || [])[1]
  if (!fone) return { ok: false, motivo: 'sem telefone' }
  const texto = /#MAIA2027|#CONTRATAMAIA/.test(String(l.descricao || ''))
    ? `Oi! Passando pra lembrar: o ${quem} te liga hoje às ${quando}, neste número, pra conversar sobre a Maia na tua empresa. São 20 minutos. Se não for dar, me avisa aqui que eu te passo outro horário.`
    : `Oi! Passando pra lembrar: o Rick te liga hoje às ${quando} (horário de Brasília), neste número, pra conversar sobre a Maia na sua lotérica. São 15 minutos. Se não for dar, me avisa aqui que eu te passo outro horário ainda hoje.`
  if (process.env.MAIA_SEM_AVISO === '1' || process.env.OITO_LOCAL === '1') { console.log(`[lembrete dono ${fone}] ${texto}`); return { ok: true, simulado: true, texto } }
  const { enviaTexto, conversaDe, janelaAberta, registraSaida } = await import('@/lib/oito/wa')
  const cv: any = await conversaDe(fone).catch(() => null)
  if (!cv || !janelaAberta(cv)) return { ok: false, motivo: 'janela fechada' }
  const r = await enviaTexto(fone, texto)
  await registraSaida(cv, 'ia', texto, r).catch(() => null)
  return { ok: !!r?.ok }
}
