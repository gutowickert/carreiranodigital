// Clientes de Volta (13/12/2026): leitura do painel do produto (funil, dinheiro, anúncios, alunos), no jeito do painel do Recado.
// SÓ LÊ: nada aqui grava no banco. Usado por app/api/clientesdevolta/painel/route.ts (senha do painel).
// Fica de fora de tudo: pedido com origem.teste (ou cortesia), aluno de demonstração (nome com "demonstração") e aluno de pedido de teste.
// A Meta é lida ao vivo (com cache curto em memória), pela mesma chave da escola (FB_ADS_TOKEN) que o Recado usa.
// 13/12: teste A/B site x quiz. Lê as duas campanhas (site e quiz), marca o caminho de cada pedido e manda os eventos do quiz pro funil.
import { getAnunciosDia, type AnuncioDia } from '@/lib/meta-ads'
import { MISSOES } from './metodo'

// ---------- regras que dá pra trocar sem código (variáveis na Vercel) ----------
export const cdvPainel = {
  zero: process.env.CDV_PAINEL_ZERO || '2026-12-12',                       // o produto entrou no ar em 12/12 ("Tudo" começa aqui)
  dolar: +(process.env.CDV_DOLAR || 5.5),                                  // cotação fixa pra converter o custo da IA (US$) em R$
  impostoPct: +(process.env.CDV_IMPOSTO_PCT || 6),                         // imposto estimado sobre o faturamento
  conta: process.env.CDV_META_CONTA || '1294787635603943',                 // conta de anúncios
  campanha: process.env.CDV_META_CAMPANHA || '120254716746720472',         // "Clientes de Volta · R$ 97 · Brasil sem RS · VENDAS · site"
  // 13/12 (teste A/B site x quiz): a campanha do quiz (os mesmos 3 vídeos, com link pra /clientesdevolta/quiz) e o dia em que ela entrou no ar
  campanhaQuiz: process.env.CDV_META_CAMPANHA_QUIZ || '120254718265090472',
  quizInicio: process.env.CDV_QUIZ_INICIO || '2026-12-13',
}

export const senhaPainel = () => process.env.CDV_PAINEL_SENHA || process.env.RECADO_PAINEL_SENHA || ''

// ---------- banco (só leitura, paginado de 1000 em 1000) ----------
const U = () => process.env.NEXT_PUBLIC_SUPABASE_URL as string
const K = () => process.env.SUPABASE_SERVICE_ROLE_KEY as string
async function tudo(tab: string, q: string, max = 20000): Promise<any[]> {
  const out: any[] = []
  for (let o = 0; o < max; o += 1000) {
    const r = await fetch(`${U()}/rest/v1/cdv_${tab}?${q}&offset=${o}&limit=1000`, { cache: 'no-store', headers: { apikey: K(), Authorization: 'Bearer ' + K() } })
    if (!r.ok) throw new Error(`banco ${r.status}: ${(await r.text()).slice(0, 200)}`)
    const l = await r.json(); out.push(...l)
    if (l.length < 1000) break
  }
  return out
}

const diaBR = (t: string | number | Date) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const ehTeste = (o: any) => !!(o && (o.teste || o.cortesia))
const anuncioDe = (s: unknown) => { const m = String(s || '').toUpperCase().match(/\bV\s?(\d)\b/); return m ? 'V' + m[1] : null }   // "CDV V2 ..." ou utm_content=V2
// teste A/B: por qual caminho o pedido veio. O campo origem.caminho manda; pedido antigo sem ele vira quiz pela utm do quiz; o resto é site.
const caminhoDe = (o: any): 'site' | 'quiz' => o?.caminho === 'quiz' || o?.caminho === 'site' ? o.caminho
  : (o?.utm_term === 'quiz' || o?.utm_campaign === 'clientesdevolta-quiz') ? 'quiz' : 'site'
// as etapas do quiz, na ordem (eventos tipo 'quiz' com detalhe.etapa; o contrato é fixo)
export const ETAPAS_QUIZ = ['abriu', 'comecou', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'resultado', 'oferta', 'checkout']

