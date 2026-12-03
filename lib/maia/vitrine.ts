// Maia: a VITRINE (03/12). Um negócio de DEMONSTRAÇÃO, com dados simulados, pro vendedor (o Rick) mostrar a Maia ao vivo:
// o painel do dono cheio e a conversa no WhatsApp da Maia respondendo como responde a qualquer dono. O primeiro é o
// "Mansinho Banho & Tosa" (pet shop fictício de Lajeado), montado e regerado por scripts/maia-vitrine-mansinho.mts.
//
// COMO UM NEGÓCIO VIRA VITRINE: contexto.demo = { vitrine: '<chave>' } + status 'pausado'.
//   - contexto.demo: o mesmo marcador das amostras da demonstração (demo-amostra.ts). Com ele o negócio já fica FORA da lista
//     de clientes do painel da equipe, do resumo da semana, da análise de 2 em 2 dias, do relatório automático, da estratégia,
//     da pauta, do pedido de material, do aprendizado e do aviso de franquia. O `vitrine` separa da amostra: negociosDemo(),
//     equipeAprova() e a fila da equipe tratam a vitrine à parte.
//   - status 'pausado': as rotinas de cliente pulam (retomada, "fechou?", conversa que volta pra Maia, cobrança, stories,
//     pauta, bolões, recado pra base). O dono continua falando com a Maia normalmente (negocioDoTelefone aceita pausado).
//   - sem wa_phone_id, sem meta.ad_account_id, sem meta.page_id, sem meta.financeiro: nada sai pro WhatsApp do negócio, pra
//     Meta (campanha, CAPI, post) nem pro Asaas.
//   - os "clientes" têm telefone 55000... (simulado: canal.ts nunca manda nada pra eles).
// O QUE A VITRINE MUDA NO FLUXO (o resto é o fluxo normal de qualquer dono):
//   - avisaEquipe (canal.ts): só anota o evento; nada vai pro celular da equipe.
//   - a revisão da equipe é SIMULADA: a peça que a oficina entrega e a análise pronta vão direto pro dono (pecas.ts, relatorios.ts).
//   - o 👍 do dono "liga" uma campanha SIMULADA (aprovacao.ts): a peça fica "no ar" no painel, nada vai pra Meta.
//   - o pedido de verba é simulado (pendencias.ts): não vira pendência da equipe.
//   - o painel mostra a vitrine como negócio ligado (WhatsApp conectado, campanhas sem a etiqueta "teste") e o funil do anúncio
//     sai dos números simulados (funilDaVitrine).
//   - o link fixo do painel (/api/maia/painel?acao=vitrine&v=<chave>) abre a vitrine sem pedir o link pra Maia.
import { maiaDb as db } from './db'

export const ehVitrine = (neg: any) => !!neg?.contexto?.demo?.vitrine
export const chaveDaVitrine = (neg: any) => (ehVitrine(neg) ? String(neg.contexto.demo.vitrine) : null)

// o negócio é vitrine? (pelo id; guarda 1 min, porque o avisaEquipe chama muito)
const cache = new Map<string, { em: number; sim: boolean }>()
export async function vitrinePorId(negocio_id: string | null | undefined) {
  if (!negocio_id) return false
  const c = cache.get(negocio_id)
  if (c && Date.now() - c.em < 60e3) return c.sim
  const n = await db.um('negocios', { id: negocio_id }).catch(() => null)
  const sim = ehVitrine(n)
  cache.set(negocio_id, { em: Date.now(), sim })
  return sim
}

export async function vitrinePorChave(chave: string) {
  const k = String(chave || '').trim().toLowerCase()
  if (!/^[a-z0-9-]{2,40}$/.test(k)) return null
  return (await db.lista('negocios')).find(n => ehVitrine(n) && String(n.contexto.demo.vitrine).toLowerCase() === k && n.status !== 'cancelado') || null
}

