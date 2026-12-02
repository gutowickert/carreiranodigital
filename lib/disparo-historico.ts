// O DISPARO NA CONVERSA (02/12/2026, pedido do Nando: "quando a gente faz o disparo não aparece na conversa" — La Grife).
//
// ⚠️ O CELULAR COM E SEM O 9. A lista manda 55 51 9 8498-0462; a Meta devolve (e a conversa guarda) 55 51 8498-0462.
// Comparar o número exato não achava a conversa, e a mensagem do disparo não entrava no histórico. Toda comparação
// de telefone aqui passa por canonBR (sem o 9 do celular brasileiro), inclusive a do opt-out.
//
// A CAIXA NÃO LOTA: disparo sem resposta nunca cria conversa nem sobe conversa na lista do WhatsApp.
// QUEM AINDA NÃO TEM CONVERSA (lista fria): não cria conversa na hora (a caixa encheria com a lista inteira, pedido do
// Rick em 11/11). O texto fica guardado (webhook_logs origem 'disparo-texto') e, se a pessoa responder em até 7 dias,
// a conversa nasce já com a nossa mensagem antes da resposta (app/api/wa-oficial/webhook).
import { supabaseAdmin as sb } from '@/lib/supabase-admin'

export function canonBR(raw: string | null | undefined): string {
  let d = String(raw || '').replace(/\D/g, '')
  if (d && !d.startsWith('55') && d.length >= 10 && d.length <= 11) d = '55' + d
  if (/^55\d{2}9\d{8}$/.test(d)) d = d.slice(0, 4) + d.slice(5)
  return d
}

const JANELA_DIAS = 7

/** Grava a mensagem do disparo na conversa de quem já tem; guarda pra quem ainda não tem. Nunca lança. */
export async function disparoNoHistorico(org: string, disparoId: string, textos: Map<string, { texto: string; wamid: string | null }>) {
  try {
    if (!textos.size) return
    const porCanon = new Map<string, { tel: string; texto: string; wamid: string | null }>()
    for (const [tel, t] of textos) porCanon.set(canonBR(tel), { tel, ...t })
    const sufixos = [...porCanon.keys()].map(c => c.slice(-8))
    const convs: any[] = []
    for (let i = 0; i < sufixos.length; i += 40) {
      const { data } = await sb.from('wa_conversas').select('id, telefone, ultima_msg_em').eq('org_id', org).eq('canal', 'oficial')
        .or(sufixos.slice(i, i + 40).map(s => `telefone.ilike.%${s}`).join(','))
        .order('ultima_msg_em', { ascending: false, nullsFirst: false })
      convs.push(...(data || []))
    }
    const usadas = new Set<string>()
    for (const cv of convs) {
      const c = canonBR(cv.telefone)
      const t = porCanon.get(c)
      if (!t || usadas.has(c)) continue   // telefone com mais de uma conversa: só a mais recente
      usadas.add(c)
      // ⚠️ NÃO MEXE na ultima_msg_em da conversa (Nando, 02/12: "os disparos não podem lotar a nossa caixa"): a mensagem
      // entra no histórico, mas a conversa fica onde estava na lista. Só sobe quando a pessoa responder.
      await sb.from('wa_mensagens').insert({ org_id: org, conversa_id: cv.id, zapi_id: t.wamid, direcao: 'enviada', tipo: 'texto', texto: t.texto, status: 'enviada', canal: 'oficial' })
    }
    const pendentes = [...porCanon.entries()].filter(([c]) => !usadas.has(c))
    for (let i = 0; i < pendentes.length; i += 200) {
      await sb.from('webhook_logs').insert(pendentes.slice(i, i + 200).map(([c, t]) => ({
        org_id: org, // ⚠️ status só aceita processado/ignorado/erro (webhook_logs_status_check): com 'ok' a gravação era recusada calada (02/12)
        origem: 'disparo-texto', evento: 'sem-conversa', status: 'processado',
        payload: { tel: c, texto: t.texto, wamid: t.wamid, disparo_id: disparoId, enviado_em: new Date().toISOString() },
      })))
    }
  } catch { /* histórico é complemento; o envio já foi registrado */ }
}

/** A conversa acabou de nascer (a pessoa respondeu): põe antes a mensagem do disparo que ela recebeu. Nunca lança. */
export async function anexarDisparoPendente(org: string, conversaId: string, telefone: string) {
  try {
    const desde = new Date(Date.now() - JANELA_DIAS * 864e5).toISOString()
    const { data } = await sb.from('webhook_logs').select('payload, recebido_em').eq('origem', 'disparo-texto')
      .eq('payload->>tel', canonBR(telefone)).gte('recebido_em', desde).order('recebido_em', { ascending: false }).limit(1)
    const p: any = data?.[0]?.payload
    if (!p?.texto) return
    await sb.from('wa_mensagens').insert({ org_id: org, conversa_id: conversaId, zapi_id: p.wamid || null, direcao: 'enviada', tipo: 'texto', texto: p.texto, status: 'enviada', canal: 'oficial', criado_em: p.enviado_em || data![0].recebido_em })
  } catch { /* a resposta da pessoa entra de qualquer jeito */ }
}

/** Os opt-outs, comparados sem o 9 (a lista do opt-out vem da Meta, sem o 9; a do disparo, às vezes com). */
export async function optoutsCanon(org: string): Promise<Set<string>> {
  const { data } = await sb.from('wa_optout').select('telefone').eq('org_id', org).limit(10000)
  return new Set((data || []).map((o: any) => canonBR(o.telefone)))
}
