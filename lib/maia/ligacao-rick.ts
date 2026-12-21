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
  // 18/12 (resultado da ligação): as ligações da Maia que já aconteceram, concluídas ou não (o vendedor pode ter marcado como
  // feita na agenda), e uma ligação pelo id (botões do painel). Opcionais: no teste, sem elas, usa ligacoes().
  ligacoesPassadas?(de: string, ate: string): Promise<LigacaoAgenda[]>
  evento?(id: string): Promise<LigacaoAgenda | null>
}
export type LigacaoAgenda = { id: string; inicio: string; fim?: string | null; titulo: string; descricao: string | null; lead_id: string | null; usuario_id?: string | null }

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
    async ligacoesPassadas(de, ate) {
      const { data } = await sb.from('agenda_eventos').select('id,inicio,fim,titulo,descricao,lead_id,usuario_id').eq('org_id', ORG_CND)
        .in('usuario_id', [RICK.id, MATEUS.id]).eq('tipo', 'ligacao').is('criado_por', null).gte('inicio', de).lte('inicio', ate).limit(100)
      return data || []
    },
    async evento(id) {
      const { data } = await sb.from('agenda_eventos').select('id,inicio,fim,titulo,descricao,lead_id,usuario_id').eq('org_id', ORG_CND)
        .eq('id', id).eq('tipo', 'ligacao').maybeSingle()
      return data || null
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
// 21/12 (Guto: "desliga todas notificações da Maia no meu WhatsApp e vamos reorganizar isso com os agentes"): a chave
// 'avisos_guto' na tabela estado do Oito manda. { ligado: false } = nada sai pro WhatsApp dele; o aviso fica guardado nos
// eventos da Maia (tipo aviso_guto_guardado) e o agente Maestro lê de lá. Volta ligando a chave, sem mexer no código.
// A única que passa é 'feito': resposta ao que ele mesmo mandou. Se a chave não puder ser lida, vale desligado.
export async function avisosGutoLigados(): Promise<boolean> {
  try {
    const { oitoDb: db } = await import('@/lib/oito/db')
    const e: any = await db.um('estado', { chave: 'avisos_guto' })
    return e ? e.valor?.ligado !== false : true
  } catch { return false }
}
export async function guardaAvisoGuto(titulo: string, texto: string) {
  const { maiaDb } = await import('./db')
  await maiaDb.evento('aviso_guto_guardado', null, { titulo: String(titulo).slice(0, 200), texto: String(texto).slice(0, 3500) })
  return { ok: true, guardado: true, janela: null as boolean | null, wamid: null as string | null }
}
export async function avisaGutoMaia(titulo: string, texto: string, opc: OpcAviso = {}): Promise<any> {
  if (titulo !== 'feito' && process.env.MAIA_SEM_AVISO !== '1' && process.env.OITO_LOCAL !== '1' && !(await avisosGutoLigados())) return guardaAvisoGuto(titulo, texto)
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

// ======================================================================================================================
// 18/12 (#MAIA2027, regional e lotérica): o RESULTADO DA LIGAÇÃO. Até aqui ninguém registrava se a ligação aconteceu.
//   1) perguntaResultadoLigacoes (rotina de hora em hora, ao lado de lembraLigacoes): ligação da Maia que terminou há 15 min
//      ou mais (e começou há menos de 24 h) → pergunta UMA vez pro vendedor que ligou (avisaVendedor): "Como foi a ligação com
//      <nome> (<empresa>, <hora>)? 1 fechou a reserva · 2 vai pensar · 3 não atendeu · 4 não quer". A marca idempotente fica
//      em oito_estado, chave 'resultado_ligacao_<id do evento>' (igual ao 'lembrete_ligacao_'), com o wamid da pergunta.
//   2) respostaResultadoVendedor (webhook do número da Maia, conversa do time): reconhece a resposta do Rick, do Mateus ou do
//      Guto (pela mensagem citada; sem citar, a última pergunta pendente pra quem respondeu, nas últimas 24 h) e grava.
//   3) registraResultadoLigacao: o mesmo registro, usado pelo WhatsApp e pelos botões da agenda (app/api/maia/resultado-ligacao).
// O contrato no lead: qualificacao.maia_rastreio.ligacao_resultado = { resultado, em, por, retomar_em? }, sempre MESCLADO
// (outra frente grava maia_rastreio.lead_meta_em, ligacao_em, reserva). Andamento em lead_andamentos.
//   fechou → maia_etapa 'proposta' (vira ganho quando o Pix cair, outra frente); pensar → pergunta "quando retomo?" e, com a
//   data, lembra o vendedor da vez nesse dia; nao_atendeu → a Maia chama o lead pra remarcar com 2 horários livres (só com a
//   janela de 24 h aberta); nao_quer → 'perdido', motivo 'não quis na ligação'.
// Em teste: globalThis.__maiaAvisoVendedorFake(v, titulo, texto) → { ok, wamid } substitui o envio pro vendedor.
// ======================================================================================================================
export type ResultadoLigacao = 'fechou' | 'pensar' | 'nao_atendeu' | 'nao_quer'
export const RESULTADO_TXT: Record<ResultadoLigacao, string> = { fechou: 'fechou a reserva', pensar: 'vai pensar', nao_atendeu: 'não atendeu', nao_quer: 'não quer' }
const OPCOES_TXT = 'Responde com o número: 1 fechou a reserva · 2 vai pensar · 3 não atendeu · 4 não quer'
const chaveResultado = (id: string) => 'resultado_ligacao_' + id
const CHAVE_RETOMADAS = 'retomadas_ligacao'
const fim8 = (x: any) => String(x || '').replace(/\D/g, '').slice(-8)
const semAc = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
const ehMaia2027Desc = (d: any) => /#MAIA2027|#CONTRATAMAIA/.test(String(d || ''))
const ehLotericaDesc = (d: any) => /#LOTERICA/.test(String(d || ''))
const foneDaLigacao = (d: any) => (String(d || '').match(/Ligar para (\d{10,16})/) || [])[1] || ''

// quem fez a ligação (dono do evento na agenda) e pra qual WhatsApp o aviso dele vai de fato (o mesmo caminho de avisaVendedor)
function quemLigou(l: { usuario_id?: string | null }, conf: Conf): Vendedor {
  return l.usuario_id === MATEUS.id ? { ...MATEUS, whatsapp: conf.mateus_whatsapp ?? MATEUS.whatsapp } : RICK
}
function destinoDoAviso(v: Vendedor): string {
  if (v.id === RICK.id) return RICK.whatsapp
  const w = v.whatsapp || (v.id === MATEUS.id ? String(process.env.MAIA_MATEUS_WHATS || '').replace(/\D/g, '') : '')
  return w || RICK.whatsapp   // sem WhatsApp do Mateus o aviso cai no Rick (avisaVendedor)
}
async function avisoProVendedor(v: Vendedor, titulo: string, texto: string): Promise<{ ok: boolean; wamid?: string | null }> {
  const fake = (globalThis as any).__maiaAvisoVendedorFake
  if (fake) return fake(v, titulo, texto)
  return avisaVendedor(v, titulo, texto) as any
}
// "Nome · Contrata a Maia 2027 · Empresa (Cidade)" → nome e empresa
function partesDoTitulo(titulo: string) {
  const p = String(titulo || '').replace(/^Ligação Maia · /, '').split(' · ').map(x => x.trim()).filter(Boolean)
  return { nome: p[0] || 'o cliente', empresa: p.slice(1).filter(x => !/^Contrata a Maia/i.test(x)).join(' · ') }
}
const horaDaLigacao = (inicio: string, agora: Date) => {
  const t = Date.parse(inicio)
  const h = hora(new Date(t + BR).toISOString().slice(11, 16))
  return diaBR(t) === diaBR(agora.getTime()) ? h : `${diaBR(t).slice(8, 10)}/${diaBR(t).slice(5, 7)} às ${h}`
}
export function textoPerguntaResultado(l: { titulo: string; inicio: string }, agora = new Date()) {
  const { nome, empresa } = partesDoTitulo(l.titulo)
  return `Como foi a ligação com ${nome} (${empresa ? empresa + ', ' : ''}${horaDaLigacao(l.inicio, agora)})? ${OPCOES_TXT}`
}

// "1", "1.", "1 fechou", "fechou", "não atendeu"... (não confunde com data: "10/01" ou "1/2")
export function leResultado(texto: string): ResultadoLigacao | null {
  const s = semAc(texto)
  const n = /^([1-4])(?![\d/:h])/.exec(s)?.[1]
  if (n) return (['fechou', 'pensar', 'nao_atendeu', 'nao_quer'] as const)[Number(n) - 1]
  if (/^(fechou|fechad[oa]|reservou|fechamos|pagou|vai pagar)\b/.test(s)) return 'fechou'
  if (/^(vai pensar|pensar|pensando|ficou de pensar|vai ver|vai falar com)\b/.test(s)) return 'pensar'
  if (/^(nao atendeu|n atendeu|nao atende|ninguem atendeu|caixa postal|nao consegui falar)\b/.test(s)) return 'nao_atendeu'
  if (/^(nao quer|nao quis|sem interesse|nao tem interesse|desistiu)\b/.test(s)) return 'nao_quer'
  return null
}

// a data da retomada: hoje, amanhã, depois de amanhã, dia da semana, dd/mm(/aaaa), "semana que vem", "daqui a N dias".
// Devolve o dia às 9h (Brasília) em ISO; null se não entendeu; 'sem_data' se ele disse que não tem data.
const DIAS_SEMANA: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 }
export function leDataRetomada(texto: string, agora = new Date()): string | 'sem_data' | null {
  const s = semAc(texto)
  if (/^(sem data|nao sei|nao tem data|ele (me )?(chama|liga|avisa)|ele vai (chamar|ligar|avisar))/.test(s)) return 'sem_data'
  const hoje = diaBR(agora.getTime())
  const somaDias = (n: number) => diaBR(Date.parse(hoje + 'T12:00:00Z') + n * 24 * H)
  let dia: string | null = null
  let m: RegExpMatchArray | null
  if ((m = s.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/))) {
    const dd = m[1].padStart(2, '0'), mm = m[2].padStart(2, '0')
    let aa = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : hoje.slice(0, 4)
    if (!m[3] && `${aa}-${mm}-${dd}` < hoje) aa = String(Number(aa) + 1)
    const d = `${aa}-${mm}-${dd}`
    if (!isNaN(Date.parse(d + 'T12:00:00Z')) && Number(mm) <= 12 && Number(dd) <= 31) dia = d
  } else if (/depois de amanha/.test(s)) dia = somaDias(2)
  else if (/amanha/.test(s)) dia = somaDias(1)
  else if (/\bhoje\b/.test(s)) dia = hoje
  else if ((m = s.match(/(?:daqui a|em|daqui)\s+(\d{1,2})\s+dias?/))) dia = somaDias(Number(m[1]))
  else if (/(semana que vem|proxima semana)/.test(s)) { const w = semanaBR(hoje); dia = somaDias(((8 - w) % 7) || 7) }
  else {
    const k = Object.keys(DIAS_SEMANA).find(k => new RegExp(`\\b${k}`).test(s))
    if (k) { const w = semanaBR(hoje); dia = somaDias(((DIAS_SEMANA[k] - w + 7) % 7) || 7) }
  }
  return dia ? new Date(`${dia}T09:00:00-03:00`).toISOString() : null
}

