// Maia: a ANÁLISE DE 2 EM 2 DIAS e o RELATÓRIO DO MÊS pro dono (13/11). As contas e os textos estão em relatorios-conta.ts
// (puro, testado direto no node); aqui é a parte que lê o banco, grava e agenda.
//
// 1) Análise (curta, SEM IA): o que aconteceu com anúncios e vendas desde a última. Custo por conversa, quantos chegaram na
//    métrica secundária (contexto.trafego.metricas_secundarias), vendas, e UMA conclusão: segue / segura mais uns dias de teste /
//    sugiro mudar (com a pergunta se o dono topa). Vira peça 'relatorio' ("Análise ...") que a EQUIPE aprova (aprovacao.ts) e vai
//    pro WhatsApp do dono, igual ao resumo da semana (fora da janela de 24 h: fila + modelo maia_novidades, canal.ts). Sugestão de
//    mudar passa SEMPRE pela equipe, mesmo no negócio com "equipe aprova tudo" desligado.
// 2) Relatório do mês: no dia 1 o aviso ("amanhã separa uma horinha...", com o tom do mês) e no dia 2 o relatório: uma página
//    com cards (aberta pelo link do painel do dono: /maia/relatorio) e um resumo curto no WhatsApp com o link. Os números saem
//    do código; a IA (modelo forte, MAIA_MODELO_RELATORIO) só escreve as conclusões e passa pela trava: número que ela escrever e
//    não estiver nos dados derruba o texto dela e vale o texto sem IA. Custo anotado como uso_ia tipo 'relatorio_mes' (custo.ts).
// 3) Agenda (rotina.ts, de hora em hora): às 8h no fuso do negócio. Análise a cada 2 dias por negócio com anúncio (pula a
//    segunda, que já tem o resumo da semana, e os dias do aviso e do relatório); aviso e relatório no 1º dia que o negócio abre a
//    partir do dia 2 (o aviso no dia antes). Dias que abre: horario.ts (meta.atendimento.dias ou o horário escrito).
// 4) O dono pede pelo WhatsApp ("me manda a análise", "o relatório do mês"): ferramenta em dono.ts → pedidoDoDono. E vê no painel.
// Gravação sem mudar o banco: peças (maia_pecas) + eventos 'analise_2dias', 'relatorio_mes_aviso' e 'relatorio_mes' (os números
// do mês e as conclusões ficam no detalhe do evento: a página é montada na hora a partir dele).
import { maiaDb as db, maiaLocal } from './db'
import { numeros, vendasDe } from './funil'
import { anuncioDoLead } from './funil-anuncio'
import { siteDoAnuncio } from './meta'
import { tetoVerba } from './limites'
import { horaLocal, fusoDo, diasQueAbre } from './horario'
import { tokenPainel, basePublica } from './painel-dono'
import * as C from './relatorios-conta'

const DIA = 86400e3
const ABERTAS = ['novo', 'conversando', 'interessado', 'proposta']
const r2 = (n: number) => Math.round(n * 100) / 100
const deAnuncio = (l: any) => !!l.anuncio_ref || l.origem === 'anuncio'
const primeiro = (s: any) => String(s || '').split(' ')[0] || null
const dentro = (iso: any, de: string, ate: string) => !!iso && iso >= de && iso <= ate

// ─────────────────────────── leitura comum
type AdInfo = { nome: string; campanha_id: string | null; campanha: string | null; verba_dia: number | null; ativa: boolean; inicio: string | null; arquivo: string | null; site: boolean; premio: boolean }
async function infoDosAnuncios(neg: any): Promise<Map<string, AdInfo>> {
  const m = new Map<string, AdInfo>()
  for (const c of await db.lista('campanhas', { negocio_id: neg.id })) {
    const ids = (c.meta_ad_ids || []).map(String)
    for (let i = 0; i < ids.length; i++) {
      const p = c.peca_ids?.[i] ? await db.um('pecas', { id: c.peca_ids[i] }) : null
      m.set(ids[i], { nome: String(p?.titulo || p?.gancho || `anúncio ${ids[i]}`)   /* 15/12 (Guto: "os nomes estão diferentes no painel"): o nome é o título do tráfego, não a frase de abertura */, campanha_id: c.id, campanha: c.nome || null, verba_dia: c.verba_dia != null ? Number(c.verba_dia) : null, ativa: c.status === 'ativa', inicio: c.ativada_em || c.criado_em || null, arquivo: p?.arquivo_path || null, site: !!c.publico?.site, premio: !!c.publico?.premio_da_vez })
    }
  }
  return m
}

// gasto e conversas POR ANÚNCIO (a mesma leitura só-GET da Gestora: banco do tráfego, arquivo no modo local, Graph API).
// Sem conta de anúncio ou sem leitura: lista vazia (o total do negócio continua vindo de maia_metricas_dia)
async function linhasPorAnuncio(neg: any) {
  // 03/12 (vitrine.ts): a demonstração lê as linhas simuladas que o script gravou (nunca a Meta)
  if (neg?.contexto?.demo?.vitrine) return (await import('./vitrine')).linhasDaVitrine(neg)
  if (!neg?.meta?.ad_account_id) return []
  try { const { lerMeta } = await import('./gestora-crm'); return (await lerMeta(neg)).linhas } catch { return [] }
}

async function leadsComEventos(neg: any) {
  const leads = await db.lista('leads', { negocio_id: neg.id })
  const evs = await db.lista('lead_eventos', { negocio_id: neg.id })
  const porLead = new Map<string, any[]>()
  for (const e of evs) (porLead.get(e.lead_id) || porLead.set(e.lead_id, []).get(e.lead_id)!).push(e)
  return { leads, evs, porLead }
}

