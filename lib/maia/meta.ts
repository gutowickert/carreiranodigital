// Maia: os anúncios na Meta (03/11). A conta de anúncio do cliente é compartilhada com o BM da escola e atribuída ao
// system user (o mesmo FB_ADS_TOKEN do tráfego dos clientes, ver lib/meta-ads.ts). Campanha de mensagem pro WhatsApp (CTWA).
// SEGURANÇA:
//   - tudo nasce PAUSADO; só liga com as peças aprovadas pelo dono E a equipe mandando ativar (regra do Guto até ele confiar)
//   - sem MAIA_META_REAL=1 nada vai pra Meta: grava o que seria enviado e devolve ids de simulação
import { maiaDb as db } from './db'
import { avisaEquipe } from './canal'
import { verbaAcimaDoTeto } from './limites'

const GRAPH = 'https://graph.facebook.com/v25.0'
const TOKEN = () => process.env.MAIA_ADS_TOKEN || process.env.FB_ADS_TOKEN || ''
export const metaReal = () => process.env.MAIA_META_REAL === '1'
const act = (id: string) => (String(id).startsWith('act_') ? id : 'act_' + id)

async function post(caminho: string, corpo: Record<string, any>) {
  if (!metaReal()) return { id: 'sim_' + caminho.split('/').pop() + '_' + Math.random().toString(36).slice(2, 8), simulado: true }
  const fd = new URLSearchParams()
  for (const [k, v] of Object.entries(corpo)) fd.append(k, typeof v === 'string' ? v : JSON.stringify(v))
  fd.append('access_token', TOKEN())
  const r = await fetch(`${GRAPH}/${caminho}`, { method: 'POST', body: fd, signal: AbortSignal.timeout(60000) })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error('Meta: ' + (j?.error?.error_user_msg || j?.error?.message || r.status))
  return j
}
async function get(caminho: string, params: Record<string, string> = {}) {
  const u = new URL(`${GRAPH}/${caminho}`)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  u.searchParams.set('access_token', TOKEN())
  const r = await fetch(u, { signal: AbortSignal.timeout(30000) })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error('Meta: ' + (j?.error?.message || r.status))
  return j
}

// 06/11 (demonstração): só leitura, pros números da campanha do teste (demo-amostra.ts)
export const leMeta = get
// 07/12 (premio-da-vez.ts): a escrita também, com a mesma trava (sem MAIA_META_REAL=1 só simula)
export const escreveMeta = post
export const contaAct = act

// a cidade do negócio vira a chave de cidade da Meta (raio em volta dela)
// 04/12 (Zart): pegava a 1ª "Estrela" que a Meta devolvia, sem olhar o estado, e o anúncio ia pra fora da região
// (contatos de DDD 41/42). Agora prefere a cidade do estado do negócio ("Estrela/RS" ou neg.uf) e, sem estado, o RS.
const UFS: Record<string, string> = { RS: 'Rio Grande do Sul', SC: 'Santa Catarina', PR: 'Paraná', SP: 'São Paulo', RJ: 'Rio de Janeiro', MG: 'Minas Gerais' }
async function chaveCidade(cidadeBruta: string, ufNeg?: string) {
  const [nomeCidade, ufTxt] = String(cidadeBruta).split(/\s*[\/\-,]\s*/)
  const cidade = nomeCidade.trim()
  if (!metaReal()) return { key: 'sim_cidade', name: cidade }
  const uf = String(ufTxt || ufNeg || 'RS').trim().toUpperCase()
  const estado = UFS[uf] || uf
  // 04/12: a busca da Meta não acha "Estrela" no RS (ela chama de "Estrella"); chaves conferidas na campanha da Bocadinho
  const CONHECIDAS: Record<string, { key: string; name: string }> = {
    'estrela|RS': { key: '251678', name: 'Estrella, Rio Grande do Sul' },
    'lajeado|RS': { key: '257899', name: 'Lajeado, Rio Grande do Sul' },
  }
  const conhecida = CONHECIDAS[`${cidade.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()}|${uf}`]
  if (conhecida) return conhecida
  // a Meta escreve algumas cidades do jeito dela (Estrela/RS = "Estrella"): tenta a grafia normal e a com "ll"
  const sem = (s: any) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ll/g, 'l')
  const tentativas = [cidade, cidade.replace(/l(?!l)/i, 'll')].filter((v, i, a) => a.indexOf(v) === i)
  let c: any = null
  for (const q of tentativas) {
    const j = await get('search', { type: 'adgeolocation', location_types: '["city"]', q, country_code: 'BR', limit: '10' })
    const noEstado = (j.data || []).filter((x: any) => sem(x.region) === sem(estado))
    c = noEstado.find((x: any) => sem(x.name) === sem(cidade)) || null
    if (c) break
  }
  // nunca cai numa cidade de outro estado: melhor parar e avisar do que anunciar fora da região
  if (!c) throw new Error(`cidade não encontrada na Meta no estado ${estado}: ${cidade}`)
  return { key: c.key, name: c.name }
}

// 12/11 (campanha da escola): com promoted_object só com a página, a Meta manda o clique pro número PADRÃO da página,
// que pode ser outro (a escola tem 6 números na página; os contatos caíram no número da Maia por 2 dias). O número
// do WhatsApp do negócio vai sempre explícito no conjunto. Detalhes que a Meta impõe:
//   - o número só se escolhe na CRIAÇÃO do conjunto (num conjunto ativo não muda: tem que criar outro)
//   - ele tem que estar ligado à página E a conta do WhatsApp (WABA) tem que estar atribuída ao usuário do sistema
//     que usa o token; senão a Meta responde "This WhatsApp phone number is not linked to your account"
const soDigitos = (s: any) => String(s || '').replace(/\D/g, '')
// o número que o cliente do negócio tem que achar do outro lado do anúncio (DDI + DDD + número, só dígitos)
export async function numeroDoAnuncio(neg: any): Promise<string> {
  let n = soDigitos(neg.meta?.wa?.numero || neg.contexto?.whatsapp)
  if (!n && neg.wa_phone_id) {
    // mesmo caminho do link do perfil: lê o número da conta do WhatsApp conectada e guarda em meta.wa.numero
    const { linkDoPerfil } = await import('./social')
    n = soDigitos((await linkDoPerfil(neg.id).catch(() => null))?.numero)
  }
  if (!n) throw new Error('falta o número do WhatsApp do negócio pro anúncio (conecta o WhatsApp ou preenche meta.wa.numero)')
  if (!n.startsWith('55')) n = '55' + n
  return n
}
// "não está ligado" vira uma frase que diz o que fazer
export const explicaNumero = (e: any, numero: string) => /not linked|não está vinculado|nao esta vinculado/i.test(String(e?.message || ''))
  ? new Error(`a Meta não aceitou o WhatsApp ${numero} no anúncio: o número precisa estar ligado à página do negócio e a conta do WhatsApp atribuída ao usuário do sistema no BM da escola (Configurações do negócio → Contas do WhatsApp → Atribuir usuários). Meta: ${String(e?.message || "").slice(0, 400)}`)
  : e
