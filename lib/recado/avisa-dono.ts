// Recado Encantado: aviso no celular do Guto (11/10) quando entra pedido completo e quando a venda confirma.
// Push pelo app ntfy (canal privado em RECADO_NTFY_TOPICO) + e-mail (RECADO_AVISO_EMAIL, pelo Resend). Nunca derruba o pedido.
import { enviaEmail, moldura } from '@/lib/recado/email'
import { recadoConfig as cfg } from '@/lib/recado/config'

const PAINEL = 'https://recadoencantando.com.br/painel'
export const nomeProduto = (personagem: string, pacote: string) => {
  const pac = (cfg.pacotes as any)[personagem]?.[pacote]
  return (personagem === 'noel' ? 'Papai Noel · ' : '') + (pac?.nome || `${personagem}/${pacote}`)
}
export const reais = (v: number) => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',')

// 15/12 (Guto: "todas minhas notificações pela Maia"): o WhatsApp do Guto agora sai pelo número central da Maia (lib/aviso-guto).
// O push do ntfy e o número oficial da escola (modelo cnd_aviso_recado), que eram o caminho de antes, ficaram de RESERVA: só rodam se
// o número da Maia falhar. O e-mail segue igual (é registro, não notificação no celular).
async function whatsEscola(titulo: string, texto: string) {
  const quem = process.env.RECADO_AVISO_WHATS_EMAIL || process.env.RECADO_AVISO_EMAIL
  if (!quem) return null
  const { supabaseAdmin: sb } = await import('@/lib/supabase-admin'), { enviarAoTime } = await import('@/lib/assistente')
  const { data } = await sb.from('usuarios_perfil').select('id, org_id, nome, apelido, email, whatsapp, assistente_ultima_msg_em, assistente_bom_dia').eq('email', quem).not('whatsapp', 'is', null).limit(1)
  const u: any = data?.[0]; if (!u) return null
  const limpo = (s: string) => s.replace(/[\n\r]+/g, ' · ').replace(/\s{2,}/g, ' ').trim().slice(0, 900)
  return enviarAoTime(u, `*${titulo}*\n${texto}\n${PAINEL}`, { nome: 'cnd_aviso_recado', params: [limpo(titulo.replace(/[^\p{L}\p{N} !,.]/gu, '').trim()), limpo(texto)] })
}
function pushNtfy(titulo: string, texto: string, tags: string) {
  const topico = process.env.RECADO_NTFY_TOPICO
  if (!topico) return Promise.resolve(null)
  // formato JSON do ntfy: aceita acento no título (cabeçalho HTTP não aceita)
  return fetch('https://ntfy.sh/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: topico, title: titulo, message: texto, tags: tags.split(','), click: PAINEL, priority: tags.includes('moneybag') ? 4 : 3 }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null)
}

export async function avisaDono(titulo: string, texto: string, tags = 'bell') {
  const tarefas: Promise<any>[] = []
  const { avisaGuto } = await import('@/lib/aviso-guto')
  tarefas.push(avisaGuto(titulo, texto, { sem_prefixo: true, curto: `${titulo}: ${texto}`,
    reserva: () => Promise.all([pushNtfy(titulo, texto, tags), whatsEscola(titulo, texto).catch(() => null)]) }).catch(() => null))
  const email = process.env.RECADO_AVISO_EMAIL
  if (email) tarefas.push(enviaEmail(email, titulo, moldura(titulo, texto.replace(/\n/g, '<br>'), 'Abrir o painel', PAINEL, false)).catch(() => null))
  await Promise.all(tarefas)
}