// ---------- 1) a pergunta, de hora em hora ----------
export async function perguntaResultadoLigacoes(agora = new Date()) {
  const A = await agenda()
  const conf = await configuracao(A)
  const de = new Date(agora.getTime() - 24 * H).toISOString()
  const lista: LigacaoAgenda[] = await (A.ligacoesPassadas ? A.ligacoesPassadas(de, agora.toISOString()) : A.ligacoes(de, agora.toISOString()))
  if (!lista.length) return 0
  const { oitoDb: db } = await import('@/lib/oito/db')
  const { escola } = await import('./vendedora')
  const E = await escola()
  let n = 0
  for (const l of lista) {
    if (!/^Ligação Maia/.test(String(l.titulo || ''))) continue
    const ini = Date.parse(l.inicio)
    const fim = l.fim ? Date.parse(l.fim) : ini + 20 * MIN
    if (agora.getTime() - fim < 15 * MIN || agora.getTime() - ini > 24 * H) continue
    const chave = chaveResultado(l.id)
    if (await db.um('estado', { chave }).catch(() => null)) continue
    const fone = foneDaLigacao(l.descricao)
    const lead = fone ? await E.achaLead(fone.slice(-8)).catch(() => null) : null
    const v = quemLigou(l, conf)
    const base = { em: agora.toISOString(), evento_id: l.id, lead_id: lead?.id || l.lead_id || null, fone, vendedor: v.nome, vendedor_id: v.id, para8: fim8(destinoDoAviso(v)), wamids: [] as string[] }
    // já registrado (pelos botões da agenda, antes da rotina passar): só marca, não pergunta
    if (lead?.qualificacao?.maia_rastreio?.ligacao_resultado) { await db.insere('estado', { chave, valor: { ...base, etapa: 'feito', ja_tinha: true } }).catch(() => null); continue }
    // a marca vai ANTES do envio: se a rotina rodar de novo no meio, não pergunta duas vezes
    await db.insere('estado', { chave, valor: { ...base, etapa: 'perguntado' } }).catch(() => null)
    const r: any = await avisoProVendedor(v, `ligação com ${partesDoTitulo(l.titulo).nome}`, textoPerguntaResultado(l, agora)).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
    await db.atualiza('estado', { chave }, { valor: { ...base, etapa: 'perguntado', wamids: r?.wamid ? [r.wamid] : [], envio_ok: !!r?.ok } }).catch(() => null)
    n++
  }
  return n
}