// a Meta às vezes guarda sem o 9 do celular: 55 51 9xxxx-xxxx e 55 51 xxxx-xxxx são o mesmo número
export const mesmoNumero = (a: string, b: string) => {
  const sem9 = (s: string) => { s = soDigitos(s); return s.length === 13 && s[4] === '9' ? s.slice(0, 4) + s.slice(5) : s }
  return !!soDigitos(a) && sem9(a) === sem9(b)
}
// lê de volta o conjunto e confere o número. Se a Meta não guardou o número certo, o anúncio NÃO pode ir pro ar.
export async function confereNumero(adset_id: string, numero: string) {
  if (!metaReal()) return { ok: true, simulado: true }
  const j = await get(adset_id, { fields: 'promoted_object' })
  const salvo = soDigitos(j?.promoted_object?.whatsapp_phone_number)
  if (!mesmoNumero(salvo, numero)) throw new Error(`o conjunto ${adset_id} está com o WhatsApp ${salvo || '(padrão da página)'} e não com o ${numero}: não liga`)
  return { ok: true, numero: salvo }
}

// o site do anúncio (meta.anuncio.site), só https
export function siteDoAnuncio(neg: any): string {
  const s = String(neg?.meta?.anuncio?.site || '').trim()
  return /^https:\/\/\S+$/.test(s) ? s : ''
}
// a capa do vídeo: a imagem "<vídeo>-capa.jpg" ao lado do arquivo, se existir; senão a miniatura que a Meta gera (espera até ~90 s)
export async function capaDoVideo(caminho: string, video_id: string): Promise<string | null> {
  if (!metaReal()) return null
  const capa = String(caminho || '').replace(/\.[a-z0-9]+$/i, '') + '-capa.jpg'
  const tem = await db.baixa(capa).then(b => !!b?.length).catch(() => false)
  if (tem) return db.link(capa)
  for (let i = 0; i < 9; i++) {
    const j = await get(video_id, { fields: 'picture' }).catch(() => null)
    if (j?.picture) return j.picture
    await new Promise(r => setTimeout(r, 10000))
  }
  return null
}