// os anúncios num período: contatos, secundária, vendas (do funil) e gasto/conversas (da Meta, quando vem por anúncio)
// 08/12 (Zart): o contato é do anúncio pelo referral da Meta OU pelo id do anúncio que veio do site (anuncioDoLead). No anúncio
// de SITE, `conversas` = os contatos que a Maia viu chegar dele (a Meta dá 0 conversas: a pessoa abre a página, não o WhatsApp).
// Vendas e receita = os eventos 'ganho' desses contatos (cada compra conta). vendas_7d protege da pausa (relatorios-conta.ts)
function anunciosDoPeriodo(o: { leads: any[]; porLead: Map<string, any[]>; info: Map<string, AdInfo>; linhas: any[]; sec: C.Secundaria; de: string; ate: string; evs?: any[]; agora?: number }): C.AnuncioNum[] {
  const { leads, porLead, info, linhas, sec, de, ate } = o
  const agora = o.agora ?? Date.now()
  const evs = o.evs || [...porLead.values()].flat()
  const diaDe = de.slice(0, 10), diaAte = ate.slice(0, 10)
  const origem = new Map<string, NonNullable<ReturnType<typeof anuncioDoLead>>>()
  for (const l of leads) { const a = anuncioDoLead(l, porLead.get(l.id) || []); if (a) origem.set(l.id, a) }
  const ids = new Set<string>([...origem.values()].map(a => a.id))
  for (const l of linhas) if (l.data >= diaDe && l.data <= diaAte && (l.gasto > 0 || l.conversas > 0)) ids.add(String(l.ad_id))
  for (const [id, x] of info) if (x.ativa) ids.add(id)
  const temMeta = linhas.length > 0
  // algum contato já veio do site com o id do anúncio? Sem isso, o anúncio de site não tem como ser julgado um a um
  const siteRastreia = [...origem.values()].some(a => a.pelo_site)
  const desde7 = new Date(agora - C.DIAS_VENDA_PROTEGE * DIA).toISOString()
  // 19/12: "no ar" = gastou nos últimos 2 dias (pela Meta). Sem leitura da Meta, vale a campanha ativa
  const dia2 = new Date(agora - 2 * DIA).toISOString().slice(0, 10)
  const out: C.AnuncioNum[] = []
  for (const id of ids) {
    const ls = leads.filter(l => origem.get(l.id)?.id === id)
    const lm = linhas.filter(l => String(l.ad_id) === id && l.data >= diaDe && l.data <= diaAte)
    const x = info.get(id)
    const primeiroDia = [...linhas.filter(l => String(l.ad_id) === id && l.gasto > 0).map(l => l.data + 'T12:00:00.000Z'), ...ls.map(l => origem.get(l.id)!.em)].sort()[0] || null
    const contatos = ls.filter(l => dentro(origem.get(l.id)!.em, de, ate)).length
    const secundaria = sec.etapa ? ls.filter(l => dentro(C.chegouEm(l, porLead.get(l.id) || [], sec.etapa), de, ate)).length : null
    const vendasAd = vendasDe(ls, evs)
    const ganhos = vendasAd.filter(v => dentro(v.em, de, ate))
    const nomeMeta = lm.find(l => l.ad_name)?.ad_name
    const site = !!x?.site || ls.some(l => origem.get(l.id)!.pelo_site) || id.startsWith('premio-da-vez:')
    const gasto = temMeta ? r2(lm.reduce((s, l) => s + (+l.gasto || 0), 0)) : null
    // anúncio de site: as conversas são as da Maia (nunca as da Meta). Os outros: a da Meta, ou os contatos quando é maior
    const conversas = site ? contatos : temMeta ? Math.max(lm.reduce((s, l) => s + (+l.conversas || 0), 0), contatos) : null
    const receita = r2(ganhos.reduce((s, v) => s + v.valor, 0))
    out.push({ id, nome: x?.nome || nomeMeta || (id === 'simulado' ? 'anúncio de teste' : `anúncio ${id}`), campanha_id: x?.campanha_id || null, campanha: x?.campanha || lm[0]?.campaign_name || null,
      verba_dia: x?.verba_dia ?? null, campanha_ativa: x ? x.ativa : true, inicio: x?.inicio || primeiroDia,
      // anúncio que não é de campanha da Maia (id solto, prêmio da vez) e não gastou nos 2 dias: não está no ar
      no_ar: (x ? x.ativa : true) && (!temMeta || (site && !!x) || linhas.some(l => String(l.ad_id) === id && l.data >= dia2 && (+l.gasto || 0) > 0)),
      gasto, conversas, contatos, secundaria, vendas: ganhos.length, receita, arquivo: x?.arquivo || null,
      site, sem_atribuicao: site && (!!x?.premio || (!siteRastreia && !ls.length)), vendas_7d: vendasAd.filter(v => v.em >= desde7 && v.em <= new Date(agora).toISOString()).length,
      custo_conversa: gasto != null && conversas ? r2(gasto / conversas) : null, custo_venda: gasto != null && ganhos.length ? r2(gasto / ganhos.length) : null })
  }
  // só o que teve movimento no período (ou está no ar)
  return out.filter(a => a.contatos || a.vendas || (a.gasto || 0) > 0 || (a.secundaria || 0) > 0 || info.get(a.id)?.ativa)
    .sort((a, b) => (b.vendas - a.vendas) || ((b.secundaria || 0) - (a.secundaria || 0)) || (b.contatos - a.contatos))
}

