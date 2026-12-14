// Clientes de Volta (13/12/2026): leitura do painel do produto (funil, dinheiro, anúncios, alunos), no jeito do painel do Recado.
// SÓ LÊ: nada aqui grava no banco. Usado por app/api/clientesdevolta/painel/route.ts (senha do painel).
// Fica de fora de tudo: pedido com origem.teste (ou cortesia), aluno de demonstração (nome com "demonstração") e aluno de pedido de teste.
// A Meta é lida ao vivo (com cache curto em memória), pela mesma chave da escola (FB_ADS_TOKEN) que o Recado usa.
// 13/12: teste A/B site x quiz. Lê as duas campanhas (site e quiz), marca o caminho de cada pedido e manda os eventos do quiz pro funil.
// 14/12: testes de oferta lado a lado, na mesma conta de anúncios. Cada pedido e cada linha da Meta vão pra uma oferta:
//   site     = Clientes de Volta pela página de vendas (cdv_pedidos, origem.caminho 'site' ou sem caminho)
//   quiz     = Clientes de Volta pelo quiz             (origem.caminho 'quiz'; funil por pergunta em cdv_eventos tipo 'quiz')
//   raiox    = Raio-X do Negócio                       (rx_pedidos / rx_eventos, supabase/raiox.sql)
//   estrelas = Mais estrelas no Google                 (est_pedidos / est_eventos, supabase/estrelas.sql)
//   datas    = Datas que vendem                        (dat_pedidos / dat_eventos, supabase/datas.sql)
//   Tabela que ainda não existe no banco vira "ainda sem dados" naquela oferta, sem derrubar o resto.
//   A campanha de cada oferta: id na variável de ambiente ou, sem ela, pelo nome da campanha.
import { getAnunciosDia, type AnuncioDia } from '@/lib/meta-ads'
import { MISSOES } from './metodo'

// ---------- regras que dá pra trocar sem código (variáveis na Vercel) ----------
export const cdvPainel = {
  zero: process.env.CDV_PAINEL_ZERO || '2026-12-12',                       // o produto entrou no ar em 12/12 ("Tudo" começa aqui)
  dolar: +(process.env.CDV_DOLAR || 5.5),                                  // cotação fixa pra converter o custo da IA (US$) em R$
  impostoPct: +(process.env.CDV_IMPOSTO_PCT || 6),                         // imposto estimado sobre o faturamento
  conta: process.env.CDV_META_CONTA || '1294787635603943',                 // conta de anúncios (todas as ofertas rodam nela)
  campanha: process.env.CDV_META_CAMPANHA || '120254716746720472',         // "Clientes de Volta · R$ 97 · Brasil sem RS · VENDAS · site"
  // 13/12 (teste A/B site x quiz): a campanha do quiz (os mesmos 3 vídeos, com link pra /clientesdevolta/quiz) e o dia em que ela entrou no ar
  campanhaQuiz: process.env.CDV_META_CAMPANHA_QUIZ || '120254718265090472',
  quizInicio: process.env.CDV_QUIZ_INICIO || '2026-12-13',
  testeInicio: process.env.CDV_TESTE_OFERTAS_INICIO || '2026-12-14',       // o dia em que os testes de oferta começaram juntos (comparação justa a partir daqui)
}

// os produtos novos (fora do Clientes de Volta): todos no mesmo molde de tabelas (<prefixo>_pedidos e <prefixo>_eventos)
type Externo = { id: Oferta; nome: string; tabela: string; preco: number; campanha: string; nomeCampanha: (n: string) => boolean }
export const EXTERNOS: Externo[] = [
  { id: 'raiox', nome: 'Raio-X do Negócio', tabela: 'rx', preco: 90, campanha: process.env.RX_META_CAMPANHA || '',
    // o "Raio-x das vendas no WhatsApp" (produto antigo de 06/12) não entra
    nomeCampanha: n => /raio[\s-]?x/i.test(n) && !/whatsapp|vendas no/i.test(n) },
  { id: 'estrelas', nome: 'Mais estrelas no Google', tabela: 'est', preco: 130, campanha: process.env.EST_META_CAMPANHA || '', nomeCampanha: n => /estrelas/i.test(n) },
  { id: 'datas', nome: 'Datas que vendem', tabela: 'dat', preco: 90, campanha: process.env.DAT_META_CAMPANHA || '', nomeCampanha: n => /\bdatas\b/i.test(n) },
]