// monta a campanha inteira, PAUSADA: campanha → conjunto (cidade + raio, verba do dia, conversa no WhatsApp) → um anúncio por peça aprovada
// 03/12 (Guto, Zart): objetivo VENDAS por escolha (opc.objetivo ou meta.anuncio.objetivo = 'vendas'). Sem isso segue engajamento.
export const objetivoVendas = (neg: any, opc?: { objetivo?: string | null }) => (opc?.objetivo || neg?.meta?.anuncio?.objetivo) === 'vendas'
export async function criaCampanhaPausada(negocio_id: string, opc: { peca_ids?: string[]; verba_dia?: number; raio_km?: number; idade_min?: number; idade_max?: number; objetivo?: 'vendas' | 'engajamento' | 'leads' | null; destino?: 'whatsapp' | null; por: string }) {
  const neg = await db.um('negocios', { id: negocio_id })
  if (!neg) throw new Error('negócio não existe')
  const conta = neg.meta?.ad_account_id, pagina = neg.meta?.page_id
  if (!conta || !pagina) throw new Error('falta a conta de anúncio ou a página do negócio (meta.ad_account_id e meta.page_id)')
  const todas = [...await db.lista('pecas', { negocio_id, status: 'aprovada' }), ...await db.lista('pecas', { negocio_id, status: 'no_ar' })]   // no_ar: peça de campanha pausada que volta numa nova
  // 01/12: peça cuja campanha foi PAUSADA pode subir de novo numa campanha nova (troca de otimização sem refazer os anúncios)
  const pausadas = new Set((await db.lista('campanhas', { negocio_id })).filter((c: any) => c.status === 'pausada' || c.status === 'criada_pausada').map((c: any) => c.id))
  const pecas = todas.filter(p => (p.tipo === 'anuncio_imagem' || p.tipo === 'anuncio_video') && (!opc.peca_ids?.length || opc.peca_ids.includes(p.id)) && (!p.campanha_id || pausadas.has(p.campanha_id) || (opc.destino === 'whatsapp' && !!opc.peca_ids?.includes(p.id))))
  if (!pecas.length) throw new Error('nenhum anúncio aprovado pelo dono pra subir')
  const verba = Number(opc.verba_dia || neg.verba_dia || 20)
  // 12/11 (limites.ts): verba diária acima do teto do negócio não vira campanha (nem pausada): sobe o teto antes, com o ok do Guto
  if (!(verba > 0)) throw new Error('verba do dia inválida')
  const acima = verbaAcimaDoTeto(neg, verba)
  if (acima) throw new Error(acima)
  // o número do WhatsApp vem depois do teto: verba acima do teto é recusada antes de qualquer outra conferência
  // 01/12 (Lotérica do Zart): negócio com meta.anuncio.site (página-ponte com o pixel) anuncia pro SITE, e o site leva pro
  // WhatsApp. A Meta derruba anúncio de lotérica que abre direto no WhatsApp. Sem o site, segue a campanha de conversa no WhatsApp.
  // 21/12 (Guto, Zart: "otimizar pra lead e jogar direto no WhatsApp"): destino 'whatsapp' ignora o site e abre direto no WhatsApp
  const site = opc.destino === 'whatsapp' ? '' : siteDoAnuncio(neg)
  const numero = site ? '' : await numeroDoAnuncio(neg)
  const cidade = await chaveCidade(neg.cidade || 'Lajeado', neg.meta?.uf || neg.uf)
  const nome = `MAIA · ${neg.nome} · ${new Date().toISOString().slice(0, 10)}`
  const enviado: any = { campanha: null, conjunto: null, anuncios: [] }
  // 10/12 (Guto, Resolve): raio 0 = SÓ a cidade (sem raio em volta; a Meta não aceita raio de cidade abaixo de 17 km)
  const soCidade = Number(opc.raio_km) === 0
  const targeting = { geo_locations: { cities: [soCidade ? { key: cidade.key } : { key: cidade.key, radius: Math.min(80, Math.max(17, Number(opc.raio_km) || 25)), distance_unit: 'kilometer' }] }, age_min: opc.idade_min || 18, age_max: opc.idade_max || 65, targeting_automation: { advantage_audience: 1 },
      // 01/12 (regra do Guto desde 17/11): só Facebook e Instagram (nada de Audience Network, Messenger, Threads)
      publisher_platforms: ['facebook', 'instagram'] }
  let camp: any, conj: any, otimizacaoSite: any = null, numeroUsado = ''
  if (site) {
    // 01/12 (Guto): com o pixel do site (meta.pixel_site), a campanha otimiza pra quem CHEGA NO WHATSAPP: o clique no botão do
    // WhatsApp do site dispara o evento Contact do pixel. Tenta engajamento e depois cadastros (leads) com esse evento; sem pixel
    // ou se a Meta recusar os dois, cai na visualização da página (tráfego), como era.
    const pixel = String(neg.meta?.pixel_site || '').trim()
    const tenta = async (objetivo: string, otimiza: 'contato' | 'pagina') => {
      const c = await post(`${act(conta)}/campaigns`, (enviado.campanha = { name: nome, objective: objetivo, status: 'PAUSED', special_ad_categories: [], is_adset_budget_sharing_enabled: false }))
      try {
        const a = await post(`${act(conta)}/adsets`, (enviado.conjunto = {
          name: nome + (otimiza === 'contato' ? ' · chegou no WhatsApp' : ' · site'), campaign_id: c.id, status: 'PAUSED',
          daily_budget: Math.round(verba * 100), billing_event: 'IMPRESSIONS', destination_type: 'WEBSITE', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', targeting,
          ...(otimiza === 'contato'
            ? { optimization_goal: 'OFFSITE_CONVERSIONS', promoted_object: { pixel_id: pixel, custom_event_type: objetivo === 'OUTCOME_SALES' ? 'INITIATED_CHECKOUT' : 'CONTACT' } }   // 03/12: Vendas não aceita Contact; o site dispara InitiateCheckout no mesmo clique do WhatsApp
            : { optimization_goal: 'LANDING_PAGE_VIEWS' }),
        }))
        return { c, a, objetivo, otimiza }
      } catch (e) { await post(c.id, { status: 'DELETED' }).catch(() => null); throw e }
    }
    // 03/12: com objetivo vendas, tenta primeiro VENDAS otimizando o evento Contact (clique no WhatsApp do site); se a Meta recusar, segue a ordem de antes
    const vendas = objetivoVendas(neg, opc) && /^\d{6,}$/.test(pixel)
    const tentativas: [string, 'contato' | 'pagina'][] = [...(vendas ? [['OUTCOME_SALES', 'contato']] as [string, 'contato'][] : []), ...(/^\d{6,}$/.test(pixel) ? [['OUTCOME_ENGAGEMENT', 'contato'], ['OUTCOME_LEADS', 'contato']] as [string, 'contato'][] : []), ['OUTCOME_ENGAGEMENT', 'pagina'], ['OUTCOME_TRAFFIC', 'pagina']]
    let r: any = null; enviado.recusas = []
    for (const [obj, ot] of tentativas) {
      try { r = await tenta(obj, ot); break } catch (e: any) { enviado.recusas.push(`${obj}/${ot}: ${String(e?.message || e).slice(0, 200)}`) }
    }
    if (!r) throw new Error('a Meta recusou a campanha de site: ' + enviado.recusas.join(' | '))
    otimizacaoSite = { objetivo: r.objetivo, otimiza: r.otimiza, ...(enviado.recusas.length ? { recusas: enviado.recusas.map((x: string) => x.slice(0, 220)) } : {}) }   // 01/12: guarda por que a Meta recusou a otimização melhor
    camp = r.c; conj = r.a
  } else {
    // 21/12: objetivo 'leads' tenta CADASTROS (OUTCOME_LEADS) com conversa no WhatsApp; se a Meta recusar, cai no de sempre
    const objetivos = opc.objetivo === 'leads' ? ['OUTCOME_LEADS', 'OUTCOME_ENGAGEMENT'] : [objetivoVendas(neg, opc) ? 'OUTCOME_SALES' : 'OUTCOME_ENGAGEMENT']
    enviado.recusas = []
    // 21/12 (Zart): a Meta guardou o número da conta SEM o 9 (+55 51 9983-1949); "not linked" com o 9 tenta sem ele
    const sem9 = numero.length === 13 && numero[4] === '9' ? numero.slice(0, 4) + numero.slice(5) : ''
    const numeros = sem9 ? [numero, sem9] : [numero]
    for (const objective of objetivos) for (const num of numeros) {
      if (camp) break
      const c = await post(`${act(conta)}/campaigns`, (enviado.campanha = { name: nome, objective, status: 'PAUSED', special_ad_categories: [], is_adset_budget_sharing_enabled: false }))
      try {
        conj = await post(`${act(conta)}/adsets`, (enviado.conjunto = {
          name: nome + ' · conversas', campaign_id: c.id, status: 'PAUSED',
          daily_budget: Math.round(verba * 100), billing_event: 'IMPRESSIONS', optimization_goal: 'CONVERSATIONS', destination_type: 'WHATSAPP',
          bid_strategy: 'LOWEST_COST_WITHOUT_CAP', promoted_object: { page_id: pagina, whatsapp_phone_number: num }, targeting,
        }))
        camp = c; numeroUsado = num; break
      } catch (e: any) {
        await post(c.id, { status: 'DELETED' }).catch(() => null)
        enviado.recusas.push(`${objective} ${num}: ${String(e?.message || e).slice(0, 200)}`)
        const naoLigado = /not linked|não está vinculado|nao esta vinculado/i.test(String(e?.message || ''))
        if (naoLigado && num !== numeros[numeros.length - 1]) continue
        if (naoLigado || objective === objetivos[objetivos.length - 1]) throw explicaNumero(e, numero)
        break
      }
    }
    if (!camp) throw new Error('a Meta recusou a campanha de WhatsApp: ' + enviado.recusas.join(' | '))
    // confere na hora: se a Meta não guardou o número, para aqui (a campanha fica pausada e sem anúncio)
    await confereNumero(conj.id, numeroUsado || numero)
  }
  const adIds: string[] = []
  for (const p of pecas) {
    const arquivo = p.arquivo_path ? await db.baixa(p.arquivo_path) : null
    if (!arquivo) throw new Error('peça sem arquivo: ' + p.id)
    const mensagem = [p.gancho, p.texto].map((x: any) => String(x ?? '').trim()).filter((x: string) => x && x !== 'null' && x !== 'undefined').join('\n\n')   // 02/12: peça sem gancho não leva "null" pro anúncio
    const cta = site ? { type: 'LEARN_MORE', value: { link: site } } : { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } }
    let criativo: any
    if (p.tipo === 'anuncio_video') {
      const link = await db.link(p.arquivo_path)
      const v = await post(`${act(conta)}/advideos`, { file_url: link, name: p.titulo || 'maia' })
      const capa = await capaDoVideo(p.arquivo_path, v.id)
      criativo = await post(`${act(conta)}/adcreatives`, { name: `${nome} · ${p.titulo}`, object_story_spec: { page_id: pagina, video_data: { video_id: v.id, message: mensagem, call_to_action: cta, title: p.cta, ...(capa ? { image_url: capa } : {}) } } })
    } else {
      const img = await post(`${act(conta)}/adimages`, { bytes: arquivo.toString('base64') })
      const hash = img.images ? (Object.values(img.images)[0] as any)?.hash : 'sim_hash'
      criativo = await post(`${act(conta)}/adcreatives`, { name: `${nome} · ${p.titulo}`, object_story_spec: { page_id: pagina, link_data: { image_hash: hash, message: mensagem, link: site || 'https://api.whatsapp.com/send', name: p.cta, call_to_action: cta } } })
    }
    const ad = await post(`${act(conta)}/ads`, { name: `${nome} · ${p.titulo}`, adset_id: conj.id, creative: { creative_id: criativo.id }, status: 'PAUSED' })
    enviado.anuncios.push({ peca: p.id, ad: ad.id })
    adIds.push(ad.id)
  }
  const c = await db.insere('campanhas', {
    negocio_id, nome, status: 'criada_pausada', verba_dia: verba, publico: { cidade: cidade.name, raio_km: soCidade ? 0 : (opc.raio_km || 25), ...(soCidade ? { so_cidade: true } : {}), ...(site ? { site, ...(otimizacaoSite ? { otimizacao: otimizacaoSite } : {}) } : { whatsapp: numero, ...(enviado.recusas?.length ? { recusas: enviado.recusas } : {}) }) },
    peca_ids: pecas.map(p => p.id), meta_campaign_id: camp.id, meta_adset_id: conj.id, meta_ad_ids: adIds, simulada: !metaReal(),
  })
  for (const p of pecas) await db.atualiza('pecas', { id: p.id }, { campanha_id: c.id })
  await db.evento('campanha_criada', negocio_id, { campanha: c.id, simulada: !metaReal(), por: opc.por, enviado: metaReal() ? undefined : enviado })
  return c
}

