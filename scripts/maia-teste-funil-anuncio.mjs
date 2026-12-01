// Maia: o FUNIL DO ANÚNCIO que leva pro site (01/12, painel do dono da Lotérica do Zart). Modo local, sem banco nem Meta.
//   - a Maia lê o código do site (#Z…) na mensagem, confere no rastro e marca o lead (origem 'anuncio' + evento 'site')
//   - o funil: cliques (Meta) → chegou na página (site) → WhatsApp (site) → conversou (Maia) → comprou (Maia), com as taxas
//   - o bloco de tráfego: investido, custo por chegada no WhatsApp, vendas do anúncio e a lista por anúncio (Meta de mentira)
// Uso: node scripts/maia-teste-funil-anuncio.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/funil-anuncio'
process.env.MAIA_LOCAL = '1'; process.env.MAIA_LOCAL_PASTA = PASTA; process.chdir(RAIZ)
delete process.env.MAIA_META_REAL
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const F = await jiti.import(path.join(RAIZ, 'lib/maia/funil-anuncio.ts'))
const A = await jiti.import(path.join(RAIZ, 'lib/maia/atendente.ts'))
const FU = await jiti.import(path.join(RAIZ, 'lib/maia/funil.ts'))
let ok = 0, n = 0; const c = (x, m) => { n++; if (x) ok++; console.log((x ? '✔ ' : '✘ ') + m) }

// 1) o código na mensagem
c(F.codigoDoSite('Oi! Vi o anúncio do bolão da Mega da Virada e quero saber das cotas. #ZMMHFP') === 'ZMMHFP', 'lê o código do fim da mensagem do botão')
c(F.codigoDoSite('quero cota #zmmhfp') === null, 'minúsculo não é o código do site')
c(F.codigoDoSite('#MEGA') === null && F.codigoDoSite('#ZMMHFPX') === null, 'tamanho errado não é código')
c(F.codigoDoSite('#ZAAAA1 e depois #ZBBBB2') === 'ZBBBB2', 'com dois códigos, vale o último')

// 2) o negócio com site do anúncio e o rastro do site
const site = 'https://lotericadozart.com.br/bolao/?utm_source=meta&utm_medium=pago&utm_campaign=maia-zart'
const neg = await db.insere('negocios', { nome: 'Lotérica Teste', dono_whatsapp: '5551900000001', status: 'ativo', plano: 'completa', meta: { anuncio: { site } } })
const outro = await db.insere('negocios', { nome: 'Sem site', dono_whatsapp: '5551900000002', status: 'ativo', plano: 'completa' })
const agora = Date.now(), em = (min) => new Date(agora - min * 60e3).toISOString()
const ad = { utm_source: 'meta', utm_medium: 'pago', utm_campaign: 'maia-zart', fbclid: 'fb1' }
const url = 'https://lotericadozart.com.br/bolao/?utm_source=meta'
const evs = [
  { evento: 'page_view', visitor_id: 'vA', ref: 'ZAAAA2', url, ...ad, criado_em: em(50) },
  { evento: 'page_view', visitor_id: 'vA', ref: 'ZAAAA2', url, ...ad, criado_em: em(45) },   // voltou: conta 1 pessoa
  { evento: 'clique_whatsapp', visitor_id: 'vA', ref: 'ZAAAA2', url, ...ad, criado_em: em(44) },
  { evento: 'clique_whatsapp', visitor_id: 'vA', ref: 'ZAAAA2', url, ...ad, criado_em: em(44) }, // o mesmo toque repetido
  { evento: 'page_view', visitor_id: 'vC', ref: 'ZCCCC3', url, ...ad, criado_em: em(40) },
  { evento: 'clique_whatsapp', visitor_id: 'vC', ref: 'ZCCCC3', url, ...ad, criado_em: em(39) },
  { evento: 'page_view', visitor_id: 'vD', ref: 'ZDDDD4', url, ...ad, criado_em: em(35) },
  { evento: 'page_view', visitor_id: 'vB', ref: 'ZBBBB5', url: 'https://lotericadozart.com.br/', utm_source: 'ig', fbclid: 'fb2', criado_em: em(30) },   // orgânico (Instagram)
  { evento: 'clique_whatsapp', visitor_id: 'vB', ref: 'ZBBBB5', url: 'https://lotericadozart.com.br/', utm_source: 'ig', criado_em: em(29) },
  { evento: 'page_view', visitor_id: 'vX', ref: 'ZXXXX6', url: 'https://outrosite.com.br/', ...ad, criado_em: em(20) },   // outro site
  { evento: 'page_view', visitor_id: 'vV', ref: 'ZVVVV7', url, ...ad, criado_em: new Date(agora - 40 * 86400e3).toISOString() },   // fora dos 30 dias
]
fs.mkdirSync(path.join(RAIZ, PASTA), { recursive: true })
fs.writeFileSync(path.join(RAIZ, PASTA, 'site_eventos.json'), JSON.stringify(evs))