// ---------- 2) a resposta do vendedor no WhatsApp da Maia ----------
type Pendente = { chave: string; valor: any; ev: LigacaoAgenda }
async function pendentes(agora: Date): Promise<Pendente[]> {
  const A = await agenda()
  const de = new Date(agora.getTime() - 48 * H).toISOString()
  const lista: LigacaoAgenda[] = await (A.ligacoesPassadas ? A.ligacoesPassadas(de, agora.toISOString()) : A.ligacoes(de, agora.toISOString()))
  const { oitoDb: db } = await import('@/lib/oito/db')
  const out: Pendente[] = []
  for (const ev of lista) {
    const chave = chaveResultado(ev.id)
    const row: any = await db.um('estado', { chave }).catch(() => null)
    const v = row?.valor
    if (!v || !['perguntado', 'aguarda_data'].includes(v.etapa)) continue
    const desde = Date.parse(v.etapa === 'aguarda_data' ? v.aguarda_em || v.em : v.em)
    if (agora.getTime() - desde > 24 * H) continue
    out.push({ chave, valor: v, ev })
  }
  return out.sort((a, b) => String(b.valor.aguarda_em || b.valor.em).localeCompare(String(a.valor.aguarda_em || a.valor.em)))
}

// do webhook do número da Maia (conversa do time). Devolve true se a mensagem era pra cá.
export async function respostaResultadoVendedor(m: { from?: string; context?: { id?: string } | null }, texto: string, opc: { agora?: Date } = {}) {
  const t = String(texto || '').trim()
  if (!t) return false
  const agora = opc.agora || new Date()
  const conf = await configuracao(await agenda())
  const f = fim8(m.from)
  if (f.length < 8) return false
  const rick8 = fim8(RICK.whatsapp), mateus8 = fim8(destinoDoAviso({ ...MATEUS, whatsapp: conf.mateus_whatsapp }))
  const guto8 = fim8(await whatsGuto().catch(() => null))
  const quem = f === rick8 ? RICK.nome : f === mateus8 ? MATEUS.nome : f === guto8 ? 'Guto' : null
  if (!quem) return false
  const pend = await pendentes(agora)
  if (!pend.length) return false
  const ctx = m.context?.id || ''
  let p = ctx ? pend.find(x => (x.valor.wamids || []).includes(ctx)) || null : null
  if (ctx && !p) return false                      // citou outra mensagem: não é pra cá
  // sem citar: a pendente mais recente que foi pra quem respondeu. O Guto não recebe a pergunta: só vale citando
  // (senão um "1" dele pro prêmio da vez ou pra pauta seria lido como resultado de ligação)
  if (!p) {
    if (quem === 'Guto') return false
    const meus = pend.filter(x => x.valor.para8 === f)
    const aguarda = meus.find(x => x.valor.etapa === 'aguarda_data')
    const perguntada = meus.find(x => x.valor.etapa === 'perguntado')
    // esperando a data do "vai pensar": a próxima mensagem dele é a data; só se ela não for data e for um 1-4, e houver outra
    // pergunta aberta pra ele, vale como resposta da outra
    p = aguarda && (leDataRetomada(t, agora) || !leResultado(t) || !perguntada) ? aguarda : perguntada || aguarda || null
  }
  if (!p) return false
  const v = await vendedorDaPendente(p, conf)
  const { nome } = partesDoTitulo(p.ev.titulo)
  const responde = (texto: string) => enviaPraQuemRespondeu(m.from || '', quem, v, `ligação com ${nome}`, texto, p!)

  // depois do "2 vai pensar": a data da retomada
  if (p.valor.etapa === 'aguarda_data') {
    const d = leDataRetomada(t, agora)
    if (!d) {
      if (!ctx && t.length > 60) return false
      await responde('Não entendi a data. Manda tipo: amanhã, sexta ou 05/01 (ou "sem data").')
      return true
    }
    const retomar_em = d === 'sem_data' ? null : d
    await registraResultadoLigacao(p.ev, 'pensar', p.valor.por || quem, { agora, retomar_em, via: 'whatsapp', so_data: true })
    await responde(retomar_em ? `Anotado: retomo com ${nome} em ${rotuloDia(retomar_em)}. Nesse dia de manhã eu te lembro.` : 'Anotado, fica sem data. Se ele chamar no WhatsApp da Maia, eu sigo a conversa.')
    return true
  }

  const res = leResultado(t)
  if (!res) {
    if (!ctx && t.length > 60) return false        // mensagem comprida sem citar: provavelmente é outra conversa
    await responde(`Não entendi. Responde com 1, 2, 3 ou 4 sobre a ligação com ${nome}: 1 fechou a reserva · 2 vai pensar · 3 não atendeu · 4 não quer`)
    return true
  }
  const r = await registraResultadoLigacao(p.ev, res, quem, { agora, via: 'whatsapp' })
  if (!r.ok) { await responde(`Não consegui gravar (${r.erro || 'erro'}). Marca pelo painel, na agenda.`); return true }
  if (res === 'fechou') await responde('Anotado. Quando o Pix cair eu marco como ganho.')
  else if (res === 'pensar') await responde('Quando retomo com ele? (ex.: amanhã, sexta, 05/01)')
  else if (res === 'nao_atendeu') await responde(r.remarcar?.ok ? 'Anotado, chamei ele pra remarcar.'
    : r.remarcar?.motivo === 'janela fechada' ? 'Anotado. A janela de 24 h dele no WhatsApp da Maia está fechada, então não consegui chamar pra remarcar: tenta de novo ou manda mensagem do teu número.'
    : `Anotado. Não consegui chamar ele pra remarcar (${r.remarcar?.motivo || 'erro'}): tenta de novo ou manda mensagem do teu número.`)
  else await responde('Anotado.')
  return true
}
async function vendedorDaPendente(p: Pendente, conf: Conf): Promise<Vendedor> {
  return p.valor.vendedor_id === MATEUS.id ? { ...MATEUS, whatsapp: conf.mateus_whatsapp ?? MATEUS.whatsapp } : RICK
}
// a resposta da Maia vai pra quem respondeu (o Guto citando a pergunta recebe ele mesmo); guarda o wamid pra próxima citação
async function enviaPraQuemRespondeu(from: string, quem: string, v: Vendedor, titulo: string, texto: string, p: Pendente) {
  const alvo: Vendedor = quem === 'Guto' ? { id: 'guto', nome: 'Guto', whatsapp: null } : v
  let r: any
  if ((globalThis as any).__maiaAvisoVendedorFake) r = await avisoProVendedor(alvo, titulo, texto)
  else if (quem === 'Guto') r = await avisaGutoMaia(titulo, texto).catch(() => null)
  else r = await avisaVendedor(v, titulo, texto).catch(() => null)
  if (r?.wamid) {
    const { oitoDb: db } = await import('@/lib/oito/db')
    const row: any = await db.um('estado', { chave: p.chave }).catch(() => null)
    if (row) await db.atualiza('estado', { chave: p.chave }, { valor: { ...row.valor, wamids: [...(row.valor.wamids || []), r.wamid] } }).catch(() => null)
  }
  return r
}
const rotuloDia = (iso: string) => { const d = diaBR(Date.parse(iso)); return `${SEMANA[semanaBR(d)]}, ${d.slice(8, 10)}/${d.slice(5, 7)}` }