// 02/12 (Zart, vídeo novo do Rodrigo): põe as peças aprovadas que ainda não estão em campanha DENTRO de uma campanha que já
// existe (mesmo conjunto: não zera o aprendizado). Se a campanha está ativa, o anúncio novo já sobe ativo.
export async function adicionaNaCampanha(campanha_id: string, opc: { peca_ids?: string[]; por: string }) {
  const c = await db.um('campanhas', { id: campanha_id })
  if (!c) throw new Error('campanha não existe')
  if (!c.meta_adset_id) throw new Error('campanha sem conjunto na Meta')
  const neg = await db.um('negocios', { id: c.negocio_id })
  const conta = neg?.meta?.ad_account_id, pagina = neg?.meta?.page_id
  if (!conta || !pagina) throw new Error('falta a conta de anúncio ou a página do negócio')
  const pecas = (await db.lista('pecas', { negocio_id: c.negocio_id, status: 'aprovada' }))
    .filter((p: any) => (p.tipo === 'anuncio_imagem' || p.tipo === 'anuncio_video') && !p.campanha_id && p.aprovado_dono_em && (!opc.peca_ids?.length || opc.peca_ids.includes(p.id)))
  if (!pecas.length) throw new Error('nenhuma peça aprovada fora de campanha pra adicionar')
  const site = c.publico?.site || siteDoAnuncio(neg)
  const ativa = c.status === 'ativa'
  const novos: string[] = []
  for (const p of pecas) {
    const mensagem = [p.gancho, p.texto].map((x: any) => String(x ?? '').trim()).filter((x: string) => x && x !== 'null' && x !== 'undefined').join('\n\n')
    const cta = site ? { type: 'LEARN_MORE', value: { link: site } } : { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } }
    let criativo: any
    if (p.tipo === 'anuncio_video') {
      const v = await post(`${act(conta)}/advideos`, { file_url: await db.link(p.arquivo_path), name: p.titulo || 'maia' })
      const capa = await capaDoVideo(p.arquivo_path, v.id)
      criativo = await post(`${act(conta)}/adcreatives`, { name: `${c.nome} · ${p.titulo}`, object_story_spec: { page_id: pagina, video_data: { video_id: v.id, message: mensagem, call_to_action: cta, title: p.cta, ...(capa ? { image_url: capa } : {}) } } })
    } else {
      const arquivo = await db.baixa(p.arquivo_path)
      if (!arquivo) throw new Error('peça sem arquivo: ' + p.id)
      const img = await post(`${act(conta)}/adimages`, { bytes: arquivo.toString('base64') })
      const hash = img.images ? (Object.values(img.images)[0] as any)?.hash : 'sim_hash'
      criativo = await post(`${act(conta)}/adcreatives`, { name: `${c.nome} · ${p.titulo}`, object_story_spec: { page_id: pagina, link_data: { image_hash: hash, message: mensagem, link: site || 'https://api.whatsapp.com/send', name: p.cta, call_to_action: cta } } })
    }
    const ad = await post(`${act(conta)}/ads`, { name: `${c.nome} · ${p.titulo}`, adset_id: c.meta_adset_id, creative: { creative_id: criativo.id }, status: ativa ? 'ACTIVE' : 'PAUSED' })
    novos.push(ad.id)
    await db.atualiza('pecas', { id: p.id }, { campanha_id: c.id, ...(ativa ? { status: 'no_ar' } : {}) })
  }
  const [nova] = await db.atualiza('campanhas', { id: c.id }, { peca_ids: [...(c.peca_ids || []), ...pecas.map((p: any) => p.id)], meta_ad_ids: [...(c.meta_ad_ids || []), ...novos] })
  await db.evento('campanha_anuncio_novo', c.negocio_id, { campanha: c.id, pecas: pecas.map((p: any) => p.id), ads: novos, ativo: ativa, por: opc.por })
  return { campanha: nova, adicionados: pecas.length, ativo: ativa }
}

