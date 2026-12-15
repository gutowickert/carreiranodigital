// O AVISO PRO GUTO, um jeito só (15/12, Guto: "todas minhas notificações devem vir pela Maia, vê em todos os vigias").
// Sai pelo número central da Maia (51 99376-7137, o mesmo que fala com as equipes das lotéricas), por avisaGutoMaia:
//   janela de 24 h aberta = texto inteiro; fechada = o modelo aprovado maia_novidades com o começo do texto (ou `curto`).
// Se o número da Maia falhar (variável faltando, Meta recusou), roda a `reserva` (o jeito antigo de cada lugar: o push do ntfy,
// o número da escola), pra nenhum aviso sumir. Com MAIA_SEM_AVISO=1 ou OITO_LOCAL=1 só imprime (teste no computador).
// Muitos avisos eram "dispara e esquece" (o push era instantâneo); o WhatsApp demora mais, então o envio fica preso ao fim da
// requisição com after() do Next (na Vercel a função não morre antes de mandar).
// Quem usa: lib/oito/servico (avisaDono/avisaProblema, e por ele os avisos da equipe da Maia), lib/recado/avisa-dono (vendas e
// checkouts do Recado, Clientes de Volta, Datas, Estrelas, Raio-X), lib/matt/vigia, lib/oito/whats, lib/rastro e lib/maia/vigia-clientes.
import { after } from 'next/server'

export type AvisoGuto = { ok: boolean; janela?: boolean | null; wamid?: string | null; erro?: string; simulado?: boolean; reserva?: boolean }
type Opc = { curto?: string; sem_prefixo?: boolean; reserva?: () => Promise<any> }

async function manda(titulo: string, texto: string, opc: Opc): Promise<AvisoGuto> {
  const { avisaGutoMaia } = await import('@/lib/maia/ligacao-rick')
  const r: any = await avisaGutoMaia(String(titulo || 'aviso'), String(texto || '').slice(0, 3500), { curto: opc.curto, sem_prefixo: opc.sem_prefixo }).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
  if (!r?.ok && opc.reserva) { await opc.reserva().catch(() => null); return { ...r, reserva: true } }
  return r
}

export function avisaGuto(titulo: string, texto: string, opc: Opc = {}): Promise<AvisoGuto> {
  const p = manda(titulo, texto, opc).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
  try { after(p) } catch { /* fora de uma requisição (script): quem chamou espera */ }
  return p
}

// o push antigo (app ntfy), só como reserva quando o número da Maia falha
export async function pushReserva(titulo: string, texto: string, prioridade = 3) {
  const topico = process.env.RECADO_NTFY_TOPICO
  if (!topico) return
  await fetch('https://ntfy.sh/', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: topico, title: titulo, message: texto, tags: ['bell'], priority: prioridade }), signal: AbortSignal.timeout(8000) }).catch(() => null)
}
