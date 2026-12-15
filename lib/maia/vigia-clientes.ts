// VIGIA DOS PRIMEIROS DIAS (15/12, Guto: "coloca um agente pra acompanhar os primeiros dias e ver se acontecem problemas, e a
// Maia me avisa pra vir aqui corrigir ... tanto aqui [Lotérica Resolve], quanto na Fachini, quanto na Zart").
// Roda pela rota /api/maia/vigia, chamada pelo pg_cron do Supabase a cada 30 min (job 'maia-vigia-clientes'); só trabalha das 8h às
// 21h de Brasília e até FIM_VIGIA (depois para sozinha). SÓ LEITURA: não pausa, não muda verba, não mexe em anúncio nem em conversa.
// Avisa SÓ o Guto, pelo número central da Maia (lib/aviso-guto). Nunca o dono nem a equipe do cliente.
//   Anúncios (Graph API, conta de cada negócio): conta desativada ou sem forma de pagamento; anúncio reprovado, com problema ou
//     preso em análise; campanha ligada sem gastar nada em horário comercial; verba diferente da combinada; conjunto fora da cidade
//     certa (Lajeado/RS; Estrela/RS = chave Estrella 251678, nunca Paraná) ou com posicionamento fora de Facebook e Instagram.
//   Atendimento (banco da Maia): cliente esperando a equipe há mais de 30 min com a loja aberta (pendenciasDoDono: conversa passada,
//     quer fechar, pergunta/comprovante sem resposta); mensagem pro cliente que não saiu; modelo de mensagem reprovado; bolões do dia
//     sem resposta da equipe às 10h30; post ou story com erro (ou post agendado que não saiu).
//   Resumo às 18h: os três clientes em poucas linhas (gasto do dia, anúncios rodando, conversas, vendas marcadas e avisos do dia).
// Cada problema tem uma chave e uma janela (não repete dentro dela). O estado mora em recado_suporte_estado (vigia_clientes:*).
import { maiaDb as db } from './db'
import { leMeta, contaAct } from './meta'
import { horaLocal, diasQueAbre } from './horario'
import { lojaAberta } from './menu-inicial'
import { pendenciasDoDono } from './pendencias'
import { pedidoBolaoLigado } from './pedido-boloes'
import { avisaGuto } from '@/lib/aviso-guto'

// ===== o que muda fácil
export const FIM_VIGIA = '2026-12-23T02:59:59Z'   // 22/12/2026 23h59 de Brasília: depois disso a vigia para sozinha
const HORA_INICIO = 8, HORA_FIM = 21, HORA_RESUMO = 18
const ESPERA_MIN = 30                              // cliente esperando a equipe (minutos, com a loja aberta)
type Cliente = { id: string; curto: string; verba?: number | null; cidades?: string[] | null; geo?: boolean; ponto?: { lat: number; lng: number; km: number } | null }
export const CLIENTES: Cliente[] = [
  { id: 'd4ab1027-452e-4bee-bc39-15d0beebd032', curto: 'Resolve', verba: 30, cidades: ['257899'] },                    // Lajeado/RS, só a cidade
  { id: 'fb0da70b-b512-45bc-9429-7016384f48e6', curto: 'Zart', verba: 50, cidades: ['251678'],                         // Estrela/RS (a Meta escreve Estrella)
    ponto: { lat: -29.50194, lng: -51.96583, km: 3 } },                                                                  // ou um ponto no centro de Estrela/RS
  { id: 'eb79ba81-e811-49be-b68d-7e4ec3518b56', curto: 'Fachini', verba: null, cidades: null, geo: false },             // tráfego na conta dela (há conjunto aberto pro Brasil): verba e cidade não conferidas
]