// ═══════════════════════════ 1) A ANÁLISE DE 2 EM 2 DIAS
export async function ultimaAnalise(negocio_id: string) {
  return (await db.lista('eventos', { negocio_id, tipo: 'analise_2dias' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0] || null
}

// o período: desde o fim da última análise (no mínimo 2 dias, no máximo 7)
export async function periodoDaAnalise(neg: any, agora = new Date()) {
  const ult = await ultimaAnalise(neg.id)
  const fim = agora.getTime()
  let ini = ult?.detalhe?.ate ? Date.parse(ult.detalhe.ate) : fim - 2 * DIA
  ini = Math.max(Math.min(ini, fim - 2 * DIA), fim - 7 * DIA)
  return { de: new Date(ini).toISOString(), ate: new Date(fim).toISOString() }
}

// 08/12: a AVALIAÇÃO DE CADA ANÚNCIO pelas conversas e vendas que ele trouxe (pro painel do dono usar, só leitura): por anúncio,
// gasto, conversas (no anúncio de site, as que a Maia viu chegar dele; nunca as da Meta), vendas, receita, custo por conversa,
// custo por venda, vendas dos últimos 7 dias, se leva pro site e se dá pra saber quem veio dele. Período de/ate em ISO (UTC)
export async function avaliaAnuncios(neg: any, de: string, ate: string, agora = new Date()): Promise<C.AnuncioNum[]> {
  const sec = C.secundariaDo(neg)
  const { leads, porLead, evs } = await leadsComEventos(neg)
  const info = await infoDosAnuncios(neg), linhas = await linhasPorAnuncio(neg)
  return C.nomesLimpos(anunciosDoPeriodo({ leads, porLead, info, linhas, sec, de, ate, evs, agora: agora.getTime() }), neg.nome)
}

export async function dadosDaAnalise(neg: any, de: string, ate: string, agora = new Date(), op: { semSazonal?: boolean } = {}) {
  const sec = C.secundariaDo(neg), ciclo = C.cicloDo(neg)
  const n = await numeros(neg.id, de, ate)
  const { leads, porLead, evs } = await leadsComEventos(neg)
  const info = await infoDosAnuncios(neg), linhas = await linhasPorAnuncio(neg)
  const contatos = leads.filter(l => deAnuncio(l) && dentro(l.criado_em, de, ate)).length
  const secundaria = sec.etapa ? leads.filter(l => deAnuncio(l) && dentro(C.chegouEm(l, porLead.get(l.id) || [], sec.etapa), de, ate)).length : null
  // a decisão olha os últimos 30 dias de cada anúncio (2 dias é pouco pra julgar), e o histórico de vendas de anúncio
  const de30 = new Date(agora.getTime() - 30 * DIA).toISOString()
  const anuncios = anunciosDoPeriodo({ leads, porLead, info, linhas, sec, de: de30, ate, evs, agora: agora.getTime() })
  // 08/12: cada compra de quem veio de anúncio conta (eventos 'ganho'), não só o lead na etapa ganho
  const vendas_historico = vendasDe(leads.filter(deAnuncio), evs).length
  // 13/11: a meta de CPA da implantação (ROI de quem já vendeu) e o teste semanal de produto novo (1 sugestão a cada 7 dias)
  const testes = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'analise_2dias' }, { ordem: 'criado_em', desc: true, limite: 10 }))
    .filter(e => (e.detalhe?.sugestoes || []).some((s: any) => s.tipo === 'testar'))
  const teste_semana = !testes.length || agora.getTime() - Date.parse(testes[0].criado_em) >= 6.5 * DIA
  const produto = typeof neg?.contexto?.ficha?.produto === 'string' ? neg.contexto.ficha.produto.slice(0, 80) : null
  const decisao = C.decide({ anuncios, vendas_historico, ciclo: ciclo.dias, teto: tetoVerba(neg), agora: agora.getTime(), secundaria: sec, cpa_meta: C.cpaDo(neg), teste_semana, produto, negocio: neg.nome })
  // 22/11 (estrategia.ts, MAIA_ESTRATEGIA_LIGADA=1): quando sugere mudar, a análise também consulta o calendário (sazonalidade.ts)
  // e diz a data que pesa agora, antes da pergunta "Topa testar assim?"
  let sazonal: { id: string; texto: string } | null = null
  if (!op.semSazonal && decisao.conclusao === 'mudar') {
    const E = await import('./estrategia')
    if (E.estrategiaLigada()) {
      sazonal = E.linhaSazonalDaAnalise(neg, horaLocal(agora, fusoDo(neg)).data)
      if (sazonal) decisao.texto = decisao.texto.includes(' Topa testar') ? decisao.texto.replace(' Topa testar', ` ${sazonal.texto}. Topa testar`) : `${decisao.texto} ${sazonal.texto}.`
    }
  }
  // 08/12: o negócio que anuncia pro SITE não tem "conversas iniciadas" na Meta: as conversas são os contatos que chegaram do anúncio
  const anunciaSite = !!siteDoAnuncio(neg) || [...info.values()].some(x => x.site)
  const d: C.DadosAnalise = { negocio: neg.nome, dono: primeiro(neg.dono_nome), de, ate, gasto: n.gasto, conversas: anunciaSite ? Math.max(contatos, n.conversas_meta || 0) : n.conversas_meta || contatos, contatos, secundaria, sec, vendas: n.ganhos, receita: n.receita, decisao, ciclo }
  return { ...d, anuncios, vendas_historico, sazonal }
}

export async function geraAnalise(neg: any, op: { agora?: Date; de?: string; ate?: string } = {}) {
  const agora = op.agora || new Date()
  const p = op.de && op.ate ? { de: op.de, ate: op.ate } : await periodoDaAnalise(neg, agora)
  const d = await dadosDaAnalise(neg, p.de, p.ate, agora)
  const texto = C.textoAnalise(d)
  // 13/11 (pedido do Guto): a análise vira uma IMAGEM (card 1080x1350 na cor do negócio) que a oficina monta (maia-oficina/analise.js,
  // tarefa 'relatorio'). A peça espera a imagem em 'gerando'; o texto completo fica na peça (painel) e a legenda curta no cta.
  // Sem oficina (MAIA_ANALISE_IMAGEM=0, ou ela não entregou em 2 h / errou 3 vezes): segue só com o texto, como antes
  const card = C.cardAnalise(d, d.anuncios)
  const comImagem = process.env.MAIA_ANALISE_IMAGEM !== '0'
  const peca = await db.insere('pecas', { negocio_id: neg.id, tipo: 'relatorio', status: comImagem ? 'gerando' : 'revisao_equipe', titulo: `${C.TITULO_ANALISE} ${p.de.slice(0, 10)} a ${p.ate.slice(0, 10)}`, texto, cta: C.legendaAnalise(d) })
  await db.evento('analise_2dias', neg.id, { peca_id: peca.id, de: p.de, ate: p.ate, conclusao: d.decisao.conclusao, julga_por: d.decisao.julga_por, sugestoes: d.decisao.sugestoes, em_teste: d.decisao.em_teste, sazonal: d.sazonal?.id || null,
    numeros: { gasto: d.gasto, conversas: d.conversas, contatos: d.contatos, secundaria: d.secundaria, vendas: d.vendas, receita: d.receita }, secundaria_nome: d.sec.nome, secundaria_padrao: d.sec.padrao })
  if (comImagem) {
    await db.insere('tarefas', { negocio_id: neg.id, tipo: 'relatorio', peca_id: peca.id, dados: { analise: card } })
    return { peca, dados: d, card }
  }
  await analisePronta(neg, peca, d.decisao.conclusao)
  return { peca, dados: d, card }
}

// a análise ficou pronta (com ou sem imagem): equipe aprova, ou vai direto quando o negócio não pede aprovação.
// "sugiro mudar" passa SEMPRE pela equipe (é verba e anúncio)
async function analisePronta(neg: any, peca: any, conclusao: string) {
  // 03/12 (vitrine.ts): na demonstração a equipe "aprova" na hora: a análise vai direto pro dono
  if (neg?.contexto?.demo?.vitrine) { const { equipeAprova } = await import('./aprovacao'); await equipeAprova(peca.id, 'vitrine (simulado)'); return }
  if (neg.aprovacao_equipe === false && conclusao !== 'mudar') { const { equipeAprova } = await import('./aprovacao'); await equipeAprova(peca.id, 'automatico'); return }
  const ev = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'analise_2dias' }, { ordem: 'criado_em', desc: true, limite: 20 })).find(e => e.detalhe?.peca_id === peca.id)
  const sug = (ev?.detalhe?.sugestoes || []).map((s: any) => s.texto)
  const { avisaEquipe } = await import('./canal')
  await avisaEquipe('análise dos anúncios pra aprovar', `${neg.nome}: ${conclusao === 'mudar' ? 'SUGESTÃO DE MUDANÇA: ' + sug.join('; ') : conclusao === 'segura' ? 'segura mais uns dias' : 'segue como está'}`.slice(0, 400), neg.id)
}