export const senhaPainel = () => process.env.CDV_PAINEL_SENHA || process.env.RECADO_PAINEL_SENHA || ''

// ---------- banco (só leitura, paginado de 1000 em 1000) ----------
const U = () => process.env.NEXT_PUBLIC_SUPABASE_URL as string
const K = () => process.env.SUPABASE_SERVICE_ROLE_KEY as string
// tab é o nome inteiro da tabela (cdv_pedidos, rx_pedidos...)
async function tudoDe(tab: string, q: string, max = 20000): Promise<any[]> {
  const out: any[] = []
  for (let o = 0; o < max; o += 1000) {
    const r = await fetch(`${U()}/rest/v1/${tab}?${q}&offset=${o}&limit=1000`, { cache: 'no-store', headers: { apikey: K(), Authorization: 'Bearer ' + K() } })
    if (!r.ok) throw new Error(`banco ${r.status}: ${(await r.text()).slice(0, 200)}`)
    const l = await r.json(); out.push(...l)
    if (l.length < 1000) break
  }
  return out
}
const tudo = (tab: string, q: string, max?: number) => tudoDe('cdv_' + tab, q, max)

const diaBR = (t: string | number | Date) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const ehTeste = (o: any) => !!(o && (o.teste || o.cortesia))
const anuncioDe = (s: unknown) => { const m = String(s || '').toUpperCase().match(/\bV\s?(\d)\b/); return m ? 'V' + m[1] : null }   // "CDV V2 ..." ou utm_content=V2
export type Oferta = 'site' | 'quiz' | 'raiox' | 'estrelas' | 'datas'
export const OFERTAS: Oferta[] = ['site', 'quiz', 'raiox', 'estrelas', 'datas']
// teste A/B: por qual caminho o pedido veio. O campo origem.caminho manda; pedido antigo sem ele vira quiz pela utm do quiz; o resto é site.
const caminhoDe = (o: any): 'site' | 'quiz' => o?.caminho === 'quiz' || o?.caminho === 'site' ? o.caminho
  : (o?.utm_term === 'quiz' || o?.utm_campaign === 'clientesdevolta-quiz') ? 'quiz' : 'site'
// as etapas do quiz, na ordem (eventos tipo 'quiz' com detalhe.etapa; o contrato é fixo)
export const ETAPAS_QUIZ = ['abriu', 'comecou', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'resultado', 'oferta', 'checkout']

// ---------- produtos novos: pedidos e eventos de funil, sem nunca derrubar o painel ----------
// "pago" é qualquer pedido com pago_em que não foi cancelado/reembolsado (o motor muda o status pra gerando/pronto/erro depois)
const desfeito = (s: unknown) => /cancel|reembols|estorn/i.test(String(s || ''))
// os eventos que contam como etapa do funil (o nome que a loja gravar -> a etapa do painel). A prévia grátis do Raio-X é 'previa'.
// O Datas que vendem tem um upsell na tela de obrigado (liquidação de janeiro): quem viu a oferta grava 'upsell_visto'.
const ETAPA_EXT: Record<string, string> = { visita: 'abriu', abriu: 'abriu', previa: 'previa', checkout: 'checkout', pagamento_aberto: 'checkout', ic: 'checkout',
  upsell_visto: 'upsell', viu_upsell: 'upsell', upsell_viu: 'upsell' }