// ===== estado (banco da escola, como a vigia do Matt)
const U = () => process.env.NEXT_PUBLIC_SUPABASE_URL as string, K = () => process.env.SUPABASE_SERVICE_ROLE_KEY as string
const H = () => ({ apikey: K(), Authorization: 'Bearer ' + K(), 'Content-Type': 'application/json' })
export async function leEstado(chave: string): Promise<any> {
  const r = await fetch(`${U()}/rest/v1/recado_suporte_estado?chave=eq.${encodeURIComponent(chave)}&select=valor`, { headers: H(), cache: 'no-store' }).catch(() => null)
  const j: any = await r?.json().catch(() => null)
  const v = j?.[0]?.valor
  if (typeof v !== 'string') return v ?? null
  try { return JSON.parse(v) } catch { return v }
}
export async function gravaEstado(chave: string, valor: any) {
  await fetch(`${U()}/rest/v1/recado_suporte_estado`, { method: 'POST', headers: { ...H(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ chave, valor: JSON.stringify(valor), atualizado_em: new Date().toISOString() }) }).catch(() => null)
}

// ===== utilidades
const MIN = 60e3, HORA = 3600e3
const brl = (v: number) => 'R$ ' + (Math.round(v * 100) / 100).toFixed(2).replace('.', ',')
const curtoNome = (s: any, n = 45) => { const t = String(s || '').replace(/^MAIA · [^·]+ · /, '').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
const haQuanto = (ms: number) => ms < HORA ? `${Math.round(ms / MIN)} min` : ms < 48 * HORA ? `${Math.round(ms / HORA)} h` : `${Math.round(ms / (24 * HORA))} dias`
function distKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180, R = 6371
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
const ATIVO = JSON.stringify([{ field: 'effective_status', operator: 'IN', value: ['ACTIVE'] }])
async function todos(caminho: string, params: Record<string, string>): Promise<any[]> {
  const j: any = await leMeta(caminho, { limit: '200', ...params })
  return Array.isArray(j?.data) ? j.data : []
}

export type Problema = { chave: string; cliente: string; texto: string; acao: string; janela_h: number }
export type Retrato = { cliente: string; nome: string; status: string; anuncios: any; atendimento: any; erros: string[] }

// ===== anúncios (só leitura na Meta)
async function olhaAnuncios(c: Cliente, neg: any, agora: Date, P: Problema[]) {
  const act = neg?.meta?.ad_account_id ? contaAct(String(neg.meta.ad_account_id)) : ''
  const r: any = { conta: act || null, gasto_hoje: 0, campanhas_ativas: 0, anuncios_rodando: 0, em_analise: 0, reprovados: 0, verba_dia: 0 }
  if (!act) { r.obs = 'sem conta de anúncio no cadastro'; return r }
  const h = horaLocal(agora), hoje = h.data
  const add = (chave: string, texto: string, acao: string, janela_h = 6) => P.push({ chave: `${c.curto}:${chave}`, cliente: c.curto, texto, acao, janela_h })

  let conta: any
  try { conta = await leMeta(act, { fields: 'name,account_status,disable_reason,funding_source,funding_source_details' }) }
  catch (e: any) { add('meta_leitura', `não consegui ler a conta de anúncio (${String(e?.message || e).replace(/^Meta: /, '').slice(0, 120)})`, 'vem conferir no Claude se o acesso da conta caiu', 24); r.erro = String(e?.message || e).slice(0, 200); return r }
  const ST: Record<number, string> = { 2: 'desativada', 3: 'com pagamento pendente', 7: 'em análise de risco da Meta', 8: 'com cobrança pendente', 9: 'em período de carência (pagamento)', 100: 'em fechamento', 101: 'fechada' }
  r.conta_status = conta?.account_status
  if (Number(conta?.account_status) !== 1) add('conta_status', `a conta de anúncio está ${ST[Number(conta?.account_status)] || 'com problema (status ' + conta?.account_status + ')'}`, 'vem corrigir no Claude: os anúncios param enquanto isso', 12)
  if (!conta?.funding_source && !conta?.funding_source_details) add('pagamento', 'a conta de anúncio está sem forma de pagamento', 'confere o cartão na conta (Gerenciador > Cobrança) e me avisa', 12)

  const [campsTodas, conjsTodos, ads, ins] = await Promise.all([
    todos(`${act}/campaigns`, { fields: 'id,name,effective_status,daily_budget,lifetime_budget,created_time,start_time,stop_time', filtering: ATIVO }),
    todos(`${act}/adsets`, { fields: 'id,name,campaign_id,effective_status,daily_budget,lifetime_budget,targeting,created_time,end_time', filtering: ATIVO }),
    todos(`${act}/ads`, { fields: 'id,name,campaign_id,adset_id,effective_status,ad_review_feedback,issues_info,created_time,updated_time',
      filtering: JSON.stringify([{ field: 'effective_status', operator: 'IN', value: ['ACTIVE', 'DISAPPROVED', 'WITH_ISSUES', 'PENDING_REVIEW', 'IN_PROCESS', 'PREAPPROVED'] }]) }),
    todos(`${act}/insights`, { level: 'campaign', fields: 'campaign_id,campaign_name,spend', date_preset: 'today' }).catch(() => [] as any[]),
  ])
  // 'ACTIVE' com a data de fim no passado é campanha que já terminou (a Fachini tem dezenas assim): fica de fora
  const vivo = (fim: any) => !fim || Date.parse(fim) > agora.getTime()
  const camps = campsTodas.filter((x: any) => vivo(x.stop_time))
  const conjs = conjsTodos.filter((x: any) => vivo(x.end_time))
  const campAtiva = new Map(camps.map((x: any) => [x.id, x]))
  const gasto = new Map(ins.map((x: any) => [x.campaign_id, Number(x.spend) || 0]))
  r.gasto_hoje = [...gasto.values()].reduce((a, b) => a + b, 0)
  r.campanhas_ativas = camps.length

  // anúncios: reprovado, com problema, preso em análise (só nas campanhas ligadas)
  const conjVivo = new Set(conjs.map((x: any) => x.id))
  const adsVivos = ads.filter((a: any) => campAtiva.has(a.campaign_id) && (a.effective_status !== 'ACTIVE' || conjVivo.has(a.adset_id)))
  for (const a of adsVivos) {
    const nome = curtoNome(a.name)
    if (a.effective_status === 'ACTIVE') { r.anuncios_rodando++; continue }
    if (a.effective_status === 'DISAPPROVED') {
      r.reprovados++
      const fb = a.ad_review_feedback?.global ? Object.keys(a.ad_review_feedback.global).join(', ') : ''
      add(`reprovado:${a.id}`, `anúncio "${nome}" reprovado pela Meta${fb ? ' (' + fb.toLowerCase().replace(/_/g, ' ').slice(0, 80) + ')' : ''}; a campanha segue ligada`, 'vem decidir no Claude: trocar o anúncio, pausar ou contestar', 24)
    } else if (a.effective_status === 'WITH_ISSUES') {
      const msg = String(a.issues_info?.[0]?.error_summary || a.issues_info?.[0]?.error_message || '').slice(0, 100)
      add(`problema_anuncio:${a.id}`, `anúncio "${nome}" com problema na Meta${msg ? ': ' + msg : ''}`, 'vem corrigir no Claude', 12)
    } else {
      r.em_analise++
      const desde = Date.parse(a.updated_time || a.created_time || '') || agora.getTime()
      if (agora.getTime() - desde > 12 * HORA) add(`analise:${a.id}`, `anúncio "${nome}" está em análise da Meta há ${haQuanto(agora.getTime() - desde)}`, 'vem conferir no Claude se precisa subir de novo', 24)
    }
  }

  // verba do dia (orçamento da campanha; sem ele, a soma dos conjuntos ligados)
  for (const cp of camps) {
    const v = cp.daily_budget ? Number(cp.daily_budget) / 100 : conjs.filter((s: any) => s.campaign_id === cp.id).reduce((a: number, s: any) => a + (Number(s.daily_budget) || 0) / 100, 0)
    r.verba_dia += v
  }
  if (c.verba != null && camps.length && Math.abs(r.verba_dia - c.verba) >= 1) add(`verba:${Math.round(r.verba_dia)}`, `a verba ligada na Meta soma ${brl(r.verba_dia)}/dia, e o combinado é ${brl(c.verba)}/dia`, 'me diz se mudou ou vem corrigir no Claude', 24)

  // conjuntos: cidade e posicionamento (um aviso por tipo, com os conjuntos juntos)
  const foraCidade: { id: string; txt: string }[] = [], foraPos: { id: string; txt: string }[] = []
  for (const s of conjs) {
    if (!campAtiva.has(s.campaign_id)) continue
    const t = s.targeting || {}, g = t.geo_locations || {}, nome = curtoNome(s.name, 35)
    const fora: string[] = []
    if (c.geo !== false) {
    for (const ct of g.cities || []) {
      if (c.cidades && !c.cidades.includes(String(ct.key))) fora.push(`${ct.name}/${ct.region || '?'}`)
      else if (!c.cidades && ct.region && !/rio grande do sul/i.test(ct.region)) fora.push(`${ct.name}/${ct.region}`)
    }
    for (const rg of g.regions || []) if (!/rio grande do sul/i.test(String(rg.name || ''))) fora.push(String(rg.name || 'estado'))
    if ((g.countries || []).length && !(g.cities || []).length && !(g.custom_locations || []).length && !(g.regions || []).length) fora.push('o país inteiro')
    for (const cl of g.custom_locations || []) {
      if (!c.ponto) continue
      const d = distKm({ lat: Number(cl.latitude), lng: Number(cl.longitude) }, c.ponto)
      if (d > c.ponto.km) fora.push(`um ponto a ${Math.round(d)} km do centro`)
    }
    if (c.cidades && !(g.cities || []).length && !(g.custom_locations || []).length) fora.push('sem cidade marcada')
    }
    if (fora.length) foraCidade.push({ id: s.id, txt: `"${nome}" (${fora.slice(0, 2).join(', ')})` })
    const pp: string[] = t.publisher_platforms || []
    const outros = pp.filter(p => !['facebook', 'instagram'].includes(p))
    if (!pp.length || outros.length) foraPos.push({ id: s.id, txt: `"${nome}" (${!pp.length ? 'automático' : 'também em ' + outros.join(', ')})` })
  }
  const ids = (l: { id: string }[]) => l.map(x => x.id).sort().join(',').slice(-60)
  const lista = (l: { txt: string }[]) => l.slice(0, 3).map(x => x.txt).join('; ') + (l.length > 3 ? ` e mais ${l.length - 3}` : '')
  if (foraCidade.length) add(`cidade:${ids(foraCidade)}`, `${foraCidade.length === 1 ? 'conjunto anunciando' : foraCidade.length + ' conjuntos anunciando'} fora da cidade certa: ${lista(foraCidade)}`, 'vem corrigir no Claude', 24)
  if (foraPos.length) add(`posicionamento:${ids(foraPos)}`, `${foraPos.length === 1 ? 'conjunto ligado' : foraPos.length + ' conjuntos ligados'} fora de só Facebook e Instagram: ${lista(foraPos)}`, 'vem corrigir no Claude', 24)

  // campanha ligada sem gastar nada (horário comercial, com anúncio rodando, ligada há mais de 4 h)
  if (h.hora >= 11 && h.hora < 20) {
    const parados: any[] = []
    for (const cp of camps) {
      const rodando = adsVivos.some((a: any) => a.campaign_id === cp.id && a.effective_status === 'ACTIVE')
      const ligada = Date.parse(cp.start_time || cp.created_time || '') || 0
      if (!rodando || agora.getTime() - ligada < 4 * HORA) continue
      if ((gasto.get(cp.id) || 0) === 0) parados.push(cp)
    }
    if (parados.length) add(`sem_gasto:${hoje}:${parados.map(x => x.id).sort().join(',').slice(-60)}`, `${parados.length === 1 ? 'a campanha "' + curtoNome(parados[0].name) + '" está ligada' : parados.length + ' campanhas estão ligadas (' + parados.slice(0, 2).map(x => '"' + curtoNome(x.name, 30) + '"').join(', ') + (parados.length > 2 ? ' e mais' : '') + ')'}${parados.length === 1 ? ' mas não gastou' : ' mas não gastaram'} nada hoje até as ${h.hora}h`, 'vem conferir no Claude (pagamento, público ou anúncio travado)', 6)
  }
  return r
}

// ===== atendimento da Maia (banco da Maia)
async function olhaAtendimento(c: Cliente, neg: any, agora: Date, P: Problema[]) {
  const add = (chave: string, texto: string, acao: string, janela_h = 6) => P.push({ chave: `${c.curto}:${chave}`, cliente: c.curto, texto, acao, janela_h })
  const h = horaLocal(agora), hoje = h.data
  const iniDia = new Date(`${hoje}T03:00:00.000Z`).toISOString()   // 0h de Brasília
  const ligado = neg?.meta?.wa?.atende === true && neg?.status === 'ativo'
  const r: any = { ligado, conversas_hoje: 0, vendas_hoje: 0, valor_vendas_hoje: 0, esperando: 0 }
  if (!ligado) { r.obs = neg?.status === 'implantacao' ? 'atendimento da Maia ainda desligado (em implantação)' : 'atendimento da Maia desligado'; return r }
  const aberta = lojaAberta(neg, agora)

  // conversas e vendas de hoje (pro resumo)
  const msgsHoje = await db.lista('msgs', { negocio_id: neg.id }, { desde: ['criado_em', iniDia], campos: 'id,conversa_id,autor,status,texto,criado_em', limite: 3000 }).catch(() => [] as any[])
  const cvsCliente = new Set((await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente' }, { campos: 'id,simulada,telefone', limite: 3000 }).catch(() => [] as any[])).filter((x: any) => !x.simulada && !/^55000/.test(String(x.telefone || ''))).map((x: any) => x.id))
  r.conversas_hoje = new Set(msgsHoje.filter((m: any) => m.autor === 'cliente' && cvsCliente.has(m.conversa_id)).map((m: any) => m.conversa_id)).size
  const ganhos = (await db.lista('leads', { negocio_id: neg.id, etapa: 'ganho' }, { desde: ['ganho_em', iniDia], campos: 'id,valor,ganho_em,telefone' }).catch(() => [] as any[])).filter((l: any) => !/^55000/.test(String(l.telefone || '')))
  r.vendas_hoje = ganhos.length
  r.valor_vendas_hoje = ganhos.reduce((a: number, l: any) => a + (Number(l.valor) || 0), 0)

  // cliente esperando a equipe (conversa passada, quer fechar, pergunta ou comprovante sem resposta)
  const pend = (await pendenciasDoDono(neg).catch(() => [] as any[])).filter((p: any) => p.urgencia === 'alta')
  for (const p of pend) {
    const ms = agora.getTime() - Date.parse(p.desde || '')
    if (!(ms > ESPERA_MIN * MIN) || ms > 24 * HORA) continue
    r.esperando++
    if (!aberta) continue
    add(`espera:${p.chave}`, `${p.texto.replace(/\s+/g, ' ').slice(0, 140)} (esperando a equipe há ${haQuanto(ms)})`, 'fala com a equipe da loja ou vem ver no Claude', 6)
  }

  // mensagem pro cliente que não saiu (últimas 2 h)
  // a retomada por modelo que falha 1 vez é normal (número sem WhatsApp, cliente bloqueou): só conta a partir de 3 em 2 h
  const falhasTodas = msgsHoje.filter((m: any) => m.status === 'falhou' && cvsCliente.has(m.conversa_id) && agora.getTime() - Date.parse(m.criado_em) < 2 * HORA && ['maia', 'equipe'].includes(m.autor))
  const deModelo = falhasTodas.filter((m: any) => /^\(modelo /.test(String(m.texto || '')))
  const falhas = deModelo.length >= 3 ? falhasTodas : falhasTodas.filter((m: any) => !deModelo.includes(m))
  if (falhas.length) {
    const ult = falhas.sort((a: any, b: any) => (a.criado_em < b.criado_em ? 1 : -1))[0]
    add(`falha_envio:${ult.id}`, `${falhas.length === 1 ? '1 mensagem pro cliente não saiu' : falhas.length + ' mensagens pro cliente não saíram'} nas últimas 2 h (${String(ult.texto || '').replace(/\s+/g, ' ').slice(0, 70)})`, 'vem conferir no Claude', 6)
  }

  // modelo de mensagem reprovado ou pausado
  const ms = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'modelos_status' }, { ordem: 'criado_em', desc: true, limite: 1 }).catch(() => [] as any[]))[0]
  const ruins = Object.entries(ms?.detalhe || {}).filter(([, v]) => typeof v === 'string' && /REJECTED|PAUSED|DISABLED/i.test(v))
  if (ruins.length) add(`modelo:${ruins.map(([k]) => k).join(',')}`, `modelo de mensagem ${ruins.map(([k, v]) => `${k} (${String(v).toLowerCase()})`).join(', ')}: a retomada dos clientes não sai`, 'vem corrigir no Claude', 24)

  // bolões do dia: a equipe não mandou até 10h30
  const dias = diasQueAbre(neg) || [1, 2, 3, 4, 5, 6]
  if (pedidoBolaoLigado(neg) && dias.includes(h.diaSemana) && h.hora + h.minuto / 60 >= 10.5 && h.hora < 18) {
    const pedido = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_pedido' }, { ordem: 'criado_em', desc: true, limite: 3 }).catch(() => [] as any[])).find((e: any) => e.detalhe?.data === hoje)
    const chegou = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 5 }).catch(() => [] as any[])).some((e: any) => e.detalhe?.data === hoje)
    if (pedido && !chegou) add(`boloes:${hoje}`, 'a equipe ainda não mandou os bolões de hoje (a Maia pediu às 7h45 e lembrou às 10h)', 'fala com a equipe da loja', 24)
  }

  // post com erro ou agendado que não saiu; story com erro hoje
  const posts = await db.lista('eventos', { negocio_id: neg.id, tipo: 'social_post' }, { ordem: 'criado_em', desc: true, limite: 40 }).catch(() => [] as any[])
  for (const p of posts) {
    const d = p.detalhe || {}, quando = Date.parse(d.quando || '')
    if (!quando || agora.getTime() - quando > 48 * HORA) continue
    if (d.status === 'erro') add(`post:${p.id}`, `o post "${curtoNome(d.tema, 40)}" deu erro ao publicar${d.erro ? ' (' + String(d.erro).slice(0, 90) + ')' : ''}`, 'vem corrigir no Claude', 24)
    else if (['agendado', 'aprovada', 'publicando', 'processando'].includes(d.status) && agora.getTime() - quando > 90 * MIN) add(`post_atrasado:${p.id}`, `o post "${curtoNome(d.tema, 40)}" era pra ter saído às ${horaLocal(new Date(quando)).hora}h e ainda não publicou`, 'vem conferir no Claude', 24)
  }
  const lotes = await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 20 }).catch(() => [] as any[])
  for (const l of lotes) if (l.detalhe?.data === hoje && l.detalhe?.status === 'erro') add(`story:${l.id}`, `o story "${curtoNome(l.detalhe?.titulo, 40)}" não postou${l.detalhe?.erro ? ' (' + String(l.detalhe.erro).slice(0, 90) + ')' : ''}`, 'vem corrigir no Claude', 24)
  return r
}

