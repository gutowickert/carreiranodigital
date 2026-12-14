// Datas que vendem: a compra vai pra Meta também pelo servidor (API de Conversões), igual ao Clientes de Volta (lib/clientesdevolta/capi.ts).
// Pixel da escola 3968641693466078. event_id do Purchase = código do pedido (DAT-XXXXX), o mesmo que o navegador manda (obrigado.html):
// a Meta conta uma vez só. Nunca quebra nem atrasa: timeout de 5 s e tudo em try/catch. Cada envio fica em dat_eventos (tipo 'capi').
// Pedido de teste (origem.teste) ou do navegador do dono (origem.dono) não manda nada.
// Variáveis: DAT_PIXEL_ID (padrão: o pixel da escola), DAT_CAPI_TOKEN (padrão: FB_ADS_TOKEN), DAT_CAPI=0 desliga.
import { createHash } from 'crypto'
import { datDb as db } from './db'
import { datConfig as cfg } from './config'

export { rastroMeta } from '@/lib/recado/capi'   // o que o servidor guarda do navegador no pedido (fbp, fbc, ic_id, ip, navegador, url)

const GRAPH = 'https://graph.facebook.com/v25.0'
const PIXEL = () => process.env.DAT_PIXEL_ID || '3968641693466078'
const TOKEN = () => (process.env.DAT_CAPI_TOKEN || process.env.FB_ADS_TOKEN || '').trim()
const sha = (v?: string | null) => { const s = String(v || '').trim().toLowerCase(); return s ? createHash('sha256').update(s).digest('hex') : undefined }
const telefone = (v?: string | null) => { let d = String(v || '').replace(/\D/g, ''); if (!d) return undefined; if (!d.startsWith('55')) d = '55' + d; return createHash('sha256').update(d).digest('hex') }

type Pedido = { id: string; codigo: string; data_id?: string; tipo?: string; preco: number; contato?: any; origem?: any }
type Nome = 'InitiateCheckout' | 'AddPaymentInfo' | 'Purchase'

export async function enviaMeta(nome: Nome, p: Pedido): Promise<void> {
  try {
    const o = p.origem || {}, m = o.meta || {}
    if (process.env.DAT_CAPI === '0' || o.teste || o.dono) return
    const token = TOKEN(); if (!token) { await db.evento('capi', { pedido_id: p.id }, { evento: nome, ok: false, erro: 'sem token (DAT_CAPI_TOKEN/FB_ADS_TOKEN)' }); return }
    const event_id = nome === 'Purchase' ? p.codigo : nome === 'AddPaymentInfo' ? 'api-' + p.codigo : (m.ic_id || 'ic-' + p.codigo)
    const ct = p.contato || {}
    const user_data: any = { external_id: [sha(o.visitante || p.codigo)] }
    const em = sha(ct.email); if (em) user_data.em = [em]
    const ph = telefone(ct.whatsapp); if (ph) user_data.ph = [ph]
    const fn = sha(String(ct.nome || '').split(' ')[0]); if (fn) user_data.fn = [fn]
    if (m.fbp) user_data.fbp = m.fbp
    if (m.fbc) user_data.fbc = m.fbc
    if (m.ip) user_data.client_ip_address = m.ip
    if (m.ua) user_data.client_user_agent = m.ua
    const produto = 'datas/' + (p.data_id || 'data') + (p.tipo === 'upsell' ? '/upsell' : '')   // o upsell vai separado do Natal
    const ev = {
      event_name: nome, event_time: Math.floor(Date.now() / 1000), event_id, action_source: 'website',
      event_source_url: m.url || cfg.urlSite + '/datas', user_data,
      custom_data: { currency: 'BRL', value: +(+p.preco || 0).toFixed(2), content_ids: [produto], content_type: 'product', order_id: p.codigo },
    }
    const r = await fetch(`${GRAPH}/${PIXEL()}/events`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: [ev] }), signal: AbortSignal.timeout(5000) })
    const j: any = await r.json().catch(() => ({}))
    const ok = r.ok && (j.events_received ?? 0) > 0
    if (!ok) console.error('dat/capi', nome, p.codigo, JSON.stringify(j.error || j).slice(0, 300))
    await db.evento('capi', { pedido_id: p.id }, { evento: nome, event_id, ok, valor: ev.custom_data.value, tem_fbp: !!m.fbp, tem_fbc: !!m.fbc, erro: ok ? null : String(j?.error?.message || r.status).slice(0, 200) })
  } catch (e: any) {
    console.error('dat/capi', nome, p?.codigo, String(e?.message || e).slice(0, 300))
    await db.evento('capi', { pedido_id: p.id }, { evento: nome, ok: false, erro: String(e?.message || e).slice(0, 200) })
  }
}
