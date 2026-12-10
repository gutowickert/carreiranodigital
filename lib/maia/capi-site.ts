// Maia: devolve pra Meta, pelo PIXEL DO SITE, quem chegou do anúncio e quem comprou (10/12, Resolve).
// O conversoes.ts cobre o anúncio que cai direto no WhatsApp (ctwa_clid). Aqui é o outro caminho: anúncio → site (/bolao) →
// botão do WhatsApp com o código da visita (#Z…, funil-anuncio.ts). A venda acontece na conversa, então o evento vai como
// action_source 'chat', com o telefone e o id do lead em hash (sha256) e, quando a visita trouxe, o fbclid (fbc).
//   - Lead: o contato novo que veio de uma visita do anúncio (o mesmo que o funil conta em CONVERSOU)
//   - Purchase: a venda marcada (funil.ganhou), com o valor DESTA venda, em BRL
// Liga POR NEGÓCIO: meta.capi_site = { ligado: true } + meta.pixel_site; e só vale com o atendimento ligado (meta.wa.atende).
// Teste: meta.capi_site.teste = código do Gerenciador de Eventos (ou MAIA_CAPI_TESTE) → os eventos vão como teste.
// Sem MAIA_META_REAL=1 é simulado. Chave: a do usuário do sistema (MAIA_ADS_TOKEN / FB_ADS_TOKEN), que precisa do pixel atribuído.
// Cada envio fica em maia_eventos 'capi' (canal 'site'); event_id evita mandar duas vezes. Nunca derruba atendimento nem venda.
import { createHash } from 'node:crypto'
import { maiaDb as db } from './db'
import { metaReal } from './meta'

const GRAPH = 'https://graph.facebook.com/v25.0'
const TOKEN = () => process.env.MAIA_ADS_TOKEN || process.env.FB_ADS_TOKEN || ''
const sha = (v: string) => createHash('sha256').update(v).digest('hex')
const pixelDe = (neg: any) => { const p = String(neg?.meta?.pixel_site || '').trim(); return /^\d{6,}$/.test(p) ? p : '' }
type Res = { ok: boolean; erro?: string; pulou?: string; simulado?: boolean }

export const capiSiteLigado = (neg: any) => neg?.meta?.capi_site?.ligado === true && neg?.meta?.wa?.atende === true && !!pixelDe(neg)

// telefone só com dígitos e com o 55 na frente (o formato que a Meta pede antes do hash)
const fone = (t: string) => { const d = String(t || '').replace(/\D/g, ''); return d ? (d.startsWith('55') ? d : '55' + d) : '' }

async function jaFoi(negocio_id: string, event_id: string) {
  return (await db.lista('eventos', { negocio_id, tipo: 'capi' })).some(e => e.detalhe?.event_id === event_id && e.detalhe?.ok)
}

// o fbclid e a hora da visita do anúncio, guardados no evento 'site' do lead (funil-anuncio.ts marcaSite)
async function visitaDoLead(lead: any) {
  const evs = await db.lista('lead_eventos', { lead_id: lead.id, tipo: 'site' }, { ordem: 'criado_em', desc: true })
  const v = evs.find(e => e.detalhe?.anuncio)
  return v ? { fbclid: v.detalhe?.fbclid || null, em: v.detalhe?.visitou_em || v.criado_em } : null
}

export async function enviaSite(neg: any, lead: any, ev: { nome: 'Lead' | 'Purchase'; event_id: string; valor?: number | null; quando?: Date; teste?: string }): Promise<Res> {
  try {
    const pixel = pixelDe(neg)
    if (!pixel) return { ok: false, pulou: 'sem pixel do site' }
    if (!ev.teste && await jaFoi(neg.id, ev.event_id)) return { ok: true, pulou: 'já enviado' }
    const visita = await visitaDoLead(lead).catch(() => null)
    const ph = fone(lead?.telefone || '')
    const user_data: any = { external_id: [sha(String(lead.id))], country: [sha('br')], ...(ph ? { ph: [sha(ph)] } : {}) }
    if (visita?.fbclid) user_data.fbc = `fb.1.${Date.parse(visita.em) || Date.now()}.${visita.fbclid}`
    const dado: any = {
      event_name: ev.nome, event_time: Math.floor((ev.quando || new Date()).getTime() / 1000), event_id: ev.event_id,
      action_source: 'chat', user_data,
      ...(ev.nome === 'Purchase' ? { custom_data: { currency: 'BRL', value: Number(ev.valor) || 0 } } : {}),
    }
    const teste = ev.teste || neg?.meta?.capi_site?.teste || process.env.MAIA_CAPI_TESTE || ''
    const corpo: any = { data: [dado], ...(teste ? { test_event_code: teste } : {}) }
    let r: Res
    if (!metaReal()) r = { ok: true, simulado: true }
    else if (!TOKEN()) r = { ok: false, erro: 'falta a chave do usuário do sistema (MAIA_ADS_TOKEN)' }
    else {
      const res = await fetch(`${GRAPH}/${pixel}/events?access_token=${encodeURIComponent(TOKEN())}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000),
      })
      const j: any = await res.json().catch(() => ({}))
      r = !res.ok || j.error ? { ok: false, erro: 'Meta: ' + String(j?.error?.error_user_msg || j?.error?.message || res.status).slice(0, 300) }
        : { ok: (j.events_received ?? 1) > 0, ...((j.events_received ?? 1) > 0 ? {} : { erro: 'a Meta não recebeu' }) }
    }
    await db.evento('capi', neg.id, { canal: 'site', evento: ev.nome, event_id: ev.event_id, lead_id: lead.id, valor: ev.valor ?? null, ok: r.ok, erro: r.erro || null, simulado: !metaReal(), teste: teste || undefined, com_fbc: !!user_data.fbc })
    return r
  } catch (e: any) {
    await db.evento('capi', neg.id, { canal: 'site', evento: ev.nome, event_id: ev.event_id, ok: false, erro: String(e?.message || e).slice(0, 300) }).catch(() => null)
    return { ok: false, erro: String(e?.message || e) }
  }
}

// o contato novo veio de uma visita do anúncio (o atendente chama depois do marcaSite)
export async function leadDoSite(neg: any, lead: any) {
  if (!capiSiteLigado(neg) || !lead?.id) return { ok: false, pulou: 'desligado' }
  return enviaSite(neg, lead, { nome: 'Lead', event_id: `Lead-site-${lead.id}` })
}

// a venda foi marcada (funil.ganhou): só se o lead veio do anúncio pelo site
export async function vendaNoPixel(lead: any, valor: number | null | undefined) {
  try {
    if (!lead?.id) return { ok: false, pulou: 'sem lead' }
    const neg = await db.um('negocios', { id: lead.negocio_id })
    if (!capiSiteLigado(neg)) return { ok: false, pulou: 'desligado' }
    if (!(await visitaDoLead(lead))) return { ok: false, pulou: 'o lead não veio do anúncio pelo site' }
    const quando = new Date(lead.ganho_em || Date.now())
    return await enviaSite(neg, lead, { nome: 'Purchase', event_id: `Purchase-site-${lead.id}-${Math.floor(quando.getTime() / 1000)}`, valor, quando })
  } catch (e: any) { return { ok: false, erro: String(e?.message || e) } }
}