// ---------- 3) o registro (WhatsApp e painel) ----------
export async function registraResultadoLigacao(ev: LigacaoAgenda, resultado: ResultadoLigacao, por: string,
  opc: { agora?: Date; retomar_em?: string | null; via?: 'whatsapp' | 'painel'; so_data?: boolean } = {}) {
  const agora = opc.agora || new Date()
  const { escola, ETAPA_FUNIL } = await import('./vendedora')
  const E = await escola()
  const fone = foneDaLigacao(ev.descricao)
  const lead = fone ? await E.achaLead(fone.slice(-8)).catch(() => null) : null
  if (!lead?.id) return { ok: false as const, erro: 'lead não encontrado' }
  const conf = await configuracao(await agenda())
  const vend = quemLigou(ev, conf)
  const { nome } = partesDoTitulo(ev.titulo)
  const q = lead.qualificacao || {}
  const rast = q.maia_rastreio || {}
  const antes = rast.ligacao_resultado || {}
  const reg = opc.so_data
    ? { ...antes, resultado: 'pensar', ...(opc.retomar_em ? { retomar_em: opc.retomar_em } : {}) }
    : { resultado, em: agora.toISOString(), por, ...(resultado === 'pensar' && opc.retomar_em ? { retomar_em: opc.retomar_em } : {}) }
  const etapaAntes = q.maia_etapa || 'novo'
  const etapa = opc.so_data ? etapaAntes
    : resultado === 'fechou' ? (etapaAntes === 'ganho' ? 'ganho' : 'proposta')
    : resultado === 'nao_quer' ? 'perdido' : etapaAntes
  const novo = {
    ...q, maia_etapa: etapa,
    ...(resultado === 'nao_quer' && !opc.so_data ? { maia_motivo_perda: 'não quis na ligação' } : {}),
    maia_rastreio: { ...rast, ligacao_resultado: reg },
  }
  await E.atualizaLead(lead.id, { qualificacao: novo })
  const via = opc.via === 'painel' ? 'pelo painel' : 'pelo WhatsApp da Maia'
  const quando = horaDaLigacao(ev.inicio, agora)
  const txt = opc.so_data
    ? `Ligação com o ${vend.nome} (${quando}): vai pensar, ${opc.retomar_em ? 'retomar em ' + rotuloDia(opc.retomar_em) : 'sem data pra retomar'} (${por}, ${via}).`
    : `Ligação com o ${vend.nome} (${quando}): ${RESULTADO_TXT[resultado]}${resultado === 'pensar' && opc.retomar_em ? ', retomar em ' + rotuloDia(opc.retomar_em) : ''}. Registrado por ${por} ${via}.${resultado === 'fechou' ? ' Vai pra Proposta; vira Ganho quando o pagamento da reserva cair.' : resultado === 'nao_quer' ? ' Perdido: não quis na ligação.' : ''}`
  await E.andamento(lead.id, txt, etapa !== etapaAntes ? ETAPA_FUNIL[etapa] || null : null).catch(() => null)
  // a marca da pergunta (pra rotina não perguntar mais e o webhook saber se espera a data)
  const { oitoDb: db } = await import('@/lib/oito/db')
  const chave = chaveResultado(ev.id)
  const row: any = await db.um('estado', { chave }).catch(() => null)
  const aguarda = resultado === 'pensar' && !opc.so_data && !opc.retomar_em && opc.via !== 'painel'
  const valor = { ...(row?.valor || { em: agora.toISOString(), evento_id: ev.id, lead_id: lead.id, fone, vendedor: vend.nome, vendedor_id: vend.id, para8: fim8(destinoDoAviso(vend)), wamids: [] }),
    etapa: aguarda ? 'aguarda_data' : 'feito', resultado, por, ...(aguarda ? { aguarda_em: agora.toISOString() } : {}) }
  if (row) await db.atualiza('estado', { chave }, { valor }).catch(() => null)
  else await db.insere('estado', { chave, valor }).catch(() => null)
  if (resultado === 'pensar' && opc.retomar_em) await guardaRetomada({ evento_id: ev.id, lead_id: lead.id, fone, nome, titulo: ev.titulo, descricao: ev.descricao, retomar_em: opc.retomar_em, inicio: ev.inicio }).catch(() => null)
  let remarcar: { ok: boolean; motivo?: string; texto?: string } | undefined
  if (resultado === 'nao_atendeu' && !opc.so_data) {
    remarcar = await chamaPraRemarcar(ev, lead, vend, agora).catch((e: any) => ({ ok: false, motivo: String(e?.message || e) }))
    await E.andamento(lead.id, remarcar.ok ? `A Maia chamou no WhatsApp pra remarcar a ligação: "${remarcar.texto}"` : `A Maia não chamou pra remarcar (${remarcar.motivo}).`, null).catch(() => null)
  }
  return { ok: true as const, lead_id: lead.id, etapa, registro: reg, remarcar }
}