// liga a campanha. Só com as peças aprovadas pelo dono; a equipe é quem manda (ou o dono, se o negócio tiver ativa_sozinha)
export async function ativa(campanha_id: string, por: string) {
  const c = await db.um('campanhas', { id: campanha_id })
  if (!c) throw new Error('campanha não existe')
  if (c.status !== 'criada_pausada' && c.status !== 'pausada') throw new Error('campanha não está pausada (' + c.status + ')')
  const pecas = await Promise.all((c.peca_ids || []).map((id: string) => db.um('pecas', { id })))
  if (pecas.some((p: any) => !p?.aprovado_dono_em)) throw new Error('tem peça sem o 👍 do dono')
  // 12/11 (limites.ts): confere o teto de novo na hora de ligar (o teto pode ter baixado depois de a campanha ser criada)
  const neg = await db.um('negocios', { id: c.negocio_id })
  const acima = verbaAcimaDoTeto(neg, Number(c.verba_dia))
  if (acima) throw new Error(acima)
  // 12/11: antes de ligar, confere de novo o WhatsApp do conjunto contra o número do negócio de HOJE
  if (c.meta_adset_id && !c.publico?.site) await confereNumero(c.meta_adset_id, await numeroDoAnuncio(neg))
  // 13/11 (problema técnico, pendencias.ts): a Meta recusou ligar (anúncio reprovado, cartão recusado, conta com problema):
  // avisa a equipe e o recado pro dono espera a equipe aprovar no painel. O erro continua subindo pra quem chamou
  // 09/12: anúncio pausado sozinho (mudaStatusAnuncio) continua pausado quando a campanha volta
  const pausadosSozinhos = await anunciosPausados(c.negocio_id)
  try { for (const id of [c.meta_campaign_id, c.meta_adset_id, ...(c.meta_ad_ids || []).filter((a: string) => !pausadosSozinhos.has(String(a)))]) await post(id, { status: 'ACTIVE' }) } catch (e: any) {
    const { problemaTecnico } = await import('./pendencias')
    await problemaTecnico(neg, { tipo: 'campanha_nao_ligou', equipe: `a Meta recusou ligar a campanha ${c.nome}: ${String(e?.message || e).slice(0, 200)}`, dono: `A campanha "${c.nome}" não ligou: a Meta pediu um ajuste na conta. A equipe já está resolvendo e te avisa por aqui.` }).catch(() => null)
    throw e
  }
  const [nova] = await db.atualiza('campanhas', { id: c.id }, { status: 'ativa', ativada_por: por, ativada_em: new Date().toISOString() })
  for (const p of pecas) await db.atualiza('pecas', { id: (p as any).id }, { status: 'no_ar' })
  const virou = await db.atualiza('negocios', { id: c.negocio_id, status: 'implantacao' }, { status: 'ativo' })
  // 22/11 (estrategia.ts): o dia em que o negócio ligou conta o ciclo de 15 dias da estratégia
  if (virou?.length) await import('./estrategia').then(E => E.marcaAtivacao(virou[0])).catch(() => null)
  await avisaEquipe('campanha no ar', `${c.nome} (verba R$ ${c.verba_dia}/dia)${c.simulada ? ' [simulada]' : ''}`, c.negocio_id)
  return nova
}

export async function pausa(campanha_id: string, por: string) {
  const c = await db.um('campanhas', { id: campanha_id })
  if (!c) throw new Error('campanha não existe')
  // 09/12: a campanha do prêmio da vez é um CONJUNTO dentro da campanha da Meta que todos os prêmios usam (premio-da-vez.ts).
  // Pausar a campanha da Meta travaria os próximos prêmios: pausa só o conjunto, do mesmo jeito que o prêmio novo pausa o anterior
  const alvo = c.publico?.premio_da_vez && c.meta_adset_id ? c.meta_adset_id : c.meta_campaign_id
  await post(alvo, { status: 'PAUSED' })
  const [nova] = await db.atualiza('campanhas', { id: c.id }, { status: 'pausada' })
  const efetivo = await statusNaMeta(alvo)
  await db.evento('campanha_pausada', c.negocio_id, { campanha: c.id, meta_id: alvo, nivel: alvo === c.meta_campaign_id ? 'campanha' : 'conjunto', effective_status: efetivo, por })
  return { ...nova, effective_status: efetivo }
}