// tudo do banco que o painel precisa (o volume é pequeno: o navegador faz as contas por período, igual ao Recado)
export async function dadosPainel() {
  const [pedidosB, alunosB, chats, quizB] = await Promise.all([
    tudo('pedidos', 'select=id,codigo,criado_em,status,tipo,bump,preco,pago_em,forma_pagamento,taxa_gateway,origem,aluno_id,nome:contato->>nome&order=criado_em.desc'),
    tudo('alunos', 'select=id,criado_em,nome,bump,pedido_id,progresso,resultado,mensagens_usadas,ramo:perfil->>ramo,cidade:perfil->>cidade&order=criado_em.desc'),
    tudo('eventos', 'tipo=eq.chat&select=criado_em,aluno_id,custo:detalhe->>custo_usd&order=criado_em.asc', 200000),
    tudo('eventos', 'tipo=eq.quiz&select=criado_em,etapa:detalhe->>etapa,visitante:detalhe->>visitante,conteudo:detalhe->>utm_content,teste:detalhe->>teste&order=criado_em.asc', 300000),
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
  const demo = (a: any) => /demonstra/i.test(String(a.nome || ''))
  const alunos = alunosB.map(a => {
    const prog = a.progresso || {}, feitas = MISSOES.filter(m => prog[m.id]?.concluida_em).map(m => m.id)
    const r = a.resultado || {}
    return {
      id: a.id, criado_em: a.criado_em, bump: !!a.bump, feitas, mensagens: +a.mensagens_usadas || 0, ramo: a.ramo || null, cidade: a.cidade || null,
      resultado: { enviados: +r.enviados || 0, responderam: +r.responderam || 0, vendas: +r.vendas || 0, valor: +r.valor || 0 },
      fora: demo(a) ? 'demonstração' : (a.pedido_id && testes.has(a.pedido_id)) ? 'teste' : null,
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
  return { pedidos, alunos, iaDia, quiz }
}

// ---------- Meta ao vivo (cache de 3 min por período) ----------
const cache = new Map<string, { em: number; v: any }>()
const ehCdv = (l: AnuncioDia) => l.campaign_id === cdvPainel.campanha || l.campaign_id === cdvPainel.campanhaQuiz || /clientes de volta/i.test(l.campaign_name)
// a linha da Meta é do quiz se for a campanha do quiz (ou, outra campanha do produto, com "quiz" no nome); o resto é site
const caminhoMeta = (l: AnuncioDia): 'site' | 'quiz' => l.campaign_id === cdvPainel.campanhaQuiz ? 'quiz' : l.campaign_id === cdvPainel.campanha ? 'site' : /quiz/i.test(l.campaign_name) ? 'quiz' : 'site'

export async function metaPainel(desde: string, ate: string) {
  const chave = desde + '|' + ate, c = cache.get(chave)
  if (c && Date.now() - c.em < 180e3) return c.v
  if (!process.env.FB_ADS_TOKEN) return { ok: false, erro: 'gasto indisponível: falta a chave da Meta (FB_ADS_TOKEN) neste servidor', dias: [], anuncios: [] }
  const r = await getAnunciosDia(cdvPainel.conta, desde, ate)
  if (!r.ok) return { ok: false, erro: r.error || 'falha ao ler a Meta', dias: [], anuncios: [] }
  const linhas = r.linhas.filter(ehCdv)
  const zera = () => ({ gasto: 0, impressoes: 0, cliques: 0, cliquesLink: 0, visitas: 0, checkoutsMeta: 0, comprasMeta: 0 })
  const soma = (a: any, l: AnuncioDia) => { a.gasto += l.gasto; a.impressoes += l.impressoes; a.cliques += l.cliques; a.cliquesLink += l.cliques_link; a.visitas += l.visitas; a.checkoutsMeta += l.checkouts; a.comprasMeta += l.compras; return a }
  // dias: as duas campanhas somadas (o topo e o "Dinheiro" usam o total); porCaminho: site e quiz separados (teste A/B)
  const dias = new Map<string, any>(), ads = new Map<string, any>(), porCaminho: Record<'site' | 'quiz', any> = { site: zera(), quiz: zera() }
  for (const l of linhas) {
    const cam = caminhoMeta(l)
    dias.set(l.data, soma(dias.get(l.data) || { dia: l.data, ...zera() }, l))
    soma(porCaminho[cam], l)
    ads.set(l.ad_id, soma(ads.get(l.ad_id) || { id: l.ad_id, nome: l.ad_name, conjunto: l.adset_name, caminho: cam, anuncio: anuncioDe(l.ad_name.replace(/^CDV\s*/i, '')) || anuncioDe(l.ad_name), ...zera() }, l))
  }
  const arred = (x: any) => ({ ...x, gasto: +x.gasto.toFixed(2) })
  const v = { ok: true, desde, ate, lidoEm: new Date().toISOString(), dias: [...dias.values()].map(arred).sort((a, b) => a.dia.localeCompare(b.dia)), anuncios: [...ads.values()].map(arred).sort((a, b) => String(a.nome).localeCompare(String(b.nome))),
    porCaminho: { site: arred(porCaminho.site), quiz: arred(porCaminho.quiz) }, linhasConta: r.linhas.length }
  cache.set(chave, { em: Date.now(), v })
  if (cache.size > 40) cache.delete(cache.keys().next().value as string)
  return v
}

export const missoesPainel = () => MISSOES.map(m => ({ id: m.id, numero: m.numero, titulo: m.titulo, extra: !!m.bump }))