// 3) a Maia recebe as mensagens
const r1 = await A.recebeDoCliente(neg, { telefone: '5551988880001', nome: 'Ana', texto: 'Oi! Vi o anúncio do bolão da Mega da Virada e quero saber das cotas. #ZAAAA2', wamid: 'w1' })
c(r1.lead.origem === 'anuncio', `quem veio do anúncio pelo site nasce com origem anúncio (${r1.lead.origem})`)
let evA = await db.lista('lead_eventos', { lead_id: r1.lead.id, tipo: 'site' })
c(evA.length === 1 && evA[0].detalhe.ref === 'ZAAAA2' && evA[0].detalhe.anuncio === true && evA[0].detalhe.utm_campaign === 'maia-zart' && evA[0].detalhe.clicou_whatsapp, 'o lead ganha o evento "site" com o código, a campanha e "veio do anúncio"')
await A.recebeDoCliente(neg, { telefone: '5551988880001', nome: 'Ana', texto: 'Mandei de novo #ZAAAA2', wamid: 'w2' })
evA = await db.lista('lead_eventos', { lead_id: r1.lead.id, tipo: 'site' })
c(evA.length === 1, 'o mesmo código de novo não repete o evento')
const r2 = await A.recebeDoCliente(neg, { telefone: '5551988880002', nome: 'Bia', texto: 'Oi! Vim pelo site e quero saber dos bolões. #ZBBBB5', wamid: 'w3' })
const evB = await db.lista('lead_eventos', { lead_id: r2.lead.id, tipo: 'site' })
c(r2.lead.origem !== 'anuncio' && evB.length === 1 && evB[0].detalhe.anuncio === false, `quem veio do Instagram pelo site fica marcado do site, mas não do anúncio (origem ${r2.lead.origem})`)
const r3 = await A.recebeDoCliente(neg, { telefone: '5551988880003', nome: 'Caio', texto: 'tem bolão? #PROMO2', wamid: 'w4' })
c(r3.lead.origem === 'organico' && !(await db.lista('lead_eventos', { lead_id: r3.lead.id, tipo: 'site' })).length, 'código que o site nunca viu não vira origem')
const r4 = await A.recebeDoCliente(neg, { telefone: '5551988880004', nome: 'Duda', texto: 'oi #ZXXXX6', wamid: 'w5' })
c(!(await db.lista('lead_eventos', { lead_id: r4.lead.id, tipo: 'site' })).length, 'código de visita em outro site não conta')
const r5 = await A.recebeDoCliente(neg, { telefone: '5551988880005', nome: 'Edu', texto: 'Oi! Vi o anúncio #ZCCCC3', wamid: 'w6' })
await FU.ganhou(r1.lead, 150, 'cota Mega da Virada', 'dono')
await FU.ganhou(r2.lead, 40, 'cota', 'dono')   // venda de quem veio do Instagram: não é do anúncio

