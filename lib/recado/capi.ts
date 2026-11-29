// Recado Encantado (29/11): o funil vai pra Meta também pelo servidor (API de Conversões), além do Pixel do navegador.
// Motivo: quem vem do navegador do Instagram no iPhone perde o Pixel, e a campanha de vendas via 0 checkout e 0 compra.
// Eventos: InitiateCheckout (pedido criado), AddPaymentInfo (cobrança gerada) e Purchase (pagamento confirmado no aviso do Asaas).
// O event_id é o mesmo do navegador (rastro.js), então a Meta conta uma vez só: IC = origem.ic_id, API = 'api-'+código, Purchase = código.
// Nunca quebra nem atrasa o pedido: quem chama usa after() (depois da resposta), aqui tem timeout de 5 s e tudo em try/catch.
// Cada envio fica em recado_eventos (tipo 'capi'). Pedido de teste (origem.teste) vai com test_event_code; o navegador do dono não vai.
// Variáveis: RECADO_PIXEL_ID (padrão: o pixel das páginas), RECADO_CAPI_TOKEN (padrão: FB_ADS_TOKEN, usuário do sistema), RECADO_CAPI=0 desliga.
import { createHash } from 'crypto'
import { recadoDb as db } from './db'
import { recadoConfig as cfg } from './config'

const GRAPH = 'https://graph.facebook.com/v25.0'
const PIXEL = () => process.env.RECADO_PIXEL_ID || '1739805330556259'
const TOKEN = () => (process.env.RECADO_CAPI_TOKEN || process.env.FB_ADS_TOKEN || '').trim()
const sha = (v?: string | null) => { const s = String(v || '').trim().toLowerCase(); return s ? createHash('sha256').update(s).digest('hex') : undefined }
const telefone = (v?: string | null) => { let d = String(v || '').replace(/\D/g, ''); if (!d) return undefined; if (!d.startsWith('55')) d = '55' + d; return createHash('sha256').update(d).digest('hex') }

// o que o servidor guarda no pedido pra mandar a compra depois (o aviso do Asaas não traz o navegador da pessoa)
export function rastroMeta(req: { headers: Headers }, origem: any) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || null
  const ok = (s: any, re: RegExp, n = 300) => (typeof s === 'string' && re.test(s) ? s.slice(0, n) : null)
  return {
    fbp: ok(origem?.fbp, /^fb\.\d\.\d+\.\d+$/),
    // sem o cookie _fbc (navegador do Instagram): monta do fbclid do link do anúncio, no formato que a Meta pede
    fbc: ok(origem?.fbc, /^fb\.\d\.\d+\.[\w-]+$/, 400) || (ok(origem?.fbclid, /^[\w-]{10,}$/, 380) ? `fb.1.${Date.now()}.${origem.fbclid}` : null),
    ic_id: ok(origem?.ic_id, /^[\w-]{6,80}$/, 80),
    ip: ip ? ip.slice(0, 60) : null,
    ua: (req.headers.get('user-agent') || '').slice(0, 300) || null,
    url: ok(origem?.url, /^https:\/\//, 300),
  }
}

type Pedido = { id: string; codigo: string; personagem: string; pacote: string; preco: number; contato?: any; origem?: any }
type Nome = 'InitiateCheckout' | 'AddPaymentInfo' | 'Purchase'

export async function enviaMeta(nome: Nome, p: Pedido): Promise<void> {
  try {
    const o = p.origem || {}, m = o.meta || {}
    if (process.env.RECADO_CAPI === '0' || o.dono || o.cortesia || o.irmao_de) return
    const token = TOKEN(); if (!token) { await db.evento(p.id, 'capi', { evento: nome, ok: false, erro: 'sem token (RECADO_CAPI_TOKEN/FB_ADS_TOKEN)' }).catch(() => {}); return }
    const event_id = nome === 'Purchase' ? p.codigo : nome === 'AddPaymentInfo' ? 'api-' + p.codigo : (m.ic_id || 'ic-' + p.codigo)
    const ct = p.contato || {}
    const user_data: any = { external_id: [sha(o.visitante || p.codigo)] }
    const em = sha(ct.email); if (em) user_data.em = [em]
    const ph = telefone(ct.whatsapp); if (ph) user_data.ph = [ph]
    const fn = sha(String(ct.responsavel || '').split(' ')[0]); if (fn) user_data.fn = [fn]
    if (m.fbp) user_data.fbp = m.fbp
    if (m.fbc) user_data.fbc = m.fbc
    if (m.ip) user_data.client_ip_address = m.ip
    if (m.ua) user_data.client_user_agent = m.ua
    const produto = `${p.personagem}/${p.pacote}`
    const ev = {
      event_name: nome, event_time: Math.floor(Date.now() / 1000), event_id, action_source: 'website',
      event_source_url: m.url || cfg.urlSite + '/recado/pedido.html', user_data,
      custom_data: { currency: 'BRL', value: +(+p.preco || 0).toFixed(2), content_ids: [produto], content_type: 'product', order_id: p.codigo },
    }
    const teste = o.teste ? (typeof o.teste === 'string' && /^TEST\w+$/.test(o.teste) ? o.teste : process.env.RECADO_CAPI_TESTE || 'TESTRECADO') : null
    const corpo: any = { data: [ev], ...(teste ? { test_event_code: teste } : {}) }
    const r = await fetch(`${GRAPH}/${PIXEL()}/events`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(5000) })
    const j: any = await r.json().catch(() => ({}))
    const ok = r.ok && (j.events_received ?? 0) > 0
    if (!ok) console.error('recado/capi', nome, p.codigo, JSON.stringify(j.error || j).slice(0, 300))
    await db.evento(p.id, 'capi', { evento: nome, event_id, ok, valor: ev.custom_data.value, teste: !!teste, tem_fbp: !!m.fbp, tem_fbc: !!m.fbc, erro: ok ? null : String(j?.error?.message || r.status).slice(0, 200) }).catch(() => {})
  } catch (e: any) {
    console.error('recado/capi', nome, p?.codigo, String(e?.message || e).slice(0, 300))
    await db.evento(p.id, 'capi', { evento: nome, ok: false, erro: String(e?.message || e).slice(0, 200) }).catch(() => {})
  }
}