// Datas que vendem: o upsell é um pedido DAT- com data = 'liquidacao-janeiro', ligado ao pedido do Natal. Ele entra como "adicional"
// (igual ao extra do Clientes de Volta): soma no faturamento e no lucro, mas não conta como venda nova nem como pedido criado.
const ehUpsell = (x: Externo, p: any) => x.id === 'datas' && (p.data === 'liquidacao-janeiro' || p.tipo === 'upsell' || p.origem?.upsell === true)
const ligadoDe = (p: any) => p.pedido_pai_id || p.pedido_pai || p.pai_id || p.pedido_origem_id || p.ligado_a || p.origem?.pedido_pai || null
async function dadosExterno(x: Externo) {
  let pedidosB: any[]
  try {
    // select=*: o esquema dos produtos novos ainda pode mudar; o contato NÃO sai daqui (só o primeiro nome)
    pedidosB = await tudoDe(x.tabela + '_pedidos', 'select=*&order=criado_em.desc')
  } catch (e: any) {
    const naoExiste = /PGRST205|42P01|does not exist|Could not find/i.test(String(e?.message))
    return { ok: false, motivo: naoExiste ? `a tabela ${x.tabela}_pedidos ainda não existe no banco` : 'não deu pra ler os pedidos agora', pedidos: [] as any[], eventos: [] as any[] }
  }
  let eventosB: any[] = []
  try {
    eventosB = await tudoDe(x.tabela + '_eventos', `tipo=in.(${Object.keys(ETAPA_EXT).join(',')})&select=criado_em,tipo,pedido_id,visitante:detalhe->>visitante,teste:detalhe->>teste,conteudo:detalhe->>utm_content&order=criado_em.asc`, 300000)
  } catch { eventosB = [] }
  const pedidos = pedidosB.map(p => {
    const o = p.origem && typeof p.origem === 'object' ? p.origem : {}
    const nome = p.contato && typeof p.contato === 'object' ? p.contato.nome : null
    return {
      id: p.id, codigo: p.codigo, criado_em: p.criado_em, status: p.pago_em && !desfeito(p.status) ? 'pago' : p.status, etapa: p.status, tipo: ehUpsell(x, p) ? 'upsell' : x.id, bump: false, preco: +p.preco || 0,
      ...(ehUpsell(x, p) ? { upsell: true, ligado: ligadoDe(p) } : {}),
      pago_em: p.pago_em || null, forma: p.forma_pagamento || null, taxa: p.taxa_gateway == null ? null : +p.taxa_gateway,
      nome: String(nome || '').trim().split(/\s+/)[0] || null,
      teste: ehTeste(o), dono: !!o.dono,
      fonte: o.utm_source || null, campanha: o.utm_campaign || null, conteudo: o.utm_content || null, anuncio: anuncioDe(o.utm_content),
      caminho: x.id,
    }
  })
  const testes = new Set(pedidos.filter(p => p.teste).map(p => p.id))
  const eventos = eventosB
    .filter(e => String(e.teste) !== 'true' && !(e.pedido_id && testes.has(e.pedido_id)) && ETAPA_EXT[e.tipo])
    .map((e, i) => [diaBR(e.criado_em), ETAPA_EXT[e.tipo], String(e.visitante || '').slice(0, 60) || x.tabela + i, anuncioDe(e.conteudo)])
  return { ok: true, motivo: null as string | null, pedidos, eventos }
}