// não atendeu: a Maia chama o lead no número dela com 2 horários livres (do time, no #MAIA2027). Só com a janela de 24 h aberta
// (texto livre; fora dela a Meta recusa): fechada, não manda e quem responde avisa o vendedor. Quando o lead responder, a
// vendedora segue (no #MAIA2027 e na lotérica o pedido dela já diz "a ligação marcada já passou: ofereça outro horário").
export async function chamaPraRemarcar(ev: LigacaoAgenda, lead: any, vend: Vendedor, agora = new Date()) {
  const fone = foneDaLigacao(ev.descricao)
  if (!fone) return { ok: false, motivo: 'sem telefone' }
  const m27 = ehMaia2027Desc(ev.descricao), lot = ehLotericaDesc(ev.descricao)
  const livres = await horariosLivres(agora, m27 ? { escala: true, duracao_min: 20 } : {})
  if (!livres.length) return { ok: false, motivo: 'sem horário livre na agenda' }
  const h1 = livres[0]
  const h2 = livres.find(h => diaBR(Date.parse(h.inicio)) !== diaBR(Date.parse(h1.inicio)) || h.periodo !== h1.periodo) || livres[1]
  const com = (h: Horario) => m27 && h.vendedor && h.vendedor.id !== vend.id ? ` com o ${h.vendedor.nome}` : ''
  const primeiro = String(lead?.nome || partesDoTitulo(ev.titulo).nome || '').trim().split(/\s+/)[0]
  const ops = `${h1.rotulo}${com(h1)}${h2 ? ' ou ' + h2.rotulo + com(h2) : ''}`
  const texto = lot
    ? `Oi${primeiro ? ', ' + primeiro : ''}! O ${vend.nome} tentou te ligar e não conseguiu falar com você. Vamos remarcar? Tenho ${ops} (horário de Brasília). Qual fica melhor?`
    : `Oi${primeiro ? ', ' + primeiro : ''}! O ${vend.nome} tentou te ligar e não conseguiu falar contigo. Vamos remarcar? Tenho ${ops}. Qual fica melhor pra ti?`
  const { enviaTexto, conversaDe, janelaAberta, registraSaida, ehSimulado } = await import('@/lib/oito/wa')
  if (process.env.OITO_LOCAL === '1' && !ehSimulado(fone)) { console.log(`[remarcar ${fone}] ${texto}`); return { ok: true, simulado: true, texto } }
  const cv: any = await conversaDe(fone).catch(() => null)
  if (!cv || !janelaAberta(cv)) return { ok: false, motivo: 'janela fechada' }
  const r = await enviaTexto(fone, texto)
  await registraSaida(cv, 'ia', texto, r).catch(() => null)
  return { ok: !!r?.ok, texto, ...(r?.ok ? {} : { motivo: String(r?.erro || 'a Meta recusou') }) }
}

