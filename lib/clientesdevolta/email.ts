// Clientes de Volta: e-mail pro aluno (link de acesso à área do passo a passo), pelo Resend.
// Chave: RESEND_API_KEY (a mesma do Recado). Remetente: CDV_EMAIL_DE (ex.: "Carreira no Digital <maia@carreiranodigital.com>").
// 12/12: o repo não tem remetente da escola no Resend (só recadoencantando.com.br e as marcas do Oito). Sem CDV_EMAIL_DE, não envia e não quebra:
// o link de acesso aparece na própria página de obrigado. O domínio do remetente precisa estar verificado na conta do Resend.
import { cdvConfig } from './config'

export const SUPORTE = process.env.CDV_SUPORTE_EMAIL || 'contato@carreiranodigital.com'
export const esc = (s: string) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

// moldura clara no padrão da escola (lavanda, cartão branco, roxo da marca)
export function moldura(titulo: string, textoHtml: string, botao: string, link: string) {
  return `<div style="background:#f6f4fb;padding:28px 12px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4dff0;border-radius:16px;padding:30px 26px;color:#17122a">
<div style="font-size:13px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#6d28d9">${esc(cdvConfig.marca)}</div>
<h1 style="font-size:24px;line-height:1.25;color:#17122a;margin:12px 0 12px">${esc(titulo)}</h1>
<div style="font-size:16px;line-height:1.6;color:#3d3654;margin:0 0 22px">${textoHtml}</div>
<a href="${link}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:bold;font-size:17px;padding:15px 26px;border-radius:999px">${esc(botao)}</a>
<p style="font-size:13px;color:#6e6885;margin-top:24px;line-height:1.5">Guarde este e-mail: o botão leva sempre pro seu passo a passo.<br>Precisa de ajuda? Responda este e-mail ou escreva pra <a href="mailto:${SUPORTE}" style="color:#6d28d9">${SUPORTE}</a>.</p>
<p style="font-size:12px;color:#9891ad;margin-top:14px">Carreira no Digital</p>
</div></div>`
}

// extra (13/12, lembretes): nomeDe troca o nome que aparece no remetente (o endereço continua o de CDV_EMAIL_DE); headers vão junto (ex.: List-Unsubscribe)
export const remetenteComNome = (de: string, nome: string) => { const end = (de.match(/<([^>]+)>/) || [, de])[1]!.trim(); return `"${nome.replace(/"/g, '')}" <${end}>` }
export async function enviaEmail(para: string, assunto: string, html: string, extra: { nomeDe?: string; headers?: Record<string, string> } = {}): Promise<{ enviado: boolean; id?: string; motivo?: string }> {
  const chave = process.env.RESEND_API_KEY, de0 = process.env.CDV_EMAIL_DE
  const de = de0 && extra.nomeDe ? remetenteComNome(de0, extra.nomeDe) : de0
  if (!chave || !de) return { enviado: false, motivo: !chave ? 'sem RESEND_API_KEY' : 'sem CDV_EMAIL_DE' }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(para || '')) return { enviado: false, motivo: 'e-mail inválido' }
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: de, to: [para], reply_to: SUPORTE, subject: assunto, html, ...(extra.headers ? { headers: extra.headers } : {}) }), signal: AbortSignal.timeout(12000) })
    const j: any = await r.json().catch(() => ({}))
    return r.ok ? { enviado: true, id: j.id } : { enviado: false, motivo: 'Resend ' + r.status + ': ' + JSON.stringify(j).slice(0, 160) }
  } catch (e: any) { return { enviado: false, motivo: String(e?.message || e) } }
}

export const emailAcesso = (nome: string, link: string) => moldura(
  `${nome ? nome.split(' ')[0] + ', seu' : 'Seu'} passo a passo está liberado`,
  'O pagamento foi confirmado. A Maia já está esperando você na área do Clientes de Volta: ela vai junto com você, missão por missão, até a primeira mensagem sair pros seus clientes. Comece pelo perfil do seu negócio (leva 2 minutos).',
  'Entrar no meu passo a passo', link)

export const emailBump = (nome: string, link: string) => moldura(
  'Missão extra liberada',
  `${nome ? esc(nome.split(' ')[0]) + ', a' : 'A'} missão "${esc(cdvConfig.bump.nome)}" já está aberta no seu passo a passo.`,
  'Abrir a missão', link)