// 4) o funil (sem Meta: cliques ficam "—")
const fx = await F.funilDoAnuncio(neg, '7d')
const e = Object.fromEntries(fx.etapas.map(x => [x.chave, x]))
c(fx.disponivel && e.cliques.n === null && e.cliques.fonte === 'pela Meta', 'sem a Meta: cliques ficam sem número, com a fonte dita')
c(e.pagina.n === 3 && e.pagina.fonte === 'pelo site', `chegou na página: 3 pessoas do anúncio (deu ${e.pagina.n}; sem Instagram, outro site ou fora do período)`)
c(e.whatsapp.n === 2 && e.whatsapp.taxa === 66.7, `WhatsApp: 2 pessoas, 66,7% da página (deu ${e.whatsapp.n}, ${e.whatsapp.taxa}%)`)
c(e.conversou.n === 2 && e.conversou.taxa === 100 && e.conversou.fonte === 'pela Maia', `conversou: 2 com o código do anúncio (deu ${e.conversou.n})`)
c(e.comprou.n === 1 && e.comprou.valor === 150 && e.comprou.taxa === 50, `comprou: 1, R$ 150, 50% de quem conversou (deu ${e.comprou.n}, ${e.comprou.valor})`)
c(fx.trafego.whatsapp === 2 && fx.trafego.vendas === 1 && fx.trafego.vendido === 150 && fx.trafego.investido === null && fx.trafego.retorno === null, 'tráfego: 2 no WhatsApp, 1 venda do anúncio de R$ 150 (a do Instagram fica de fora), sem investido sem a Meta')
c(r5.lead.origem === 'anuncio', 'o 2º contato do anúncio também nasce como anúncio')
const fh = await F.funilDoAnuncio(neg, 'hoje', { agora })
c(fh.periodo === 'hoje' && fh.desde === fh.ate, 'hoje: um dia só (o do Brasil)')
const fd = await F.funilDoAnuncio(neg, 'desde')
c(/quando a Maia começou/.test(fd.rotulo), 'desde que ligou: rótulo com a data em que a Maia começou')
const f30 = await F.funilDoAnuncio(neg, '30d')
c(f30.etapas[1].n === 3, '30 dias: a visita de 40 dias atrás fica de fora')
const so = await F.funilDoAnuncio(outro, '7d')
c(so.disponivel === false, 'negócio sem site do anúncio: o funil não aparece')

// 5) as contas puras
c(F.taxa(0, 5) === null && F.taxa(null, 5) === null && F.taxa(10, 3) === 30, 'taxa: sem a etapa anterior não tem %')
c(F.doAnuncio({ utm_source: 'meta', utm_medium: 'pago', utm_campaign: 'maia-zart' }, F.siteDoFunil(neg)) && !F.doAnuncio({ utm_source: 'meta', utm_medium: 'organico', utm_campaign: 'maia-zart' }, F.siteDoFunil(neg)), 'do anúncio = os utm do link do anúncio batem')
c(F.doAnuncio({ fbclid: 'x' }, { utm: {} }) && !F.doAnuncio({}, { utm: {} }), 'link sem utm: vale o fbclid')