// ===== a rodada
export async function rodaVigia(opc: { seco?: boolean; forcar?: boolean; resumo?: boolean; teste?: boolean } = {}) {
  const agora = new Date()
  if (agora.toISOString() > FIM_VIGIA && !opc.forcar) return { ok: true, encerrada: true, fim: FIM_VIGIA }
  const h = horaLocal(agora)
  if ((h.hora < HORA_INICIO || h.hora >= HORA_FIM + (h.minuto === 0 ? 1 : 0)) && !opc.forcar) return { ok: true, fora_do_horario: `${h.hora}h${String(h.minuto).padStart(2, '0')}` }

  const P: Problema[] = [], retratos: Retrato[] = []
  for (const c of CLIENTES) {
    const neg = await db.um('negocios', { id: c.id }).catch(() => null)
    const ret: Retrato = { cliente: c.curto, nome: neg?.nome || c.curto, status: neg?.status || '?', anuncios: null, atendimento: null, erros: [] }
    if (!neg) { ret.erros.push('negócio não encontrado'); retratos.push(ret); continue }
    ret.anuncios = await olhaAnuncios(c, neg, agora, P).catch((e: any) => { ret.erros.push('anúncios: ' + String(e?.message || e).slice(0, 160)); return null })
    ret.atendimento = await olhaAtendimento(c, neg, agora, P).catch((e: any) => { ret.erros.push('atendimento: ' + String(e?.message || e).slice(0, 160)); return null })
    retratos.push(ret)
  }

  // janela por problema (não repete dentro dela)
  const est: Record<string, string> = (await leEstado('vigia_clientes:avisos')) || {}
  const novos = P.filter(p => !est[p.chave] || agora.getTime() - Date.parse(est[p.chave]) > p.janela_h * HORA)
  const enviados: any[] = []
  // no máximo 6 avisos separados por rodada; o resto vai junto numa mensagem só
  // no aviso de teste ("Vigia ligada") só vai o resumo: os problemas saem na próxima rodada, cada um no seu aviso
  const paraMandar = opc.teste ? [] : novos
  const separados = paraMandar.slice(0, 6), juntos = paraMandar.slice(6)
  const linhas = separados.map(p => ({ p, titulo: `Vigia · ${p.cliente}`, texto: `${p.texto}. ${p.acao.charAt(0).toUpperCase() + p.acao.slice(1)}.` }))
  if (juntos.length) linhas.push({ p: null as any, titulo: 'Vigia · mais avisos', texto: juntos.map(p => `${p.cliente}: ${p.texto}`).join(' | ').slice(0, 900) + '. Vem ver no Claude.' })
  for (const l of linhas) {
    const r: any = opc.seco ? { ok: true, seco: true } : await avisaGuto(l.titulo, l.texto, { sem_prefixo: true, curto: `${l.titulo}: ${l.texto}` }).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
    enviados.push({ titulo: l.titulo, texto: l.texto, ok: !!r?.ok, janela: r?.janela ?? null, erro: r?.erro })
  }
  if (!opc.seco) {
    for (const p of paraMandar) est[p.chave] = agora.toISOString()
    for (const [k, v] of Object.entries(est)) if (agora.getTime() - Date.parse(v) > 4 * 24 * HORA) delete est[k]
    await gravaEstado('vigia_clientes:avisos', est)
    // avisos do dia por cliente (pro resumo)
    const dia = (await leEstado('vigia_clientes:dia')) || {}
    const doDia = dia.data === h.data ? dia : { data: h.data, n: {} as Record<string, number>, txt: {} as Record<string, string[]> }
    for (const p of paraMandar) { doDia.n[p.cliente] = (doDia.n[p.cliente] || 0) + 1; (doDia.txt[p.cliente] ||= []).push(p.texto.slice(0, 80)) }
    await gravaEstado('vigia_clientes:dia', doDia)
  }

  // resumo das 18h (uma vez por dia) ou o aviso de teste
  let resumo: any = null
  const jaResumo = await leEstado('vigia_clientes:resumo')
  if (opc.teste || opc.resumo || (h.hora >= HORA_RESUMO && jaResumo !== h.data)) {
    const dia = (await leEstado('vigia_clientes:dia')) || {}
    const texto = textoResumo(retratos, dia.data === h.data ? dia : null, P, !!opc.teste)
    const titulo = opc.teste ? 'Vigia ligada: Resolve, Zart e Fachini até 22/12' : `Vigia · resumo do dia ${h.data.slice(8, 10)}/${h.data.slice(5, 7)}`
    const r: any = opc.seco ? { ok: true, seco: true } : await avisaGuto(titulo, texto, { sem_prefixo: true, curto: `${titulo}. ${texto.replace(/\n/g, ' | ')}` }).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
    resumo = { titulo, texto, ok: !!r?.ok, janela: r?.janela ?? null, erro: r?.erro }
    // o teste depois das 18h vale pelo resumo do dia (não manda dois seguidos)
    if (!opc.seco && r?.ok && (!opc.teste || h.hora >= HORA_RESUMO)) await gravaEstado('vigia_clientes:resumo', h.data)
  }
  return { ok: true, hora: `${h.hora}h${String(h.minuto).padStart(2, '0')}`, problemas: P, avisos: enviados, resumo, retratos }
}