// a linha que entra no pedido da conversa do dono (dono.ts): ela responde igual, só avisa quando algo seria publicado
export const LINHA_DONO = `MODO DEMONSTRAÇÃO: este negócio é a demonstração da Maia (os clientes e os números são simulados, mas tu respondes exatamente como pra um dono de verdade, com os números do sistema). Na demonstração a revisão da equipe é na hora: o anúncio que tu cria chega aqui pra ele aprovar em 1 ou 2 minutos (diz isso, e não "hoje ainda/amanhã"). Só quando algo iria pro ar ou mexeria em dinheiro (ligar campanha depois do 👍, mudar a verba, mandar recado pra base), diz numa frase curta que na demonstração isso fica simulado e nada sai de verdade. Fora isso, não fala em demonstração.`

// gasto e conversas POR ANÚNCIO por dia (o que a Meta daria). O script da vitrine grava num evento só; relatorios.ts lê daqui
export async function linhasDaVitrine(neg: any): Promise<any[]> {
  const ev = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'vitrine_meta_linhas' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
  return Array.isArray(ev?.detalhe?.linhas) ? ev.detalhe.linhas : []
}

// o 👍 do dono na vitrine (aprovacao.ts, donoAprova): os anúncios aprovados entram numa campanha SIMULADA, já "no ar" no
// painel. Nada vai pra Meta (campanha com simulada = true, sem meta_campaign_id). Post fica só aprovado
export async function publicaNaVitrine(neg: any, pecas: any[]) {
  const ads = pecas.filter(p => /^anuncio_/.test(String(p.tipo)))
  if (!ads.length) return null
  const agora = new Date().toISOString()
  const c = await db.insere('campanhas', { negocio_id: neg.id, nome: `Anúncio novo · ${agora.slice(8, 10)}/${agora.slice(5, 7)}`, status: 'ativa', verba_dia: Math.min(Number(neg.verba_dia) || 10, 10),
    publico: { cidade: neg.cidade || null, raio_km: 8 }, peca_ids: ads.map(p => p.id), meta_ad_ids: ads.map(p => 'vitrine-' + String(p.id).slice(0, 8)), simulada: true, ativada_por: 'vitrine (simulado)', ativada_em: agora })
  for (const p of ads) await db.atualiza('pecas', { id: p.id }, { status: 'no_ar', campanha_id: c.id })
  await db.evento('vitrine_publicacao_simulada', neg.id, { campanha: c.id, pecas: ads.map(p => p.id) })
  return c
}

