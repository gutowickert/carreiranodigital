// O PAINEL BI DA ESCOLA (02/12/2026, pedido do Nando: "monta um painel de BI dentro do sistema… no da escola primeiro").
//
// Junta numa tela o que estava espalhado (Tráfego, Captação, Resultados, Velocidade, Financeiro), sempre com o
// período anterior do mesmo tamanho pra comparar. Só lê: nada aqui grava.
//
// AS DECISÕES DE DADO (ver o levantamento de 02/12 em estado/escola.md):
// - FATURAMENTO = matrículas pagas (status ≠ cancelada), pela data da compra. É onde a venda paga entra (HeroSpark).
//   O "valor da venda" do lead (que a tela de Tráfego usa) pode não bater; aqui não entra.
// - RECORRENTE = mensalidades de cliente recebidas (lançamentos receita/mensalidade_cliente realizados, pela data do
//   pagamento): Sistema CND, TRES, Maia… Vai à parte do faturamento de vendas, pra não misturar venda nova com mensalidade.
// - INVESTIDO = gasto REAL na Meta no período (lib/meta-ads). O lançamento "Tráfego (regra fixa)" do Financeiro é
//   orçamento, não gasto: não entra aqui. Guardado 1 h por período, pra não chamar a Meta a cada abertura.
// - CANAL do lead: a mesma regra da Captação (tem UTM = anúncio; origem disparo = disparo; o resto = orgânico).
//   Venda sem lead ligado ("matrícula órfã") aparece como "sem origem", pra não sumir.
// - FUNIL dos leads que CHEGARAM no período: chegou → em conversa → negociação → fechou, pela etapa mais avançada
//   que o lead já pisou (histórico de etapas + etapa atual), não só a de hoje: quem negociou e perdeu conta como negociou.
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { getSpend } from '@/lib/meta-ads'

