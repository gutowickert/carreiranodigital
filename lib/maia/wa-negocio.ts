// Maia: o WhatsApp do PRÓPRIO negócio (05/11, pro Tech Provider). Cada negócio conecta o número dele pelo cadastro
// incorporado (Embedded Signup); o número fica em negocios.wa_phone_id e a chave em negocios.meta.wa.token.
// Daí a Maia atende os clientes do negócio por esse número, com a chave dele. Os eventos chegam em /api/maia/whats/webhook.
// Trava: só sai mensagem pra cliente com MAIA_CLIENTES_LIGADO=1 E o atendimento ligado no negócio (meta.wa.atende = true),
// que a equipe liga no painel depois de testar.
// 07/11: a chave fica cifrada no banco quando há MAIA_CRIPTO_CHAVE (lib/maia/segredo.ts)
import { tokenWa } from './segredo'

const GRAPH = 'https://graph.facebook.com/v25.0'

export type WaNegocio = { phone: string; token: string; waba?: string | null }
export const waDoNegocio = (neg: any): WaNegocio | null => {
  const token = neg?.wa_phone_id ? tokenWa(neg) : ''
  return token ? { phone: String(neg.wa_phone_id), token, waba: neg.meta?.wa?.waba_id || null } : null
}
export const atendimentoLigado = (neg: any) => process.env.MAIA_CLIENTES_LIGADO === '1' && neg?.meta?.wa?.atende === true && !!waDoNegocio(neg)
// 28/11: WhatsApp do negócio conectado, mas a equipe ainda não ligou o atendimento (configurando). Nesse estado a Maia não
// atende, não cria contato e não fala com o dono sobre clientes. No teste local não vale: lá tudo é simulado
export const emConfiguracao = (neg: any) => !(process.env.MAIA_LOCAL === '1' && !process.env.VERCEL) && !!waDoNegocio(neg) && neg?.meta?.wa?.atende !== true

type Envio = { ok: boolean; wamid?: string; erro?: string; codigo?: number }
const so = (t: string) => String(t || '').replace(/\D/g, '')

async function manda(w: WaNegocio, corpo: any): Promise<Envio> {
  try {
    const r = await fetch(`${GRAPH}/${w.phone}/messages`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + w.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...corpo }), signal: AbortSignal.timeout(15000),
    })
    const j: any = await r.json().catch(() => ({}))
    if (!r.ok) return { ok: false, erro: String(j?.error?.message || JSON.stringify(j)).slice(0, 300), codigo: j?.error?.code }
    return { ok: true, wamid: j?.messages?.[0]?.id }
  } catch (e: any) { return { ok: false, erro: e?.message || 'falha no envio' } }
}

export const enviaTextoNeg = (w: WaNegocio, para: string, texto: string) => manda(w, { to: so(para), type: 'text', text: { body: texto.slice(0, 4000), preview_url: /https?:\/\//.test(texto) } })
export const enviaImagemNeg = (w: WaNegocio, para: string, link: string, legenda?: string) => manda(w, { to: so(para), type: 'image', image: { link, ...(legenda ? { caption: legenda.slice(0, 1000) } : {}) } })
export const enviaVideoNeg = (w: WaNegocio, para: string, link: string, legenda?: string) => manda(w, { to: so(para), type: 'video', video: { link, ...(legenda ? { caption: legenda.slice(0, 1000) } : {}) } })
// 08/11 (T12): a resposta em áudio (Ogg Opus) por link
export const enviaAudioNeg = (w: WaNegocio, para: string, link: string) => manda(w, { to: so(para), type: 'audio', audio: { link } })
// 15/12 (Zart): o Pix dentro do WhatsApp, num cartão com o botão "Copiar código Pix" (mensagem order_details, Pix copia e cola)
export type PixCartao = { codigo: string; nome: string; chave: string; tipo: 'CNPJ' | 'CPF' | 'EMAIL' | 'PHONE' | 'EVP'; centavos: number; item: string; ref: string; corpo: string; rodape?: string }
export const enviaPixNeg = (w: WaNegocio, para: string, p: PixCartao) => manda(w, {
  recipient_type: 'individual', to: so(para), type: 'interactive',
  interactive: {
    type: 'order_details',
    body: { text: p.corpo.slice(0, 1000) },
    ...(p.rodape ? { footer: { text: p.rodape.slice(0, 60) } } : {}),
    action: {
      name: 'review_and_pay',
      parameters: {
        reference_id: p.ref.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60), type: 'digital-goods', payment_type: 'br', currency: 'BRL',
        payment_settings: [{ type: 'pix_dynamic_code', pix_dynamic_code: { code: p.codigo, merchant_name: p.nome, key: p.chave, key_type: p.tipo } }],
        total_amount: { value: p.centavos, offset: 100 },
        order: { status: 'pending', tax: { value: 0, offset: 100 }, subtotal: { value: p.centavos, offset: 100 },
          items: [{ retailer_id: 'compra', name: p.item.slice(0, 60), amount: { value: p.centavos, offset: 100 }, quantity: 1 }] },
      },
    },
  },
})
export const marcaLidaNeg =(w: WaNegocio, wamid: string) => manda(w, { status: 'read', message_id: wamid })
export function enviaModeloNeg(w: WaNegocio, para: string, nome: string, corpo: string[], idioma = 'pt_BR') {
  const components = corpo.length ? [{ type: 'body', parameters: corpo.map(t => ({ type: 'text', text: String(t).replace(/[\n\t]+/g, ' ').slice(0, 900) })) }] : []
  return manda(w, { to: so(para), type: 'template', template: { name: nome, language: { code: idioma }, ...(components.length ? { components } : {}) } })
}

// mídia que o cliente mandou pro número do negócio
export async function baixaMidiaNeg(w: WaNegocio, id: string) {
  const r = await fetch(`${GRAPH}/${id}`, { headers: { Authorization: 'Bearer ' + w.token }, signal: AbortSignal.timeout(15000) })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok || !j.url) throw new Error('mídia: ' + (j?.error?.message || r.status))
  const b = await fetch(j.url, { headers: { Authorization: 'Bearer ' + w.token }, signal: AbortSignal.timeout(30000) })
  if (!b.ok) throw new Error('mídia: download ' + b.status)
  return { buf: Buffer.from(await b.arrayBuffer()), mime: String(j.mime_type || b.headers.get('content-type') || 'image/jpeg') }
}