// ---------- o funil do anúncio no painel do dono (o mesmo formato de funil-anuncio.ts) ----------
// A vitrine anuncia direto pro WhatsApp: cliques (Meta) → conversas no WhatsApp (Meta) → conversaram com a Maia → marcaram → vieram
export async function funilDaVitrine(neg: any, p: string, agora = Date.now()) {
  const { periodoFunil, perFunil, taxa } = await import('./funil-anuncio')
  const per = periodoFunil(perFunil(p), neg, agora)
  const [met, leads, linhas, camps, pecas] = await Promise.all([
    db.lista('metricas_dia', { negocio_id: neg.id }), db.lista('leads', { negocio_id: neg.id }), linhasDaVitrine(neg),
    db.lista('campanhas', { negocio_id: neg.id }), db.lista('pecas', { negocio_id: neg.id }),
  ])
  const r2 = (v: number) => Math.round(v * 100) / 100
  const noDia = (d: any) => String(d).slice(0, 10) >= per.desde && String(d).slice(0, 10) <= per.ate
  const no = (iso: any) => !!iso && iso >= per.de_iso && iso <= per.ate_iso
  const ms = met.filter(m => noDia(m.dia))
  const investido = r2(ms.reduce((s, m) => s + (Number(m.gasto) || 0), 0))
  const cliques = ms.reduce((s, m) => s + (Number(m.cliques) || 0), 0)
  const whatsapp = ms.reduce((s, m) => s + (Number(m.conversas_iniciadas) || 0), 0)
  const doAnuncio = leads.filter(l => l.origem === 'anuncio' || !!l.anuncio_ref)
  const conversou = doAnuncio.filter(l => no(l.criado_em)).length
  const marcou = doAnuncio.filter(l => no(l.criado_em) && ['proposta', 'ganho'].includes(l.etapa)).length
  const vendas = doAnuncio.filter(l => no(l.ganho_em))
  const vendido = r2(vendas.reduce((s, l) => s + (Number(l.valor) || 0), 0))
  const etapas0 = [
    { chave: 'cliques', rotulo: 'Cliques no anúncio', fonte: 'pela Meta', n: cliques, explica: 'vezes que tocaram no anúncio' },
    { chave: 'whatsapp', rotulo: 'Abriram o WhatsApp', fonte: 'pela Meta', n: whatsapp, explica: 'conversas que o anúncio abriu no WhatsApp da loja' },
    { chave: 'conversou', rotulo: 'Conversaram com a Maia', fonte: 'pela Maia', n: conversou, explica: 'mandaram mensagem e viraram contato no funil' },
    { chave: 'marcou', rotulo: 'Marcaram horário', fonte: 'pela Maia', n: marcou, explica: 'desses contatos, os que marcaram banho ou tosa' },
    { chave: 'comprou', rotulo: 'Vieram e pagaram', fonte: 'pela Maia', n: vendas.length, valor: vendido, explica: 'vendas marcadas no período, de quem veio do anúncio' },
  ]
  const etapas = etapas0.map((e, i) => ({ ...e, taxa: i ? taxa(etapas0[i - 1].n, e.n) : null }))
  // por anúncio: o nome é o gancho da peça (campanhas.meta_ad_ids[i] ↔ peca_ids[i])
  const nomeDe = new Map<string, { nome: string; ativa: boolean }>()
  for (const c of camps) (c.meta_ad_ids || []).forEach((id: string, i: number) => {
    const pc = pecas.find(x => x.id === c.peca_ids?.[i])
    nomeDe.set(String(id), { nome: String(pc?.gancho || pc?.titulo || c.nome || 'anúncio'), ativa: c.status === 'ativa' && pc?.status !== 'aprovada' })
  })
  const porAd = new Map<string, { investido: number; whatsapp: number }>()
  for (const l of linhas) if (noDia(l.data)) { const a = porAd.get(String(l.ad_id)) || { investido: 0, whatsapp: 0 }; a.investido += +l.gasto || 0; a.whatsapp += +l.conversas || 0; porAd.set(String(l.ad_id), a) }
  const media = whatsapp ? investido / whatsapp : null
  const anuncios = [...porAd.entries()].filter(([, a]) => a.investido > 0).map(([id, a]) => {
    const custo = a.whatsapp ? r2(a.investido / a.whatsapp) : null
    const info = nomeDe.get(id)
    const tom = custo == null ? 'ruim' : media && custo <= media * 1.05 ? 'bom' : media && custo > media * 1.35 ? 'ruim' : 'aten'
    return { id, nome: info?.nome || 'anúncio', investido: r2(a.investido), whatsapp: a.whatsapp, custo_whatsapp: custo, fonte: 'pela Meta', tom,
      situacao: info && !info.ativa ? 'pausado' : tom === 'bom' ? 'no ar · bom' : tom === 'ruim' ? 'no ar · caro' : 'no ar',
      motivo: tom === 'ruim' ? 'a conversa sai bem mais cara que a média dos outros' : null }
  }).sort((a, b) => b.investido - a.investido)
  return {
    periodo: per.periodo, rotulo: per.rotulo, desde: per.desde, ate: per.ate, buscado_em: new Date(agora).toISOString(), disponivel: true,
    site: null, vitrine: true,
    explica: 'Cliques e conversas abertas vêm do Facebook. Conversaram, marcaram e vieram vêm do WhatsApp da loja, que a Maia atende e conta sozinha.',
    trafego: { investido, whatsapp, whatsapp_explica: 'conversas que o anúncio abriu', custo_whatsapp: whatsapp ? r2(investido / whatsapp) : null, vendas: vendas.length, vendido, retorno: investido ? r2(vendido / investido) : null, anuncios },
    etapas, investido, custo_conversa: investido && conversou ? r2(investido / conversou) : null,
    meta: { campanhas: camps.filter(c => c.status === 'ativa').length, pagina: 0, contatos: whatsapp }, site_erro: null,
  }
}