// ---------- "vai pensar" com data: no dia, de manhã, lembra o vendedor da vez ----------
// Não existe retomada por data marcada na vendedora (a retomaVenda é 20 h / 3 dias / 6 dias desde a última mensagem dele):
// aqui a lista fica em oito_estado 'retomadas_ligacao' e a rotina de hora em hora avisa o vendedor (e o Guto) no dia.
async function guardaRetomada(r: { evento_id: string; lead_id: string; fone: string; nome: string; titulo: string; descricao: string | null; retomar_em: string; inicio: string }) {
  const { oitoDb: db } = await import('@/lib/oito/db')
  const row: any = await db.um('estado', { chave: CHAVE_RETOMADAS }).catch(() => null)
  const lista = (row?.valor?.lista || []).filter((x: any) => x.evento_id !== r.evento_id)
  lista.push({ ...r, avisado_em: null })
  if (row) await db.atualiza('estado', { chave: CHAVE_RETOMADAS }, { valor: { lista } })
  else await db.insere('estado', { chave: CHAVE_RETOMADAS, valor: { lista } })
}
export async function lembraRetomadas(agora = new Date()) {
  const { oitoDb: db } = await import('@/lib/oito/db')
  const row: any = await db.um('estado', { chave: CHAVE_RETOMADAS }).catch(() => null)
  const lista: any[] = row?.valor?.lista || []
  if (!lista.length) return 0
  const conf = await configuracao(await agenda())
  let n = 0
  for (const r of lista) {
    if (r.avisado_em || Date.parse(r.retomar_em) > agora.getTime()) continue
    const v = ehMaia2027Desc(r.descricao) ? vendedorDoDia(diaBR(agora.getTime()), conf) : RICK
    const { empresa } = partesDoTitulo(r.titulo)
    const texto = `Hoje é dia de retomar com ${r.nome}${empresa ? ' (' + empresa + ')' : ''}: na ligação de ${horaDaLigacao(r.inicio, agora)} ficou de pensar. Telefone: ${r.fone}.`
    await avisoProVendedor(v, `retomar com ${r.nome}`, texto).catch(() => null)
    if (!(globalThis as any).__maiaAvisoVendedorFake) await avisaGutoMaia(`retomar com ${r.nome}`, `${texto} (com o ${v.nome})`).catch(() => null)
    r.avisado_em = agora.toISOString()
    n++
  }
  // guarda só os dos últimos 30 dias
  const corte = agora.getTime() - 30 * 24 * H
  await db.atualiza('estado', { chave: CHAVE_RETOMADAS }, { valor: { lista: lista.filter(x => !x.avisado_em || Date.parse(x.avisado_em) > corte) } }).catch(() => null)
  return n
}