// a oficina devolveu a imagem da análise (ou o erro). Chamada por /api/maia/oficina no lugar do oficinaEntregou das peças
export async function analiseEntregue(tarefa: any, arquivo: { buf?: Buffer; caminho?: string; mime: string } | null, erro?: string) {
  const peca = await db.um('pecas', { id: tarefa.peca_id }), neg = await db.um('negocios', { id: tarefa.negocio_id })
  if (!peca || !neg) return
  if (erro || !arquivo) {
    const tent = (tarefa.tentativas || 0) + 1
    await db.atualiza('tarefas', { id: tarefa.id }, { status: tent >= 3 ? 'erro' : 'fila', tentativas: tent, resultado: { erro } })
    if (tent >= 3) await soltaSemImagem(neg, peca, 'a oficina não conseguiu fazer a imagem: ' + String(erro || '').slice(0, 120))
    return
  }
  const caminho = arquivo.caminho || await db.sobe(`${tarefa.negocio_id}/pecas/${tarefa.peca_id}-${Date.now()}.jpg`, arquivo.buf!, arquivo.mime || 'image/jpeg')
  await db.atualiza('tarefas', { id: tarefa.id }, { status: 'feito', resultado: { arquivo: caminho } })
  if (peca.status !== 'gerando') return   // já saiu sem imagem (atrasou demais): não muda o que a equipe já tem
  await db.atualiza('pecas', { id: peca.id }, { arquivo_path: caminho, status: 'revisao_equipe' })
  const ev = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'analise_2dias' }, { ordem: 'criado_em', desc: true, limite: 20 })).find(e => e.detalhe?.peca_id === peca.id)
  await analisePronta(neg, { ...peca, arquivo_path: caminho }, ev?.detalhe?.conclusao || 'mudar')
}
async function soltaSemImagem(neg: any, peca: any, motivo: string) {
  await db.atualiza('pecas', { id: peca.id }, { status: 'revisao_equipe' })
  const { avisaEquipe } = await import('./canal'); await avisaEquipe('análise sem imagem', `${neg.nome}: ${motivo}. Vai só com o texto.`, neg.id)
  const ev = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'analise_2dias' }, { ordem: 'criado_em', desc: true, limite: 20 })).find(e => e.detalhe?.peca_id === peca.id)
  await analisePronta(neg, peca, ev?.detalhe?.conclusao || 'mudar')
}
// a oficina não pegou a imagem em 2 h (desligada, caiu): a análise segue só com o texto (a rotina chama)
export async function analisesAtrasadas(agora = new Date()) {
  const feitas: string[] = []
  for (const p of await db.lista('pecas', { tipo: 'relatorio', status: 'gerando' })) {
    if (!ehAnalise(p) || agora.getTime() - Date.parse(p.criado_em) < 2 * 3600e3) continue
    const neg = await db.um('negocios', { id: p.negocio_id }); if (!neg) continue
    await soltaSemImagem(neg, p, 'a oficina não fez a imagem em 2 h'); feitas.push(p.id)
  }
  return feitas
}