// 6) a Meta (de mentira): cliques, investido e a lista por anúncio da campanha mais recente
await db.insere('campanhas', { negocio_id: neg.id, nome: 'MAIA · velha', status: 'pausada', publico: { site }, meta_campaign_id: 'C1', meta_ad_ids: ['A1'], peca_ids: [], simulada: false, criado_em: em(3000) })
const p1 = await db.insere('pecas', { negocio_id: neg.id, tipo: 'anuncio_video', status: 'no_ar', titulo: 'v1', gancho: 'Bolão da Virada com a turma' })
const p2 = await db.insere('pecas', { negocio_id: neg.id, tipo: 'anuncio_video', status: 'no_ar', titulo: 'v2', gancho: 'Cota a partir de R$ 20' })
await db.insere('campanhas', { negocio_id: neg.id, nome: 'MAIA · nova', status: 'ativa', publico: { site }, meta_campaign_id: 'C2', meta_ad_ids: ['B1', 'B2'], peca_ids: [p1.id, p2.id], simulada: false })
await db.atualiza('negocios', { id: neg.id }, { meta: { anuncio: { site }, ad_account_id: 'act_9' } })
const negM = await db.um('negocios', { id: neg.id })
process.env.MAIA_META_REAL = '1'
const fetchReal = globalThis.fetch
const pedidos = []
globalThis.fetch = async (u, o) => {
  const s = String(u)
  if (!s.startsWith('https://graph.facebook.com/')) return fetchReal(u, o)
  pedidos.push(s)
  const U = new URL(s)
  const json = (d) => new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json' } })
  if (U.pathname.endsWith('/act_9/insights')) return json({ data: [
    { campaign_id: 'C2', campaign_name: 'MAIA · nova', ad_id: 'B1', ad_name: 'MAIA · nova · v1', spend: '30.00', inline_link_clicks: '40', actions: [{ action_type: 'landing_page_view', value: '30' }, { action_type: 'offsite_conversion.fb_pixel_contact', value: '6' }] },
    { campaign_id: 'C2', campaign_name: 'MAIA · nova', ad_id: 'B2', ad_name: 'MAIA · nova · v2', spend: '10.00', inline_link_clicks: '10', actions: [{ action_type: 'landing_page_view', value: '5' }] },
    { campaign_id: 'C0', campaign_name: 'MAIA · apagada do banco', ad_id: 'Z1', ad_name: 'MAIA · antiga · Vídeo da Mega', spend: '5.00', inline_link_clicks: '6', actions: [{ action_type: 'landing_page_view', value: '4' }] },
    { campaign_id: 'C9', campaign_name: 'Impulsionar publicação', ad_id: 'Q1', ad_name: 'post', spend: '50.00', inline_link_clicks: '99', actions: [] },
    { campaign_id: 'C8', campaign_name: 'MAIA · conversas no WhatsApp', ad_id: 'W1', ad_name: 'wa', spend: '20.00', inline_link_clicks: '30', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '3' }] },
  ] })
  if (U.pathname.endsWith('/C2/ads')) return json({ data: [
    { id: 'B1', name: 'MAIA · nova · v1', effective_status: 'ACTIVE' },
    { id: 'B2', name: 'MAIA · nova · v2', effective_status: 'DISAPPROVED', ad_review_feedback: { global: { LOTTERY: 'Jogos de azar' } } },
  ] })
  return json({ data: [] })
}
const fm = await F.funilDoAnuncio(negM, '7d')
globalThis.fetch = fetchReal
const em2 = Object.fromEntries(fm.etapas.map(x => [x.chave, x]))
c(em2.cliques.n === 56 && fm.trafego.investido === 45, `cliques e investido só das campanhas de site da Maia, inclusive a apagada do banco (deu ${em2.cliques.n} cliques, R$ ${fm.trafego.investido})`)
c(pedidos.some(p => /time_range=/.test(decodeURIComponent(p)) && /level=ad/.test(p)), 'a Meta é lida no mesmo período, por anúncio')
c(fm.trafego.custo_whatsapp === 22.5 && fm.trafego.retorno === 3.33, `custo por chegada no WhatsApp R$ 22,50 e retorno 3,33 (deu ${fm.trafego.custo_whatsapp}, ${fm.trafego.retorno})`)
const an = fm.trafego.anuncios
c(an.length === 3 && an[0].nome === 'Bolão da Virada com a turma' && an[0].situacao === 'no ar' && an[0].whatsapp === 6 && an[0].custo_whatsapp === 5, 'por anúncio: nome amigável (o gancho), no ar, 6 no WhatsApp, R$ 5 cada')
c(an[1].nome === 'Cota a partir de R$ 20' && an[1].situacao === 'reprovado' && /loteria/.test(an[1].motivo) && !/Meta:/.test(an[1].motivo), `reprovado com motivo simples (${an[1].motivo})`)
c(an[2].nome === 'Vídeo da Mega' && an[2].situacao === 'campanha anterior', 'anúncio de campanha anterior aparece com o nome curto')
c(!/ctr|cpm|cpc/i.test(JSON.stringify(fm.trafego)), 'o bloco do dono não tem CTR, CPM nem CPC')
c(an[0].fonte === 'pelo Facebook', 'sem o id do anúncio no link, o "no WhatsApp" por anúncio é o do Facebook (e diz isso)')
const ps = F.porAnuncioDoSite(an, [...evs, { evento: 'clique_whatsapp', visitor_id: 'vA', url, ...ad, utm_content: 'B1' }, { evento: 'clique_whatsapp', visitor_id: 'vA', url, ...ad, utm_content: 'B1' }, { evento: 'clique_whatsapp', visitor_id: 'vC', url, ...ad, utm_content: 'B2' }], F.siteDoFunil(negM))
c(ps[0].whatsapp === 1 && ps[0].fonte === 'pelo site' && ps[0].custo_whatsapp === 30 && ps[1].whatsapp === 1, 'com o id do anúncio no link (utm_content), o por anúncio vem do site e bate com o total')
delete process.env.MAIA_META_REAL

fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
console.log(`${ok}/${n}`); process.exit(ok === n ? 0 : 1)