// 09/12 (Guto, Zart: "tu precisa mandar a Maia pausar ou coloca o botão"): liga ou pausa UM anúncio de uma campanha do negócio.
//   - confere que o anúncio é de uma campanha DESSE negócio (no banco e, de verdade, pela campanha que a Meta diz que ele é)
//   - opc.nome: se vier, o nome do anúncio na Meta tem que ter esse pedaço (trava contra pausar o anúncio errado)
//   - grava anuncio_pausado / anuncio_ligado com quem mandou e LÊ DE VOLTA o effective_status na Meta
// Não mexe em verba nem cria nada. Ligar um anúncio de campanha pausada deixa ele pronto, mas só roda quando a campanha ligar
async function statusNaMeta(id: string): Promise<string | null> {
  if (!metaReal() || !id || String(id).startsWith('sim_')) return null
  // a Meta às vezes leva uns segundos pra refletir a mudança: lê até 3 vezes
  let ult: string | null = null
  for (let i = 0; i < 3; i++) {
    const j = await get(id, { fields: 'effective_status,configured_status' }).catch(() => null)
    ult = j?.effective_status || null
    if (j && j.configured_status === j.effective_status) break
    if (i < 2) await new Promise(r => setTimeout(r, 3000))
  }
  return ult
}
// os anúncios do negócio cuja última ordem foi PAUSAR (pra ativa() não religar sem querer)
export async function anunciosPausados(negocio_id: string): Promise<Set<string>> {
  const evs = [...await db.lista('eventos', { negocio_id, tipo: 'anuncio_pausado' }), ...await db.lista('eventos', { negocio_id, tipo: 'anuncio_ligado' })]
    .sort((a: any, b: any) => String(a.criado_em).localeCompare(String(b.criado_em)))
  const ult = new Map<string, string>()
  for (const e of evs) if (e.detalhe?.ad_id) ult.set(String(e.detalhe.ad_id), e.tipo)
  return new Set([...ult].filter(([, t]) => t === 'anuncio_pausado').map(([id]) => id))
}
export async function mudaStatusAnuncio(negocio_id: string, ad_id: string, status: 'ACTIVE' | 'PAUSED', por: string, opc: { nome?: string } = {}) {
  ad_id = String(ad_id || '').trim()
  if (!/^(\d{6,}|sim_\w+)$/.test(ad_id)) throw new Error('id de anúncio inválido')
  if (status !== 'ACTIVE' && status !== 'PAUSED') throw new Error('status tem que ser ACTIVE ou PAUSED')
  const camps = await db.lista('campanhas', { negocio_id })
  let c: any = camps.find((x: any) => (x.meta_ad_ids || []).map(String).includes(ad_id)) || null
  let nome: string | null = null
  if (metaReal() && !ad_id.startsWith('sim_')) {
    const ad = await get(ad_id, { fields: 'id,name,campaign_id,adset_id,effective_status' })
    nome = ad?.name || null
    const daMeta = camps.find((x: any) => String(x.meta_campaign_id) === String(ad?.campaign_id))
    if (!daMeta) throw new Error(`o anúncio ${ad_id} não é de uma campanha deste negócio`)
    // a campanha da Meta do prêmio da vez tem um conjunto por prêmio: acha a linha pelo conjunto
    c = camps.find((x: any) => String(x.meta_adset_id) === String(ad?.adset_id)) || c || daMeta
    if (opc.nome && !String(nome || '').toLowerCase().includes(String(opc.nome).toLowerCase())) throw new Error(`o anúncio ${ad_id} se chama "${nome}" e não tem "${opc.nome}" no nome: não mexi`)
  }
  if (!c) throw new Error(`o anúncio ${ad_id} não é de uma campanha deste negócio`)
  await post(ad_id, { status })
  const efetivo = await statusNaMeta(ad_id)
  const detalhe = { ad_id, campanha: c.id, campanha_nome: c.nome, nome, status, effective_status: efetivo, simulado: !metaReal(), por }
  await db.evento(status === 'PAUSED' ? 'anuncio_pausado' : 'anuncio_ligado', negocio_id, detalhe)
  return detalhe
}