// ═══════════════════════════ 2) O RELATÓRIO DO MÊS
// o mês no Brasil: do dia 1 às 00h até o último dia às 23h59 (o servidor é UTC: +3 h)
export function limitesDoMes(mes: string) {
  const [a, m] = mes.split('-').map(Number)
  const ini = Date.UTC(a, m - 1, 1, 3), fim = Date.UTC(m === 12 ? a + 1 : a, m === 12 ? 0 : m, 1, 3) - 1
  return { de: new Date(ini).toISOString(), ate: new Date(fim).toISOString() }
}
export const mesAnteriorDe = (agora: Date, fuso = 'America/Sao_Paulo') => { const h = horaLocal(agora, fuso).data; const [a, m] = h.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}` }

export async function dadosDoMes(neg: any, mes: string): Promise<C.DadosMes> {
  const { de, ate } = limitesDoMes(mes)
  const sec = C.secundariaDo(neg), ciclo = C.cicloDo(neg)
  // o gasto e as conversas da Meta pelo DIA do mês (numeros() pega o dia inteiro das pontas: o dia 1 do mês seguinte entraria)
  const todasMet = await db.lista('metricas_dia', { negocio_id: neg.id })
  const doMes = (mm: string) => { const ms = todasMet.filter(x => String(x.dia).slice(0, 7) === mm); return { ms, gasto: r2(ms.reduce((s, x) => s + (Number(x.gasto) || 0), 0)), conversas: ms.reduce((s, x) => s + (Number(x.conversas_iniciadas) || 0), 0) } }
  const metM = doMes(mes)
  const n = { ...(await numeros(neg.id, de, ate)), gasto: metM.gasto, conversas_meta: metM.conversas }
  const { leads, porLead } = await leadsComEventos(neg)
  const info = await infoDosAnuncios(neg), linhas = await linhasPorAnuncio(neg)

  // WhatsApp: conversas com mensagem do cliente no mês, a Maia atendendo, a 1ª resposta
  const convs = (await db.lista('conversas', { negocio_id: neg.id })).filter(c => c.canal === 'cliente')
  const doCliente = new Set(convs.map(c => c.id))
  const msgs = (await db.lista('msgs', { negocio_id: neg.id }, { ordem: 'criado_em' })).filter(m => doCliente.has(m.conversa_id))
  const noMes = msgs.filter(m => dentro(m.criado_em, de, ate))
  const conversas = new Set(noMes.filter(m => m.autor === 'cliente').map(m => m.conversa_id)).size
  const conversas_atendidas = new Set(noMes.filter(m => m.autor === 'maia').map(m => m.conversa_id)).size
  const porCv = new Map<string, any[]>()
  for (const m of msgs) (porCv.get(m.conversa_id) || porCv.set(m.conversa_id, []).get(m.conversa_id)!).push(m)
  const tempos: number[] = []
  for (const [, ms] of porCv) {
    const pri = ms.find(m => m.autor === 'cliente')
    if (!pri || !dentro(pri.criado_em, de, ate)) continue
    const resp = ms.find(m => m.criado_em >= pri.criado_em && m.autor !== 'cliente')
    if (resp) tempos.push((Date.parse(resp.criado_em) - Date.parse(pri.criado_em)) / 60e3)
  }
  // a IA passou pro time (modo humano pela Maia ou pelo sistema) e o que o time fez depois
  const passagens = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'modo_humano' })).filter(e => dentro(e.criado_em, de, ate) && ['maia', 'sistema'].includes(String(e.detalhe?.por || 'maia')))
  const motivos: Record<string, number> = {}
  let reclamacoes = 0, respondidas = 0, paradas = 0, vendasDepois = 0
  const tResp: number[] = []
  const agoraMs = Date.now()
  for (const e of passagens) {
    const mot = String(e.detalhe?.motivo || 'sem motivo').trim().replace(/[.!\s]+$/, '').slice(0, 80) || 'sem motivo'
    motivos[mot] = (motivos[mot] || 0) + 1
    if (/reclama/i.test(mot)) reclamacoes++
    const ms = porCv.get(e.detalhe?.conversa_id) || []
    const resp = ms.find(m => m.criado_em > e.criado_em && m.autor !== 'cliente')
    if (resp) { respondidas++; tResp.push((Date.parse(resp.criado_em) - Date.parse(e.criado_em)) / 60e3) }
    const ult = ms[ms.length - 1]
    // parou com o time: ninguém respondeu, ou a última mensagem é do cliente e ficou mais de 24 h sem resposta
    if (!resp || (ult?.autor === 'cliente' && agoraMs - Date.parse(ult.criado_em) > DIA && ult.criado_em > e.criado_em)) paradas++
    const cv = convs.find(c => c.id === e.detalhe?.conversa_id)
    const l = cv?.lead_id ? leads.find(x => x.id === cv.lead_id) : null
    if (l?.ganho_em && l.ganho_em > e.criado_em) vendasDepois++
  }
  const ordena = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]) as [string, number][]

  // tráfego: o total da conta (maia_metricas_dia) + por anúncio
  const anuncios = anunciosDoPeriodo({ leads, porLead, info, linhas, sec, de, ate }).map(a => ({ ...a, qualificado: a.vendas > 0 || (a.secundaria || 0) > 0, custo_conversa: a.gasto != null && a.conversas ? r2(a.gasto / a.conversas) : null }))
  const diasGasto = metM.ms.filter(m => Number(m.gasto) > 0).length
  const contatosAnuncio = leads.filter(l => deAnuncio(l) && dentro(l.criado_em, de, ate))
  const vendasAnuncio = leads.filter(l => deAnuncio(l) && dentro(l.ganho_em, de, ate))
  // 08/12: anúncio de site não tem "conversas iniciadas" na Meta: valem os contatos que chegaram do anúncio
  const conversasMes = siteDoAnuncio(neg) || [...info.values()].some(x => x.site) ? Math.max(contatosAnuncio.length, n.conversas_meta || 0) : n.conversas_meta || contatosAnuncio.length
  const mexidas: { dia: string; texto: string }[] = []
  for (const e of await db.lista('eventos', { negocio_id: neg.id, tipo: 'campanha_pausada' })) if (dentro(e.criado_em, de, ate)) { const c = await db.um('campanhas', { id: e.detalhe?.campanha }); mexidas.push({ dia: e.criado_em, texto: `pausada a campanha "${c?.nome || 'sem nome'}"` }) }
  for (const c of await db.lista('campanhas', { negocio_id: neg.id })) if (dentro(c.ativada_em, de, ate)) mexidas.push({ dia: c.ativada_em, texto: `ligada a campanha "${c.nome || 'sem nome'}" (${C.R$(Number(c.verba_dia) || 0)} por dia)` })
  for (const e of await db.lista('eventos', { negocio_id: neg.id, tipo: 'analise_2dias' })) if (dentro(e.criado_em, de, ate)) for (const s of e.detalhe?.sugestoes || []) mexidas.push({ dia: e.criado_em, texto: `a Maia sugeriu ${s.texto}` })
  mexidas.sort((a, b) => (a.dia < b.dia ? -1 : 1))

  // orgânico: os posts publicados no mês, com o último retrato dos resultados (social.ts)
  const posts = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'social_post' })).filter(p => p.detalhe?.status === 'publicado' && dentro(p.detalhe?.publicado_em, de, ate))
  const pecas = await db.lista('pecas', { negocio_id: neg.id })
  const listaPosts = posts.map(p => {
    const ig = p.detalhe.resultado?.ig || {}, fb = p.detalhe.resultado?.fb || {}
    const pc = pecas.find(x => x.id === p.detalhe.peca_id)
    return { dia: p.detalhe.publicado_em, tipo: String(p.detalhe.tipo || 'post'), tema: p.detalhe.tema || null, legenda: String(pc?.texto || pc?.gancho || ''),
      alcance: (ig.reach || 0) + (fb.post_total_media_view_unique || 0), interacoes: (ig.total_interactions || 0) + (fb.reacoes || fb.post_reactions_by_type_total || 0) + (fb.comentarios || 0) + (fb.compartilhamentos || 0),
      views: (ig.views || 0) + (fb.post_media_view || 0), salvos: ig.saved || 0, midia: (p.detalhe.midias || [])[0] || (pc?.arquivo_path ? { caminho: pc.arquivo_path } : null) }
  }).sort((a, b) => (a.dia < b.dia ? -1 : 1))
  const alcanceTot = listaPosts.reduce((s, p) => s + p.alcance, 0)
  // o que estimular / tirar: por tema (ou tipo), com 2+ posts no grupo; o melhor e o pior pelo alcance médio
  const grupos: Record<string, { n: number; alc: number }> = {}
  for (const p of listaPosts) { const k = p.tema ? `posts sobre ${p.tema}` : `${p.tipo}`; const g = grupos[k] ||= { n: 0, alc: 0 }; g.n++; g.alc += p.alcance }
  const gs = Object.entries(grupos).filter(([, g]) => g.n >= 2).map(([k, g]) => ({ k, media: g.alc / g.n })).sort((a, b) => b.media - a.media)
  const mediaGeral = listaPosts.length ? alcanceTot / listaPosts.length : 0
  const estimular = gs[0] && gs[0].media >= mediaGeral ? `${gs[0].k} (${Math.round(gs[0].media)} de alcance médio)` : (listaPosts.length ? (() => { const b = [...listaPosts].sort((x, y) => y.alcance - x.alcance)[0]; return b.tema ? `posts sobre ${b.tema}` : `${b.tipo}` })() : null)
  const pior = gs.length > 1 ? gs[gs.length - 1] : null
  const tirar = pior && pior.media < mediaGeral * 0.6 ? `${pior.k} (${Math.round(pior.media)} de alcance médio, abaixo da média de ${Math.round(mediaGeral)})` : null
  const { socialLigado } = await import('./social').catch(() => ({ socialLigado: () => false }))

  // criação: as peças do mês (anúncios e posts; relatório não conta)
  const criadas = pecas.filter(p => dentro(p.criado_em, de, ate) && !['relatorio', 'texto'].includes(p.tipo))
  const porTipo: Record<string, number> = {}
  for (const p of criadas) porTipo[p.tipo] = (porTipo[p.tipo] || 0) + 1

  // o mês anterior (pra comparar e dar o tom)
  const [a, m] = mes.split('-').map(Number), mesAnt = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
  const la = limitesDoMes(mesAnt), metA = doMes(mesAnt), nAnt = { ...(await numeros(neg.id, la.de, la.ate)), gasto: metA.gasto, conversas_meta: metA.conversas }
  const anterior = nAnt.ganhos || nAnt.gasto || nAnt.leads_novos ? { vendas: nAnt.ganhos, receita: nAnt.receita, gasto: nAnt.gasto, conversas: nAnt.conversas_meta } : null

  return {
    negocio: neg.nome, dono: primeiro(neg.dono_nome), mes, de, ate, teto: tetoVerba(neg), sec, ciclo,
    whatsapp: { conversas, contatos_novos: n.leads_novos, ganhos: n.ganhos, receita: n.receita, perdas: n.perdidos, motivos: ordena(n.motivos_perda || {}),
      passadas: passagens.length, passadas_motivos: ordena(motivos), reclamacoes,
      time: { passadas: passagens.length, respondidas, tempo_medio_min: tResp.length ? Math.round(tResp.reduce((s, x) => s + x, 0) / tResp.length) : null, sem_resposta: passagens.length - respondidas, paradas, vendas_depois: vendasDepois },
      primeira_resposta_min: tempos.length ? Math.round(tempos.reduce((s, x) => s + x, 0) / tempos.length * 10) / 10 : null, conversas_atendidas },
    trafego: { gasto: n.gasto, conversas: conversasMes, custo_conversa: C.custoPorConversa(n.gasto, conversasMes), contatos_anuncio: contatosAnuncio.length,
      secundaria: sec.etapa ? contatosAnuncio.concat(leads.filter(l => deAnuncio(l) && !dentro(l.criado_em, de, ate))).filter(l => dentro(C.chegouEm(l, porLead.get(l.id) || [], sec.etapa), de, ate)).length : null,
      vendas: vendasAnuncio.length, receita: r2(vendasAnuncio.reduce((s, l) => s + (Number(l.valor) || 0), 0)),
      dias_com_gasto: diasGasto, verba_media_dia: diasGasto ? r2(n.gasto / diasGasto) : null, retorno: n.gasto ? r2(n.receita / n.gasto) : null, anuncios, mexidas },
    organico: { posts: listaPosts, estimular, tirar, total: listaPosts.length, alcance: alcanceTot, social_ligado: socialLigado(),
      contatos: leads.filter(l => ['instagram', 'facebook', 'organico'].includes(l.origem) && dentro(l.criado_em, de, ate)).length },
    criacao: { criadas: criadas.length, aprovadas: criadas.filter(p => p.aprovado_dono_em).length, no_ar: criadas.filter(p => p.status === 'no_ar').length, por_tipo: porTipo },
    anterior,
    // 13/11 (mais visual): a marca, as semanas (gráficos) e os campeões do mês
    marca: { primaria: neg.marca?.cores?.primaria || neg.marca?.cor_primaria || null, secundaria: neg.marca?.cores?.secundaria || neg.marca?.cor_secundaria || null, logo: neg.marca?.logo_path || null },
    semanas: C.semanasDoMes(mes).map(w => {
      const naSemana = (iso: any) => dentro(iso, de, ate) && C.diaBRdoMes(iso) >= w.de && C.diaBRdoMes(iso) <= w.ate
      const ms = metM.ms.filter(x => Number(String(x.dia).slice(8, 10)) >= w.de && Number(String(x.dia).slice(8, 10)) <= w.ate)
      const convMeta = ms.reduce((s, x) => s + (Number(x.conversas_iniciadas) || 0), 0)
      const convCli = [...porCv.values()].filter(m => { const pri = m.find(x => x.autor === 'cliente'); return pri && naSemana(pri.criado_em) }).length
      return { rotulo: w.rotulo, conversas: metM.conversas ? convMeta : convCli, vendas: leads.filter(l => naSemana(l.ganho_em)).length, investido: r2(ms.reduce((s, x) => s + (Number(x.gasto) || 0), 0)) }
    }),
    campeao_anuncio: (() => {
      const q = anuncios.filter(a => a.qualificado).sort((a, b) => (b.vendas - a.vendas) || ((b.secundaria || 0) - (a.secundaria || 0)) || (b.contatos - a.contatos))[0]
      if (!q) return null
      return { id: q.id, nome: q.nome, arquivo: q.arquivo || null, thumb: (linhas.find(l => String(l.ad_id) === q.id && (l as any).thumbnail_url) as any)?.thumbnail_url || null,
        motivo: [q.vendas ? `${q.vendas} ${q.vendas === 1 ? 'venda' : 'vendas'}${q.receita ? ' (' + C.R$(q.receita) + ')' : ''}` : '', q.secundaria ? `${q.secundaria} chegaram em "${sec.nome}"` : '', `${q.contatos} contatos`, q.custo_conversa != null ? `conversa a ${C.R$(q.custo_conversa)}` : ''].filter(Boolean).join(', ') }
    })(),
    campeao_post: (() => { const b = [...listaPosts].sort((x, y) => (y.alcance - x.alcance) || (y.views - x.views))[0]; return b ? { dia: b.dia, tipo: b.tipo, tema: b.tema, legenda: b.legenda, alcance: b.alcance, views: b.views, interacoes: b.interacoes, midia: b.midia || null } : null })(),
  }
}

// as imagens da página (logo, anúncio campeão, post campeão): link assinado, ou embutidas (o exemplo em arquivo e a prévia)
const ehVideo = (s: any) => /\.(mp4|mov|webm)(\?|$)/i.test(String(s || ''))
export async function imagensDoRelatorio(d: C.DadosMes, embutir = false) {
  const um = async (caminho: string | null | undefined, url?: string | null): Promise<C.ImagemRel> => {
    try {
      if (url && /^https?:\/\//.test(url)) return { src: url, video: ehVideo(url) }
      if (!caminho) return null
      if (ehVideo(caminho)) return embutir ? null : { src: (await db.link(caminho, 60 * 60 * 24 * 7))!, video: true }
      if (embutir) { const buf = await db.baixa(caminho); return { src: `data:${/\.png$/i.test(caminho) ? 'image/png' : /\.webp$/i.test(caminho) ? 'image/webp' : 'image/jpeg'};base64,${buf.toString('base64')}` } }
      return { src: (await db.link(caminho, 60 * 60 * 24 * 7))! }
    } catch { return null }
  }
  return {
    logo: (await um(d.marca?.logo))?.src || null,
    anuncio: await um(d.campeao_anuncio?.arquivo, d.campeao_anuncio?.thumb),
    post: await um(d.campeao_post?.midia?.caminho, d.campeao_post?.midia?.url),
  }
}

// as conclusões: com IA (modelo forte) quando dá, senão as montadas; a trava dos números vale campo a campo
const usaIA = () => !!process.env.ANTHROPIC_API_KEY && process.env.MAIA_RELATORIO_IA !== '0' && (!maiaLocal() || process.env.MAIA_RELATORIO_IA === '1')
export async function conclusoesDoMes(neg: any, d: C.DadosMes, ia = usaIA()): Promise<C.Conclusoes> {
  const base = C.conclusoesSemIA(d)
  if (!ia) return base
  try {
    const { emJson, JEITO } = await import('./ia')
    const proj = C.projecao(d)
    const r = await emJson<any>(`${JEITO}\nAgora tu és a analista de resultados do negócio e escreve as conclusões do relatório do mês pro dono ler numa página. Frases curtas e diretas, no "tu". USA SÓ OS NÚMEROS QUE VIERAM (copiados igual); não calcula número novo, não promete venda. Sem emoji.`,
      `NEGÓCIO: ${neg.nome} (${neg.nicho || ''}, ${neg.cidade || ''})