export function textoResumo(rs: Retrato[], dia: any, P: Problema[], teste: boolean) {
  const linhas = rs.map(r => {
    const a = r.anuncios, t = r.atendimento
    const partes: string[] = []
    if (a?.erro) partes.push('anúncios: não consegui ler a conta')
    else if (a && a.conta) partes.push(a.campanhas_ativas ? `${a.campanhas_ativas} campanha${a.campanhas_ativas > 1 ? 's' : ''} ligada${a.campanhas_ativas > 1 ? 's' : ''}, ${a.anuncios_rodando} anúncio${a.anuncios_rodando === 1 ? '' : 's'} rodando${a.em_analise ? ', ' + a.em_analise + ' em análise' : ''}${a.reprovados ? ', ' + a.reprovados + ' reprovado' + (a.reprovados > 1 ? 's' : '') : ''}, gasto hoje ${brl(a.gasto_hoje)}` : `nenhuma campanha ligada, gasto hoje ${brl(a.gasto_hoje)}`)
    if (t?.ligado) partes.push(`${t.conversas_hoje} conversa${t.conversas_hoje === 1 ? '' : 's'} hoje, ${t.vendas_hoje} venda${t.vendas_hoje === 1 ? '' : 's'} marcada${t.vendas_hoje === 1 ? '' : 's'}${t.vendas_hoje ? ' (' + brl(t.valor_vendas_hoje) + ')' : ''}${t.esperando ? ', ' + t.esperando + ' esperando a equipe' : ''}`)
    else if (t) partes.push(t.obs || 'atendimento desligado')
    const n = teste ? P.filter(p => p.cliente === r.cliente).length : Number(dia?.n?.[r.cliente] || 0)
    partes.push(n ? `${n} problema${n > 1 ? 's' : ''}${teste ? ' agora' : ' avisado' + (n > 1 ? 's' : '') + ' hoje'}` : 'sem problema')
    if (r.erros.length) partes.push('erro na leitura: ' + r.erros[0].slice(0, 60))
    return `${r.cliente}: ${partes.join('; ')}.`
  })
  const pe = teste ? 'Confiro a cada 30 min, das 8h às 21h, e te mando um resumo às 18h. Só leio: não mexo em nada, só aviso.' : ''
  return [...linhas, pe].filter(Boolean).join('\n')
}
