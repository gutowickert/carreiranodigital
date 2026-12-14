// Raio-X do Negócio: e-mail "teu raio-x está pronto" com o link do relatório, pelo Resend.
// Usa o mesmo envio do Clientes de Volta (lib/clientesdevolta/email.ts): RESEND_API_KEY e o remetente CDV_EMAIL_DE (domínio verificado no Resend).
// Sem remetente configurado não envia e não quebra: o link aparece na própria página de obrigado.
import { enviaEmail, esc, SUPORTE } from '@/lib/clientesdevolta/email'
import { rxConfig } from './config'

export { enviaEmail }

function moldura(titulo: string, textoHtml: string, botao: string, link: string) {
  return `<div style="background:#f6f4fb;padding:28px 12px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4dff0;border-radius:16px;padding:30px 26px;color:#17122a">
<div style="font-size:13px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#6d28d9">${esc(rxConfig.marca)}</div>
<h1 style="font-size:24px;line-height:1.25;color:#17122a;margin:12px 0 12px">${esc(titulo)}</h1>
<div style="font-size:16px;line-height:1.6;color:#3d3654;margin:0 0 22px">${textoHtml}</div>
<a href="${link}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:bold;font-size:17px;padding:15px 26px;border-radius:999px">${esc(botao)}</a>
<p style="font-size:13px;color:#6e6885;margin-top:24px;line-height:1.5">Guarda este e-mail: o botão leva sempre pro teu raio-x, com o chat da Maia por 30 dias.<br>Precisa de ajuda? Responde este e-mail ou escreve pra <a href="mailto:${SUPORTE}" style="color:#6d28d9">${SUPORTE}</a>.</p>
<p style="font-size:12px;color:#9891ad;margin-top:14px">Carreira no Digital</p>
</div></div>`
}

export const emailPronto = (nome: string, negocio: string, nota: number | null, link: string, refeito = false) => moldura(
  `${nome ? esc(nome.split(' ')[0]) + ', o' : 'O'} ${refeito ? 'teu novo' : 'teu'} raio-x está pronto`,
  `Eu sou a Maia, especialista de marketing da Carreira no Digital. Terminei o raio-x ${negocio ? 'do <b>' + esc(negocio) + '</b>' : 'do teu negócio'}`
  + (nota != null ? `: a nota geral ficou em <b>${String(nota.toFixed(1)).replace('.', ',')}</b>, lado a lado com os 3 concorrentes da tua cidade.` : ', lado a lado com os 3 concorrentes da tua cidade.')
  + ' Lá dentro tem o porquê de cada nota, o que os clientes dizem, os textos prontos pra copiar e o plano de 30 dias. E eu fico no chat pra tirar as tuas dúvidas.',
  'Abrir meu raio-x', link)