// 09/12: a FILA de ordens pros anúncios. Quem não tem a chave da Meta à mão (o Claude no computador, a Maia no WhatsApp) grava
// um evento 'ordem_anuncio' e a rotina de hora em hora executa: detalhe { ad_id | campanha_id, status: 'PAUSED'|'ACTIVE', por,
// nome?, estado: 'pendente' }. Depois vira estado 'feita' ou 'erro', com o effective_status lido de volta, e a equipe é avisada
// 09/12 (Guto, Zart: "podemos subir a verba da outra campanha"): ordem de VERBA = { campanha_id, verba_dia (R$/dia), por }, sem status
export async function enfileiraOrdem(negocio_id: string, o: { ad_id?: string; campanha_id?: string; status?: 'ACTIVE' | 'PAUSED'; verba_dia?: number; pecas?: string[]; por: string; nome?: string; motivo?: string }) {
  if (!o.ad_id === !o.campanha_id) throw new Error('a ordem leva ad_id OU campanha_id')
  // 10/12 (Guto: subir os vídeos novos do Rodrigo pela Maia): peças aprovadas (equipe e dono) entram numa campanha que já existe
  if (o.pecas) {
    if (!o.campanha_id || o.status || o.verba_dia != null || !o.pecas.length) throw new Error('ordem de peças leva só campanha_id e pecas')
    return db.evento('ordem_anuncio', negocio_id, { ...o, estado: 'pendente' })
  }
  if (o.verba_dia != null) {
    if (!o.campanha_id || o.status) throw new Error('ordem de verba leva só campanha_id e verba_dia')
    if (!(Number(o.verba_dia) >= 6 && Number(o.verba_dia) <= 500)) throw new Error('verba_dia fora de 6 a 500')
    return db.evento('ordem_anuncio', negocio_id, { ...o, estado: 'pendente' })
  }
  if (o.status !== 'ACTIVE' && o.status !== 'PAUSED') throw new Error('status tem que ser ACTIVE ou PAUSED')
  return db.evento('ordem_anuncio', negocio_id, { ...o, estado: 'pendente' })
}
export async function processaOrdens() {
  const pend = (await db.lista('eventos', { tipo: 'ordem_anuncio' }, { ordem: 'criado_em' })).filter((e: any) => e.detalhe?.estado === 'pendente')
  const feitos: any[] = []
  for (const e of pend) {
    const d = e.detalhe || {}
    // marca antes de executar: se a rodada cair no meio, a ordem não roda 2 vezes
    await db.atualiza('eventos', { id: e.id }, { detalhe: { ...d, estado: 'executando', em: new Date().toISOString() } })
    let fim: any
    try {
      if (Array.isArray(d.pecas) && d.pecas.length) {
        const c = await db.um('campanhas', { id: d.campanha_id })
        if (!c || c.negocio_id !== e.negocio_id) throw new Error('campanha não é deste negócio')
        const r: any = await adicionaNaCampanha(c.id, { peca_ids: d.pecas, por: d.por || 'fila' })
        const ids: string[] = (r.campanha?.meta_ad_ids || []).slice(-r.adicionados)
        const sts = await Promise.all(ids.map(id => statusNaMeta(id).catch(() => '?')))
        fim = { estado: 'feita', effective_status: `${r.adicionados} anúncio(s) novo(s): ${sts.join(', ')}`, campanha_nome: c.nome, ads: ids }
      } else if (d.verba_dia != null) {
        // a verba está na campanha ou no único conjunto ativo com verba (o mesmo jeito do prêmio da vez); lê de volta pra conferir
        const c = await db.um('campanhas', { id: d.campanha_id })
        if (!c || c.negocio_id !== e.negocio_id || !c.meta_campaign_id) throw new Error('campanha não é deste negócio ou não está na Meta')
        const centavos = Math.round(Number(d.verba_dia) * 100)
        let onde = String(c.meta_campaign_id), de: number
        const camp: any = await leMeta(onde, { fields: 'daily_budget' })
        if (Number(camp.daily_budget) > 0) de = Number(camp.daily_budget) / 100
        else {
          const conjs: any = await leMeta(`${onde}/adsets`, { fields: 'id,daily_budget,effective_status', limit: '25' })
          const ativos = (conjs.data || []).filter((x: any) => x.effective_status === 'ACTIVE' && Number(x.daily_budget) > 0)
          if (ativos.length !== 1) throw new Error(`campanha com ${ativos.length} conjuntos ativos com verba: não mexo sozinha`)
          onde = ativos[0].id; de = Number(ativos[0].daily_budget) / 100
        }
        await escreveMeta(onde, { daily_budget: centavos })
        const lido: any = await leMeta(onde, { fields: 'daily_budget' })
        if (Number(lido.daily_budget) !== centavos) throw new Error(`a Meta ficou com ${Number(lido.daily_budget) / 100} e não ${d.verba_dia}`)
        await db.atualiza('campanhas', { id: c.id }, { verba_dia: Number(d.verba_dia) })
        await db.evento('verba_mudada', e.negocio_id, { campanha: c.id, onde, de, para: Number(d.verba_dia), por: d.por || 'fila' })
        fim = { estado: 'feita', effective_status: `verba R$ ${de} → R$ ${d.verba_dia}/dia`, campanha_nome: c.nome }
      } else if (d.ad_id && Number(d.tentativas || 0) > 0 && d.effective_status) {
        // a ordem já foi pra Meta e ficou "processando": agora só LÊ (mandar de novo recomeça o processamento na Meta)
        const ef = await statusNaMeta(String(d.ad_id))
        fim = { estado: 'feita', effective_status: ef, nome_meta: d.nome_meta || null, campanha: d.campanha }
        if (ef && !/IN_PROCESS|PENDING_PROCESS/.test(ef)) await db.evento(d.status === 'PAUSED' ? 'anuncio_pausado' : 'anuncio_ligado', e.negocio_id, { ad_id: String(d.ad_id), campanha: d.campanha, nome: d.nome_meta || d.nome, status: d.status, effective_status: ef, conferido: true, simulado: false, por: d.por || 'fila' })
      } else if (d.ad_id) {
        const r = await mudaStatusAnuncio(e.negocio_id, d.ad_id, d.status, d.por || 'fila', { nome: d.nome })
        fim = { estado: 'feita', effective_status: r.effective_status, nome_meta: r.nome, campanha: r.campanha }
      } else {
        const c = await db.um('campanhas', { id: d.campanha_id })
        if (!c || c.negocio_id !== e.negocio_id) throw new Error('campanha não é deste negócio')
        const r: any = d.status === 'PAUSED' ? await pausa(c.id, d.por || 'fila') : await ativa(c.id, d.por || 'fila')
        fim = { estado: 'feita', effective_status: r?.effective_status ?? null, campanha_nome: c.nome }
      }
      // pediu PAUSED e a Meta não confirmou: não esconde
      // 09/12 (1ª rodada no Zart): logo depois da pausa a Meta devolve IN_PROCESS (processando) por um tempo. Isso não é erro:
      // a ordem volta pra fila e as próximas rodadas só LEEM de novo (sem mandar outra vez), até 6 vezes
      const processando = !d.pecas && /IN_PROCESS|PENDING_PROCESS/.test(String(fim.effective_status || ''))
      if (metaReal() && processando && Number(d.tentativas || 0) < 6) {
        await db.atualiza('eventos', { id: e.id }, { detalhe: { ...d, estado: 'pendente', tentativas: Number(d.tentativas || 0) + 1, effective_status: fim.effective_status, nome_meta: fim.nome_meta || d.nome_meta || null, campanha: fim.campanha || d.campanha, erro: null } })
        feitos.push({ ordem: e.id, estado: 'pendente', processando: fim.effective_status })
        continue
      }
      if (metaReal() && d.status === 'PAUSED' && fim.effective_status && !/PAUSED/.test(fim.effective_status)) { fim.estado = 'erro'; fim.erro = 'a Meta não confirmou a pausa' }
    } catch (x: any) { fim = { estado: 'erro', erro: String(x?.message || x).slice(0, 300) } }
    await db.atualiza('eventos', { id: e.id }, { detalhe: { ...d, ...fim, ...(fim.estado === 'feita' ? { erro: null } : {}), feita_em: new Date().toISOString() } })
    const neg = await db.um('negocios', { id: e.negocio_id }).catch(() => null)
    const alvo = d.ad_id ? `anúncio ${fim.nome_meta || d.nome || d.ad_id}` : `campanha ${fim.campanha_nome || d.campanha_id}`
    await avisaEquipe(fim.estado === 'feita' ? (d.pecas ? 'anúncio novo na campanha' : d.verba_dia != null ? 'verba da campanha mudada' : `${d.ad_id ? 'anúncio' : 'campanha'} ${d.status === 'PAUSED' ? 'pausad' : 'ligad'}${d.ad_id ? 'o' : 'a'}`) : 'ordem de anúncio falhou',
      `${neg?.nome || ''}: ${alvo} → ${d.pecas ? d.pecas.length + ' peça(s)' : d.verba_dia != null ? 'R$ ' + d.verba_dia + '/dia' : d.status}${fim.effective_status ? ' (Meta: ' + fim.effective_status + ')' : ''}${fim.erro ? '. Erro: ' + fim.erro : ''}`, e.negocio_id, fim.estado !== 'feita').catch(() => null)
    feitos.push({ ordem: e.id, ...fim })
  }
  return feitos
}

// pro ativa_sozinha (desligado por padrão): liga as campanhas pausadas cujas peças o dono acabou de aprovar
export async function ativaAprovadas(negocio_id: string, por: string) {
  for (const c of await db.lista('campanhas', { negocio_id, status: 'criada_pausada' })) { try { await ativa(c.id, por) } catch {} }
}