// tudo do banco que o painel precisa (o volume é pequeno: o navegador faz as contas por período, igual ao Recado)
export async function dadosPainel() {
  const [pedidosB, alunosB, chats, quizB, ...ext] = await Promise.all([
    tudo('pedidos', 'select=id,codigo,criado_em,status,tipo,bump,preco,pago_em,forma_pagamento,taxa_gateway,origem,aluno_id,nome:contato->>nome&order=criado_em.desc'),
    tudo('alunos', 'select=id,criado_em,nome,bump,pedido_id,progresso,resultado,mensagens_usadas,ramo:perfil->>ramo,cidade:perfil->>cidade&order=criado_em.desc'),
    tudo('eventos', 'tipo=eq.chat&select=criado_em,aluno_id,custo:detalhe->>custo_usd&order=criado_em.asc', 200000),
    tudo('eventos', 'tipo=eq.quiz&select=criado_em,etapa:detalhe->>etapa,visitante:detalhe->>visitante,conteudo:detalhe->>utm_content,teste:detalhe->>teste&order=criado_em.asc', 300000),
    ...EXTERNOS.map(dadosExterno),
  ])
  const testes = new Set(pedidosB.filter(p => ehTeste(p.origem)).map(p => p.id))
  const pedidos = pedidosB.map(p => {
    const o = p.origem || {}
    return {
      id: p.id, codigo: p.codigo, criado_em: p.criado_em, status: p.status, tipo: p.tipo, bump: !!p.bump, preco: +p.preco || 0,
      pago_em: p.pago_em, forma: p.forma_pagamento, taxa: p.taxa_gateway == null ? null : +p.taxa_gateway,
      nome: String(p.nome || '').trim().split(/\s+/)[0] || null,   // só o primeiro nome (sem e-mail, WhatsApp ou CPF)
      teste: ehTeste(o), dono: !!o.dono,
      fonte: o.utm_source || null, campanha: o.utm_campaign || null, conteudo: o.utm_content || null, anuncio: anuncioDe(o.utm_content),
      caminho: caminhoDe(o),
    }
  })
  const camPed = new Map(pedidos.map(p => [p.id, p.caminho]))
  const demo = (a: any) => /demonstra/i.test(String(a.nome || ''))
  const alunos = alunosB.map(a => {
    const prog = a.progresso || {}, feitas = MISSOES.filter(m => prog[m.id]?.concluida_em).map(m => m.id)
    const r = a.resultado || {}
    return {
      id: a.id, criado_em: a.criado_em, bump: !!a.bump, feitas, mensagens: +a.mensagens_usadas || 0, ramo: a.ramo || null, cidade: a.cidade || null,
      resultado: { enviados: +r.enviados || 0, responderam: +r.responderam || 0, vendas: +r.vendas || 0, valor: +r.valor || 0 },
      fora: demo(a) ? 'demonstração' : (a.pedido_id && testes.has(a.pedido_id)) ? 'teste' : null,
      caminho: (a.pedido_id && camPed.get(a.pedido_id)) || null,   // site ou quiz (o pedido que deu o acesso)
    }
  })
  // custo da IA por aluno e por dia (US$); quem é de teste/demonstração vai separado
  const foraIds = new Set(alunos.filter(a => a.fora).map(a => a.id))
  const ia = new Map<string, { dia: string; aluno_id: string; usd: number; msgs: number }>()
  for (const c of chats) {
    const dia = diaBR(c.criado_em), k = dia + '|' + c.aluno_id
    const x = ia.get(k) || { dia, aluno_id: c.aluno_id, usd: 0, msgs: 0 }
    x.usd += +c.custo || 0; x.msgs++; ia.set(k, x)
  }
  const iaDia = [...ia.values()].map(x => ({ ...x, usd: +x.usd.toFixed(5), fora: foraIds.has(x.aluno_id) }))
  // funil do quiz: cada evento vira [dia, etapa, visitante, anúncio]; o de teste fica fora; etapa fora do contrato é ignorada.
  // Sem visitante (não deveria acontecer), o evento conta como uma pessoa só dele.
  const quiz = quizB
    .filter(e => String(e.teste) !== 'true' && ETAPAS_QUIZ.includes(String(e.etapa)))
    .map((e, i) => [diaBR(e.criado_em), String(e.etapa), String(e.visitante || '').slice(0, 60) || 'ev' + i, anuncioDe(e.conteudo)])
  // produtos novos: os pedidos entram na mesma lista (caminho = a oferta); o estado de cada um vai em "externos"
  const externos: Record<string, { ok: boolean; motivo: string | null; eventos: any[] }> = {}
  EXTERNOS.forEach((x, i) => { externos[x.id] = { ok: ext[i].ok, motivo: ext[i].motivo, eventos: ext[i].eventos } })
  return { pedidos: [...pedidos, ...ext.flatMap(e => e.pedidos)], alunos, iaDia, quiz, externos }
}

// ---------- Meta ao vivo (cache de 3 min por período) ----------
const cache = new Map<string, { em: number; v: any }>()
// de qual oferta é a linha da Meta: primeiro pelo id da campanha; sem id configurado, pelo nome
export function ofertaDaCampanha(id: string, nome: string): Oferta | null {
  if (id === cdvPainel.campanha) return 'site'
  if (id === cdvPainel.campanhaQuiz) return 'quiz'
  for (const x of EXTERNOS) if (x.campanha && id === x.campanha) return x.id
  const n = String(nome || '')
  for (const x of EXTERNOS) if (!x.campanha && x.nomeCampanha(n)) return x.id
  if (/clientes de volta/i.test(n)) return /quiz/i.test(n) ? 'quiz' : 'site'
  return null
}