const BR = 3 * 3600e3
export const diaBR = (iso: string) => new Date(new Date(iso).getTime() - BR).toISOString().slice(0, 10)
const somaDias = (dia: string, n: number) => { const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const diasEntre = (a: string, b: string) => Math.round((+new Date(b + 'T12:00:00Z') - +new Date(a + 'T12:00:00Z')) / 864e5)
const inicioBR = (dia: string) => new Date(dia + 'T00:00:00-03:00').toISOString()
const fimBR = (dia: string) => new Date(dia + 'T23:59:59.999-03:00').toISOString()

// etapas da escola: quem pisou numa destas já estava em conversa / negociação
const SEM_CONVERSA = new Set(['aguardando_atendimento', 'maia_novo', 'novo'])
const NEGOCIACAO = new Set(['ligacao_boa', 'agendado', 'aguardando_pagamento', 'lote_preco_ok', 'oferecer_bolsa', 'proxima_turma', 'maia_reuniao', 'maia_proposta'])

type Canal = 'anuncio' | 'disparo' | 'organico' | 'sem_origem'
const canalDoLead = (l: any): Canal => !l ? 'sem_origem'
  : (l.utm_campaign || l.utm_content) ? 'anuncio'
  : String(l.origem || '').toLowerCase() === 'disparo' ? 'disparo' : 'organico'

async function todas<T = any>(monta: (de: number, ate: number) => any): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await monta(i, i + 999)
    if (error) throw new Error(error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}

const cacheMeta = new Map<string, { em: number; v: Awaited<ReturnType<typeof getSpend>> }>()
async function gastoMeta(de: string, ate: string) {
  const k = `${de}|${ate}`, c = cacheMeta.get(k)
  if (c && Date.now() - c.em < 36e5) return c.v
  const v = await getSpend(de, ate)
  if (v.ok) cacheMeta.set(k, { em: Date.now(), v })
  return v
}

export type Periodo = { de: string; ate: string }
export function periodoAnterior(p: Periodo): Periodo {
  const n = diasEntre(p.de, p.ate) + 1
  return { de: somaDias(p.de, -n), ate: somaDias(p.de, -1) }
}

export async function montarBI(org: string, p: Periodo) {
  const ant = periodoAnterior(p)
  const hoje = diaBR(new Date().toISOString())
  // 6 meses pro gráfico mês a mês (o mês do fim do período e os 5 antes)
  const mesFim = p.ate.slice(0, 7)
  const meses: string[] = []
  for (let i = 5; i >= 0; i--) { const d = new Date(mesFim + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - i); meses.push(d.toISOString().slice(0, 7)) }
  const desdeTudo = [ant.de, meses[0] + '-01'].sort()[0]

  const [leads, matriculas, lancs, usuarios, turmas, produtos] = await Promise.all([
    todas((a, b) => sb.from('leads').select('id, criado_em, origem, utm_campaign, utm_content, etapa, vendedor_id, turma_id')
      .eq('org_id', org).gte('criado_em', inicioBR(ant.de)).lte('criado_em', fimBR(p.ate)).order('criado_em').range(a, b)),
    todas((a, b) => sb.from('matriculas').select('id, valor_pago, data_compra, status, lead_id, turma_id, vendedor_id')
      .eq('org_id', org).neq('status', 'cancelada').gte('data_compra', desdeTudo).lte('data_compra', p.ate + 'T23:59:59Z').order('data_compra').range(a, b)),
    todas((a, b) => sb.from('lancamentos_empresa').select('tipo, categoria, valor, status, data_pagamento')
      .eq('org_id', org).eq('status', 'realizado').gte('data_pagamento', desdeTudo).lte('data_pagamento', p.ate).order('data_pagamento').range(a, b)),
    sb.from('usuarios_perfil').select('id, nome').eq('org_id', org).then(r => r.data || []),
    sb.from('turmas').select('id, produto_id').eq('org_id', org).then(r => r.data || []),
    sb.from('produtos').select('id, nome').then(r => r.data || []),
  ])

  // os leads das vendas que caíram fora da janela de criação (comprou agora, chegou antes)
  const leadPorId = new Map<string, any>(leads.map((l: any) => [l.id, l]))
  const faltam = [...new Set(matriculas.map((m: any) => m.lead_id).filter((id: any) => id && !leadPorId.has(id)))] as string[]
  for (let i = 0; i < faltam.length; i += 200) {
    const { data } = await sb.from('leads').select('id, criado_em, origem, utm_campaign, utm_content, etapa, vendedor_id, turma_id').in('id', faltam.slice(i, i + 200))
    for (const l of data || []) leadPorId.set(l.id, l)
  }

  const nomeUsuario = new Map<string, string>(usuarios.map((u: any) => [u.id, u.nome]))
  const produtoDaTurma = new Map<string, string>(turmas.map((t: any) => [t.id, t.produto_id]))
  const nomeProduto = new Map<string, string>(produtos.map((x: any) => [x.id, x.nome]))
  const produtoDe = (turmaId: string | null) => (turmaId && nomeProduto.get(produtoDaTurma.get(turmaId) || '')) || 'Sem produto'

  const dentro = (dia: string, q: Periodo) => dia >= q.de && dia <= q.ate
  const vendasDe = (q: Periodo) => matriculas.filter((m: any) => dentro(String(m.data_compra).slice(0, 10), q))
  const leadsDe = (q: Periodo) => leads.filter((l: any) => dentro(diaBR(l.criado_em), q))
  const recorrenteDe = (q: Periodo) => lancs.filter((l: any) => l.tipo === 'receita' && l.categoria === 'mensalidade_cliente' && dentro(String(l.data_pagamento).slice(0, 10), q))
  const soma = (xs: any[], f: (x: any) => number) => xs.reduce((s, x) => s + (Number(f(x)) || 0), 0)

  // gasto na Meta: período, anterior e os 6 meses (em paralelo, com cache)
  const fimMes = (m: string) => { const d = new Date(m + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10) }
  const [metaAtual, metaAnt, ...metaMeses] = await Promise.all([
    gastoMeta(p.de, p.ate > hoje ? hoje : p.ate),
    gastoMeta(ant.de, ant.ate),
    ...meses.map(m => { const f = fimMes(m); return gastoMeta(m + '-01', f > hoje ? hoje : f) }),
  ])

  function numeros(q: Periodo, meta: typeof metaAtual) {
    const vs = vendasDe(q), ls = leadsDe(q)
    const fat = soma(vs, v => v.valor_pago)
    const inv = meta.ok ? meta.total : 0
    const vendasAnuncio = vs.filter((v: any) => canalDoLead(leadPorId.get(v.lead_id)) === 'anuncio')
    return {
      investido: inv, leads: ls.length, vendas: vs.length, faturamento: fat,
      recorrente: soma(recorrenteDe(q), l => l.valor),
      ticket: vs.length ? fat / vs.length : 0,
      custoPorVenda: vendasAnuncio.length && inv ? inv / vendasAnuncio.length : null,
      custoPorLead: inv && ls.filter((l: any) => canalDoLead(l) === 'anuncio').length ? inv / ls.filter((l: any) => canalDoLead(l) === 'anuncio').length : null,
      retorno: inv ? soma(vendasAnuncio, v => v.valor_pago) / inv : null,
      conversao: ls.length ? ls.filter((l: any) => l.etapa === 'ganho').length / ls.length : 0,
    }
  }
  const atual = numeros(p, metaAtual), anterior = numeros(ant, metaAnt)

  // linhas diárias pros mini gráficos dos cartões
  const nDias = diasEntre(p.de, p.ate) + 1
  const dias = Array.from({ length: nDias }, (_, i) => somaDias(p.de, i))
  const porDia = (xs: any[], diaDe: (x: any) => string, val: (x: any) => number) => {
    const m = new Map<string, number>(); for (const x of xs) { const d = diaDe(x); m.set(d, (m.get(d) || 0) + val(x)) }
    return dias.map(d => m.get(d) || 0)
  }
  const vsP = vendasDe(p), lsP = leadsDe(p)
  const linhas = {
    leads: porDia(lsP, l => diaBR(l.criado_em), () => 1),
    vendas: porDia(vsP, v => String(v.data_compra).slice(0, 10), () => 1),
    faturamento: porDia(vsP, v => String(v.data_compra).slice(0, 10), v => Number(v.valor_pago) || 0),
  }

  // FUNIL: a etapa mais avançada que cada lead do período já pisou
  const idsP = lsP.map((l: any) => l.id)
  const pisou = new Map<string, Set<string>>()
  for (let i = 0; i < idsP.length; i += 200) {
    const { data } = await sb.from('lead_andamentos').select('lead_id, etapa_nova').in('lead_id', idsP.slice(i, i + 200)).not('etapa_nova', 'is', null)
    for (const a of data || []) { const s = pisou.get(a.lead_id) || new Set<string>(); s.add(a.etapa_nova); pisou.set(a.lead_id, s) }
  }
  let emConversa = 0, negociacao = 0, fechou = 0
  for (const l of lsP as any[]) {
    const s = pisou.get(l.id) || new Set<string>(); s.add(l.etapa)
    const ganhou = s.has('ganho')
    const negociou = ganhou || [...s].some(e => NEGOCIACAO.has(e))
    const conversou = negociou || [...s].some(e => !SEM_CONVERSA.has(e) && e !== 'perda') || (s.has('perda') && s.size > 1)
    if (conversou) emConversa++
    if (negociou) negociacao++
    if (ganhou) fechou++
  }
  const funil = [
    { etapa: 'Chegaram', valor: lsP.length },
    { etapa: 'Em conversa', valor: emConversa },
    { etapa: 'Negociação', valor: negociacao },
    { etapa: 'Fecharam', valor: fechou },
  ]

  // DE ONDE VEM: leads do período por canal × vendas do período pelo canal do lead da venda
  const canais: Canal[] = ['anuncio', 'disparo', 'organico', 'sem_origem']
  const origens = canais.map(c => {
    const vs = vsP.filter((v: any) => canalDoLead(leadPorId.get(v.lead_id)) === c)
    const fat = soma(vs, v => v.valor_pago)
    return {
      canal: c, leads: c === 'sem_origem' ? 0 : lsP.filter((l: any) => canalDoLead(l) === c).length,
      vendas: vs.length, faturamento: fat,
      custoPorVenda: c === 'anuncio' && vs.length && atual.investido ? atual.investido / vs.length : null,
    }
  }).filter(o => o.leads || o.vendas)

  // CAMPANHAS: gasto da Meta × leads e vendas que vieram de cada uma (utm_campaign = nome da campanha)
  const campanhas = (metaAtual.ok ? metaAtual.campaigns : []).map(c => {
    const ls = lsP.filter((l: any) => l.utm_campaign === c.name)
    const vs = vsP.filter((v: any) => leadPorId.get(v.lead_id)?.utm_campaign === c.name)
    const fat = soma(vs, v => v.valor_pago)
    return { nome: c.name, gasto: c.spend, leads: ls.length, vendas: vs.length, faturamento: fat, retorno: c.spend ? fat / c.spend : null }
  }).filter(c => c.gasto > 0 || c.leads).sort((a, b) => b.gasto - a.gasto).slice(0, 8)

  // PRODUTOS (vendas) + a linha das mensalidades
  const porProduto = new Map<string, { vendas: number; faturamento: number }>()
  for (const v of vsP as any[]) { const n = produtoDe(v.turma_id); const x = porProduto.get(n) || { vendas: 0, faturamento: 0 }; x.vendas++; x.faturamento += Number(v.valor_pago) || 0; porProduto.set(n, x) }
  const produtosLista = [...porProduto.entries()].map(([nome, x]) => ({ nome, ...x })).sort((a, b) => b.faturamento - a.faturamento)
  if (atual.recorrente) produtosLista.push({ nome: 'Mensalidades (Sistema CND, Maia…)', vendas: recorrenteDe(p).length, faturamento: atual.recorrente })

  // VENDEDORES: vendas, faturamento e dias do lead chegar até comprar
  const porVend = new Map<string, { vendas: number; faturamento: number; dias: number[] }>()
  for (const v of vsP as any[]) {
    const l = leadPorId.get(v.lead_id)
    const quem = v.vendedor_id || l?.vendedor_id || 'sem'
    const x = porVend.get(quem) || { vendas: 0, faturamento: 0, dias: [] }
    x.vendas++; x.faturamento += Number(v.valor_pago) || 0
    if (l?.criado_em) x.dias.push(Math.max(0, diasEntre(diaBR(l.criado_em), String(v.data_compra).slice(0, 10))))
    porVend.set(quem, x)
  }
  const vendedores = [...porVend.entries()].map(([id, x]) => ({
    nome: id === 'sem' ? 'Sem vendedor' : (nomeUsuario.get(id) || 'Alguém'),
    vendas: x.vendas, faturamento: x.faturamento,
    diasMedio: x.dias.length ? Math.round(x.dias.reduce((s, d) => s + d, 0) / x.dias.length) : null,
  })).sort((a, b) => b.faturamento - a.faturamento)

  // MÊS A MÊS: vendas, mensalidades, investido na Meta e custos pagos
  const mesAMes = meses.map((m, i) => ({
    mes: m,
    faturamento: soma(matriculas.filter((v: any) => String(v.data_compra).startsWith(m)), v => v.valor_pago),
    recorrente: soma(lancs.filter((l: any) => l.tipo === 'receita' && l.categoria === 'mensalidade_cliente' && String(l.data_pagamento).startsWith(m)), l => l.valor),
    investido: metaMeses[i]?.ok ? metaMeses[i].total : 0,
    custos: soma(lancs.filter((l: any) => l.tipo === 'custo' && String(l.data_pagamento).startsWith(m)), l => l.valor),
  }))

  // DINHEIRO DO PERÍODO (Financeiro, realizado)
  const lP = lancs.filter((l: any) => dentro(String(l.data_pagamento).slice(0, 10), p))
  const lA = lancs.filter((l: any) => dentro(String(l.data_pagamento).slice(0, 10), ant))
  const caixa = (xs: any[]) => { const r = soma(xs.filter(l => l.tipo === 'receita'), l => l.valor), c = soma(xs.filter(l => l.tipo === 'custo'), l => l.valor); return { receitas: r, custos: c, resultado: r - c } }

  return {
    periodo: p, anterior: ant, atualizadoEm: new Date().toISOString(),
    metaOk: metaAtual.ok, metaErro: metaAtual.ok ? null : 'A Meta não respondeu: o investido aparece zerado.',
    atual, anteriorNumeros: anterior, linhas, funil, origens, campanhas, produtos: produtosLista, vendedores, mesAMes,
    caixa: { atual: caixa(lP), anterior: caixa(lA) },
    orfas: vsP.filter((v: any) => !v.lead_id).length,
  }
}