// números do dia de cada negócio (gasto, alcance, conversas iniciadas), pra medir custo por lead e por venda
export async function sincronizaMetricas(dias = 3) {
  const negs = (await db.lista('negocios')).filter(n => n.meta?.ad_account_id && n.status === 'ativo')
  const desde = new Date(Date.now() - dias * 86400e3).toISOString().slice(0, 10), ate = new Date().toISOString().slice(0, 10)
  const feitos: any[] = []
  for (const n of negs) {
    if (!metaReal()) { feitos.push({ negocio: n.id, simulado: true }); continue }
    try {
      const j = await get(`${act(n.meta.ad_account_id)}/insights`, { level: 'account', time_increment: '1', time_range: JSON.stringify({ since: desde, until: ate }), fields: 'spend,impressions,reach,clicks,actions', filtering: JSON.stringify([{ field: 'campaign.name', operator: 'CONTAIN', value: 'MAIA' }]) })
      for (const d of j.data || []) {
        const conv = (d.actions || []).find((a: any) => a.action_type === 'onsite_conversion.messaging_conversation_started_7d')
        const linha = { negocio_id: n.id, dia: d.date_start, gasto: Number(d.spend || 0), impressoes: Number(d.impressions || 0), alcance: Number(d.reach || 0), cliques: Number(d.clicks || 0), conversas_iniciadas: Number(conv?.value || 0) }
        const ja = await db.um('metricas_dia', { negocio_id: n.id, dia: d.date_start })
        if (ja) await db.atualiza('metricas_dia', { negocio_id: n.id, dia: d.date_start }, linha); else await db.insere('metricas_dia', linha)
      }
      feitos.push({ negocio: n.id, dias: (j.data || []).length })
    } catch (e: any) { feitos.push({ negocio: n.id, erro: e.message }) }
  }
  return feitos
}

// 15/12 (Guto: "distância 10 km de Estrela; confere se é a Estrela certa"): o PÚBLICO de uma campanha (onde está apontada), com
// o nome, o estado e o centro de cada cidade conferidos na Meta (adgeolocationmeta), e a troca do raio. A Meta não aceita raio
// de cidade abaixo de 17 km: raio menor vira um PONTO (o centro da cidade, que a própria Meta devolve) com o raio em volta.
const CENTROS: Record<string, { latitude: number; longitude: number; nome: string; estado: string }> = {
  '251678': { latitude: -29.50194, longitude: -51.96583, nome: 'Estrela', estado: 'Rio Grande do Sul' },   // Estrela/RS (IBGE 4307807)
}
async function centroDasCidades(keys: string[]) {
  if (!keys.length) return {}
  const j = await get('search', { type: 'adgeolocationmeta', cities: JSON.stringify(keys) })
  return (j.data?.cities || j.data || {}) as Record<string, any>
}
export async function publicoDaCampanha(campanha_id: string) {
  const c = await db.um('campanhas', { id: campanha_id })
  if (!c) throw new Error('campanha não existe')
  if (!metaReal() || !c.meta_adset_id || String(c.meta_adset_id).startsWith('sim_')) return { campanha: c.nome, simulado: true, publico: c.publico }
  const a = await get(c.meta_adset_id, { fields: 'name,targeting,effective_status' })
  const geo = a.targeting?.geo_locations || {}
  const cidades = geo.cities || []
  const meta = await centroDasCidades(cidades.map((x: any) => String(x.key)))
  return {
    campanha: c.nome, conjunto: a.name, situacao: a.effective_status,
    cidades: cidades.map((x: any) => ({ key: x.key, nome: meta[x.key]?.name || x.name, estado: meta[x.key]?.region, pais: meta[x.key]?.country_code, raio_km: x.radius ?? null, centro: meta[x.key] ? [meta[x.key].latitude, meta[x.key].longitude] : null })),
    pontos: (geo.custom_locations || []).map((x: any) => ({ latitude: x.latitude, longitude: x.longitude, raio_km: x.radius, unidade: x.distance_unit, nome: x.name || null })),
    tipos: geo.location_types || null, idade: [a.targeting?.age_min, a.targeting?.age_max],
  }
}
export async function mudaRaioCampanha(campanha_id: string, raio_km: number, por: string) {
  const c = await db.um('campanhas', { id: campanha_id })
  if (!c) throw new Error('campanha não existe')
  const raio = Math.round(Number(raio_km))
  if (!(raio >= 1 && raio <= 80)) throw new Error('raio tem que ser de 1 a 80 km')
  if (!metaReal() || !c.meta_adset_id || String(c.meta_adset_id).startsWith('sim_')) throw new Error('campanha simulada: não dá pra mudar na Meta')
  const a = await get(c.meta_adset_id, { fields: 'targeting' })
  const t = a.targeting || {}, geo = t.geo_locations || {}
  // o centro: a cidade que já está na campanha (ou o ponto que já está lá)
  let centro: { latitude: number; longitude: number; nome: string; estado?: string } | null = null
  const cid = (geo.cities || [])[0]
  if (cid) { const m = (await centroDasCidades([String(cid.key)]))[String(cid.key)]; if (m?.latitude != null) centro = { latitude: Number(m.latitude), longitude: Number(m.longitude), nome: m.name, estado: m.region } }
  // a Meta não devolve o centro de toda cidade: as conhecidas vão daqui (coordenadas oficiais, Wikipédia/IBGE)
  if (!centro && cid && CENTROS[String(cid.key)]) centro = CENTROS[String(cid.key)]
  if (!centro && geo.custom_locations?.[0]) { const p = geo.custom_locations[0]; centro = { latitude: Number(p.latitude), longitude: Number(p.longitude), nome: p.name || 'ponto' } }
  if (!centro) throw new Error('não achei o centro da cidade dessa campanha')
  const novoGeo = raio >= 17 && cid
    ? { cities: [{ key: cid.key, radius: raio, distance_unit: 'kilometer' }], location_types: geo.location_types || ['home', 'recent'] }
    : { custom_locations: [{ latitude: centro.latitude, longitude: centro.longitude, radius: raio, distance_unit: 'kilometer' }], location_types: geo.location_types || ['home', 'recent'] }
  const { geo_locations: _g, ...resto } = t
  await post(c.meta_adset_id, { targeting: { ...resto, geo_locations: novoGeo } })
  await db.atualiza('campanhas', { id: c.id }, { publico: { ...(c.publico || {}), raio_km: raio, centro: { latitude: centro.latitude, longitude: centro.longitude, cidade: centro.nome, estado: centro.estado || null } } })
  await db.evento('campanha_raio', c.negocio_id, { campanha_id: c.id, raio_km: raio, centro, por })
  return publicoDaCampanha(c.id)
}