const zera = () => ({ gasto: 0, impressoes: 0, cliques: 0, cliquesLink: 0, visitas: 0, checkoutsMeta: 0, comprasMeta: 0 })
const zeraTodas = () => Object.fromEntries(OFERTAS.map(k => [k, zera()])) as Record<Oferta, ReturnType<typeof zera>>
const soma = (a: any, l: AnuncioDia) => { a.gasto += l.gasto; a.impressoes += l.impressoes; a.cliques += l.cliques; a.cliquesLink += l.cliques_link; a.visitas += l.visitas; a.checkoutsMeta += l.checkouts; a.comprasMeta += l.compras; return a }

export async function metaPainel(desde: string, ate: string) {
  const chave = desde + '|' + ate, c = cache.get(chave)
  if (c && Date.now() - c.em < 180e3) return c.v
  if (!process.env.FB_ADS_TOKEN) return { ok: false, erro: 'gasto indisponível: falta a chave da Meta (FB_ADS_TOKEN) neste servidor', dias: [], anuncios: [] }
  const r = await getAnunciosDia(cdvPainel.conta, desde, ate)
  if (!r.ok) return { ok: false, erro: r.error || 'falha ao ler a Meta', dias: [], anuncios: [] }
  // dias: total de todas as ofertas, e cada uma em d.o[oferta]; porOferta: o período inteiro de cada uma; anuncios: cada anúncio com a oferta
  const dias = new Map<string, any>(), ads = new Map<string, any>(), porOferta = zeraTodas()
  const campanhas = new Map<string, { id: string; nome: string; oferta: Oferta }>()
  for (const l of r.linhas) {
    const of = ofertaDaCampanha(l.campaign_id, l.campaign_name)
    if (!of) continue
    campanhas.set(l.campaign_id, { id: l.campaign_id, nome: l.campaign_name, oferta: of })
    const d = dias.get(l.data) || { dia: l.data, ...zera(), o: zeraTodas() }
    soma(d, l); soma(d.o[of], l); dias.set(l.data, d)
    soma(porOferta[of], l)
    ads.set(l.ad_id, soma(ads.get(l.ad_id) || { id: l.ad_id, nome: l.ad_name, conjunto: l.adset_name, campanha: l.campaign_name, oferta: of, caminho: of, anuncio: anuncioDe(l.ad_name.replace(/^CDV\s*/i, '')) || anuncioDe(l.ad_name), ...zera() }, l))
  }
  const arred = (x: any) => ({ ...x, gasto: +x.gasto.toFixed(2) })
  const arredTodas = (o: Record<string, any>) => Object.fromEntries(OFERTAS.map(k => [k, arred(o[k])]))
  const po = arredTodas(porOferta)
  const v = {
    ok: true, desde, ate, lidoEm: new Date().toISOString(),
    dias: [...dias.values()].map(d => ({ ...arred(d), o: arredTodas(d.o) })).sort((a, b) => a.dia.localeCompare(b.dia)),
    anuncios: [...ads.values()].map(arred).sort((a, b) => String(a.nome).localeCompare(String(b.nome))),
    porOferta: po,
    porCaminho: { site: po.site, quiz: po.quiz },   // o nome antigo (teste A/B site x quiz), mantido
    campanhas: [...campanhas.values()],
    linhasConta: r.linhas.length,
  }
  cache.set(chave, { em: Date.now(), v })
  if (cache.size > 40) cache.delete(cache.keys().next().value as string)
  return v
}

export const missoesPainel = () => MISSOES.map(m => ({ id: m.id, numero: m.numero, titulo: m.titulo, extra: !!m.bump }))
// o que o navegador precisa de cada oferta (nome e preço) pra montar o seletor e a comparação
export const ofertasPainel = (precoCdv: number) => [
  { id: 'site', nome: 'Clientes de Volta · site', curto: 'CdV · site', preco: precoCdv, cdv: true },
  { id: 'quiz', nome: 'Clientes de Volta · quiz', curto: 'CdV · quiz', preco: precoCdv, cdv: true },
  ...EXTERNOS.map(x => ({ id: x.id, nome: x.id === 'raiox' ? 'Raio-X' : x.id === 'estrelas' ? 'Mais estrelas' : x.nome, completo: x.nome, curto: x.id === 'raiox' ? 'Raio-X' : x.id === 'estrelas' ? 'Estrelas' : 'Datas', preco: x.preco, cdv: false })),
]