NÚMEROS DO MÊS (calculados pelo sistema): ${JSON.stringify({ ...d, organico: { ...d.organico, posts: d.organico.posts.slice(0, 20) } }).slice(0, 14000)}
PROJEÇÃO (calculada): ${JSON.stringify(proj)}
RASCUNHO SEM IA (melhora o jeito de dizer, sem mudar os números): ${JSON.stringify(base)}
Devolve {"resumo":"2 a 3 frases: o mês e o que mais importa","atendimento":"onde a IA precisou de ajuda","time":"onde o time pode melhorar","trafego":"o que funcionou e o que não nos anúncios","organico":"o que estimular e o que tirar","proximo_mes":["até 4 ações concretas"]}`,
      [], { modelo: process.env.MAIA_MODELO_RELATORIO || 'claude-opus-5-5', uso: { tipo: 'relatorio_mes', negocio_id: neg.id } })
    const dadosTodos = { d, proj, base }
    const ok = (k: keyof C.Conclusoes) => typeof r?.[k] === 'string' && r[k].trim() && C.iaSoComNumerosDados(r[k], dadosTodos)
    const out: C.Conclusoes = { ...base, por_ia: true }
    let trocou = 0
    for (const k of ['resumo', 'atendimento', 'time', 'trafego', 'organico'] as const) if (ok(k)) { (out as any)[k] = String(r[k]).trim(); trocou++ }
    if (Array.isArray(r?.proximo_mes)) { const p = r.proximo_mes.map(String).filter((x: string) => x.trim() && C.iaSoComNumerosDados(x, dadosTodos)).slice(0, 4); if (p.length) { out.proximo_mes = p; trocou++ } }
    out.por_ia = trocou > 0
    return out
  } catch (e: any) {
    const { avisaEquipe } = await import('./canal')
    await avisaEquipe('relatório do mês sem IA', `${neg.nome}: a IA não respondeu (${String(e?.message || e).slice(0, 120)}); foi com as conclusões montadas`, neg.id)
    return base
  }
}

export async function geraAvisoMes(neg: any, mes: string) {
  const ja = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'relatorio_mes_aviso' })).find(e => e.detalhe?.mes === mes)
  if (ja) return { pulou: 'aviso já feito', peca_id: ja.detalhe.peca_id }
  const d = await dadosDoMes(neg, mes)
  const tom = C.tomDoMes(d)
  const texto = C.textoAviso(d, tom)
  const peca = await db.insere('pecas', { negocio_id: neg.id, tipo: 'texto', status: 'revisao_equipe', titulo: `Aviso do relatório ${mes}`, texto })
  await db.evento('relatorio_mes_aviso', neg.id, { mes, peca_id: peca.id, tom })
  if (neg.aprovacao_equipe === false) { const { equipeAprova } = await import('./aprovacao'); await equipeAprova(peca.id, 'automatico') }
  else { const { avisaEquipe } = await import('./canal'); await avisaEquipe('aviso do relatório do mês pra aprovar', `${neg.nome}: ${tom === 'boas' ? 'boas notícias' : 'precisamos olhar juntos'}`, neg.id) }
  return { peca, tom, texto }
}

export async function geraRelatorioMes(neg: any, mes: string, op: { forcar?: boolean; ia?: boolean } = {}) {
  const ja = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'relatorio_mes' })).find(e => e.detalhe?.mes === mes)
  if (ja && !op.forcar) return { pulou: 'relatório já feito', peca_id: ja.detalhe.peca_id }
  const d = await dadosDoMes(neg, mes)
  const c = await conclusoesDoMes(neg, d, op.ia)
  const texto = C.textoRelatorioWhats(d, c)
  // 02/12 (Guto): o dono recebe o ENCARTE (imagem) com a legenda curta; o texto longo fica guardado (página e conferência da equipe)
  let arquivo_path: string | null = null, cta: string | null = null
  try {
    const E = await import('./relatorio-encarte')
    const png = await E.encarteDoMes(d, c)
    arquivo_path = `${neg.id}/relatorios/mes-${mes}-${Date.now().toString(36)}.png`
    await db.sobe(arquivo_path, png, 'image/png')
    cta = E.legendaDoEncarte(d)
  } catch (e: any) { console.error('relatório do mês: encarte não saiu, vai o texto', String(e?.message || e).slice(0, 200)); arquivo_path = null; cta = null }
  const peca = await db.insere('pecas', { negocio_id: neg.id, tipo: 'relatorio', status: 'revisao_equipe', titulo: `${C.TITULO_MES} ${mes}`, texto, ...(arquivo_path ? { arquivo_path, cta } : {}) })
  await db.evento('relatorio_mes', neg.id, { mes, peca_id: peca.id, dados: d, conclusoes: c, tom: C.tomDoMes(d) })
  // o relatório do mês passa sempre pela equipe quando tem texto da IA; sem IA, segue a regra do negócio
  if (neg.aprovacao_equipe === false && !c.por_ia) { const { equipeAprova } = await import('./aprovacao'); await equipeAprova(peca.id, 'automatico') }
  else { const { avisaEquipe } = await import('./canal'); await avisaEquipe('relatório do mês pra aprovar', `${neg.nome}: ${C.nomeDoMes(mes)}, ${d.whatsapp.ganhos} venda(s), ${C.R$(d.whatsapp.receita)}`, neg.id) }
  return { peca, dados: d, conclusoes: c, html: C.htmlRelatorio(d, c, { gerado_em: new Date().toISOString(), imagens: await imagensDoRelatorio(d, true) }) }
}

// o link da página do relatório (o mesmo token do painel do dono: abre o painel e o relatório)
export function linkRelatorio(neg: any, peca_id: string) {
  return `${basePublica()}/maia/relatorio?t=${tokenPainel(neg)}&id=${encodeURIComponent(peca_id)}`
}
export const ehRelatorioMes = (p: any) => p?.tipo === 'relatorio' && String(p.titulo || '').startsWith(C.TITULO_MES)
export const ehAnalise = (p: any) => p?.tipo === 'relatorio' && String(p.titulo || '').startsWith(C.TITULO_ANALISE)

// a página do relatório pro painel do dono: só do negócio do token e só o que já foi pro dono (a equipe aprovou)
export async function paginaDoRelatorio(neg: any, peca_id: string, op: { painel?: string | null } = {}) {
  const p = await db.um('pecas', { id: peca_id, negocio_id: neg.id })
  if (!p || !ehRelatorioMes(p) || p.status !== 'aprovada') return null
  const ev = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'relatorio_mes' }, { ordem: 'criado_em', desc: true })).find(e => e.detalhe?.peca_id === p.id)
  if (!ev?.detalhe?.dados) return null
  return C.htmlRelatorio(ev.detalhe.dados, ev.detalhe.conclusoes || C.conclusoesSemIA(ev.detalhe.dados), { gerado_em: ev.criado_em, painel: op.painel ?? '/maia/painel', imagens: await imagensDoRelatorio(ev.detalhe.dados) })
}

// ═══════════════════════════ o painel do dono e o pedido pelo WhatsApp
export async function analisesEnviadas(negocio_id: string, limite = 6) {
  const ps = await db.lista('pecas', { negocio_id, tipo: 'relatorio' }, { ordem: 'criado_em', desc: true })
  // 13/11: com a imagem (o card), quando a oficina fez
  return Promise.all(ps.filter(p => ehAnalise(p) && p.status === 'aprovada' && p.enviado_dono_em).slice(0, limite).map(async p => ({ id: p.id, titulo: p.titulo, texto: p.texto, legenda: p.cta || null, imagem: p.arquivo_path ? await db.link(p.arquivo_path, 60 * 60 * 24) : null, enviado_em: p.enviado_dono_em })))
}
export async function relatoriosEnviados(negocio_id: string, limite = 12) {
  const ps = await db.lista('pecas', { negocio_id, tipo: 'relatorio' }, { ordem: 'criado_em', desc: true })
  return ps.filter(p => ehRelatorioMes(p) && p.status === 'aprovada' && p.enviado_dono_em).slice(0, limite)
    .map(p => ({ id: p.id, mes: String(p.titulo).slice(C.TITULO_MES.length).trim(), nome: C.nomeDoMes(String(p.titulo).slice(C.TITULO_MES.length).trim()), texto: p.texto, enviado_em: p.enviado_dono_em }))
}

// o dono pediu pelo WhatsApp. Devolve o que a Maia responde (a IA da conversa repassa do jeito dela)
export async function pedidoDoDono(neg: any, qual: 'analise' | 'relatorio_mes', agora = new Date()) {
  if (qual === 'relatorio_mes') {
    const [ult] = await relatoriosEnviados(neg.id, 1)
    if (ult) return { ok: true, mes: ult.nome, link: linkRelatorio(neg, ult.id), resumo: ult.texto, obs: 'manda o link inteiro, sem mudar nada (é pessoal)' }
    const mes = mesAnteriorDe(agora, fusoDo(neg))
    const esperando = (await db.lista('pecas', { negocio_id: neg.id, tipo: 'relatorio' })).find(p => ehRelatorioMes(p) && p.status === 'revisao_equipe')
    if (esperando) return { ok: true, obs: 'o relatório está com a equipe conferindo: chega pra ele assim que aprovarem' }
    const g: any = await geraRelatorioMes(neg, mes)
    return { ok: true, obs: g.pulou ? 'o relatório já foi feito e está com a equipe' : `fiz o relatório de ${C.nomeDoMes(mes)} agora: a equipe confere e chega pra ele em seguida` }
  }
  const [ult] = await analisesEnviadas(neg.id, 1)
  if (ult && agora.getTime() - Date.parse(ult.enviado_em) < 2 * DIA) return { ok: true, analise: ult.texto, obs: 'é a análise mais recente (menos de 2 dias): repassa o texto' }
  // os números de agora vão na hora (são do sistema); a conclusão sai depois que a equipe olha
  const p = await periodoDaAnalise(neg, agora)
  const d = await dadosDaAnalise(neg, p.de, p.ate, agora)
  const esperando = (await db.lista('pecas', { negocio_id: neg.id, tipo: 'relatorio' })).find(x => ehAnalise(x) && ['revisao_equipe', 'gerando'].includes(x.status))
  if (!esperando) await geraAnalise(neg, { agora })
  return { ok: true, numeros_agora: C.textoAnalise(d, false), obs: 'manda os números agora; a conclusão (seguir, segurar ou mudar) chega depois que a equipe conferir' }
}

// ═══════════════════════════ 3) A AGENDA (rotina.ts chama de hora em hora)
const HORA = 8
// o 1º dia a partir do dia 2 do mês em que o negócio abre (até o dia 8); sem saber os dias, o dia 2
export const diaDoRelatorio = (neg: any, ano: number, mes: number) => C.diaDoRelatorioCom(diasQueAbre(neg), ano, mes)

// quem recebe: os mesmos do resumo da semana (ativo, ou implantação que já atende), fora demonstração
async function negocios(agora: Date) { const { negociosDoResumo } = await import('./rotina'); return negociosDoResumo(new Date(agora.getTime() - 7 * DIA)) }

export async function rotinaRelatorios(op: { agora?: Date; forcar?: boolean } = {}) {
  const agora = op.agora || new Date()
  const feitos: any[] = []
  // 13/11: a análise que a oficina não transformou em imagem em 2 h segue só com o texto
  try { for (const id of await analisesAtrasadas(agora)) feitos.push({ analise_sem_imagem: id }) } catch { /* segue */ }
  for (const neg of await negocios(agora)) {
    try {
      const h = horaLocal(agora, fusoDo(neg))
      if (h.hora !== HORA && !op.forcar) continue
      const [ano, mes, dia] = h.data.split('-').map(Number)
      const diaRel = diaDoRelatorio(neg, ano, mes)
      const mesPassado = mesAnteriorDe(agora, fusoDo(neg))
      // o relatório do mês passado (no dia dele, ou depois se ainda não saiu, até o dia 8)
      if (dia >= diaRel && dia <= 8) {
        const r: any = await geraRelatorioMes(neg, mesPassado)
        if (!r.pulou) { feitos.push({ negocio: neg.id, relatorio: r.peca.id }); continue }
      }
      // o aviso: no dia antes do relatório
      if (dia === diaRel - 1) {
        const r: any = await geraAvisoMes(neg, mesPassado)
        if (!r.pulou) feitos.push({ negocio: neg.id, aviso: r.peca.id, tom: r.tom })
        continue
      }
      // a análise: a cada 2 dias, só pra quem tem anúncio (gasto nos últimos 7 dias ou campanha no ar), e em dia que o negócio abre.
      // Pula a segunda (tem o resumo da semana) e o dia do relatório
      if (h.diaSemana === 1 || dia === diaRel) continue
      const abre = diasQueAbre(neg)
      if (abre && !abre.includes(h.diaSemana)) continue
      const ult = await ultimaAnalise(neg.id)
      if (ult && agora.getTime() - Date.parse(ult.criado_em) < 44 * 3600e3) continue
      const temAnuncio = (await db.lista('campanhas', { negocio_id: neg.id })).some(c => c.status === 'ativa')
        || (await db.lista('metricas_dia', { negocio_id: neg.id })).some(m => Number(m.gasto) > 0 && m.dia >= new Date(agora.getTime() - 7 * DIA).toISOString().slice(0, 10))
      if (!temAnuncio) continue
      const r = await geraAnalise(neg, { agora })
      feitos.push({ negocio: neg.id, analise: r.peca.id, conclusao: r.dados.decisao.conclusao })
    } catch (e: any) { feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) }) }
  }
  return feitos
}
