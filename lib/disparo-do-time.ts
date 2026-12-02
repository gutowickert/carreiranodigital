// DISPARO DO TIME (02/12/2026, pedido do Nando). Alguns disparos são conversa de PESSOA, não de robô: o "análise grátis"
// do Rick ("Oi, tudo bem? Aqui é o Ricardo, da escola…") cita a empresa pelo nome. Se a IA do plantão respondesse
// perguntando "qual é o teu negócio?", a oferta morria. Então quem responde a um desses disparos (nos últimos 7 dias):
//   - fica com a IA do plantão PAUSADA no lead (lib/plantao.ts, plantao_pausa). Só volta com "Devolver pra IA";
//   - ganha a tarefa "Responder" pra quem disparou, e o time recebe o aviso no celular;
//   - quem ainda não é lead segue na caixa de Disparos como sempre; virando lead por lá, já nasce pausado.
// Quais modelos são "do time": configuracoes 'disparo.do_time' (lista de nomes de modelo da Meta); sem ela, o padrão abaixo.
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { pausadoNoPlantao, pausarNoPlantao } from '@/lib/plantao'
import { enviarPush } from '@/lib/push'

const PADRAO = ['cnd_analise_gratis']
const JANELA_DIAS = 7

async function modelosDoTime(org: string): Promise<string[]> {
  try {
    const { data } = await sb.from('configuracoes').select('valor').eq('org_id', org).eq('chave', 'disparo.do_time').maybeSingle()
    if (data?.valor) { const v = JSON.parse(data.valor); if (Array.isArray(v)) return v.filter((x: any) => typeof x === 'string') }
  } catch { /* configuração mal escrita = o padrão */ }
  return PADRAO
}

export type DisparoDoTime = { disparoId: string; nome: string; modelo: string; criadoPor: string | null }

/** Este telefone recebeu, nos últimos 7 dias, um disparo de modelo "do time"? */
export async function disparoDoTime(org: string, telefone: string): Promise<DisparoDoTime | null> {
  const sufixo = String(telefone || '').replace(/\D/g, '').slice(-8)
  if (sufixo.length < 8) return null
  const desde = new Date(Date.now() - JANELA_DIAS * 864e5).toISOString()
  const { data: envios } = await sb.from('wa_disparo_envios').select('disparo_id, enviado_em')
    .ilike('telefone', `%${sufixo}`).gte('enviado_em', desde).order('enviado_em', { ascending: false }).limit(10)
  const ids = [...new Set((envios || []).map(e => e.disparo_id).filter(Boolean))]
  if (!ids.length) return null
  const modelos = await modelosDoTime(org)
  const { data: ds } = await sb.from('wa_disparos').select('id, nome, template_nome, criado_por').in('id', ids)
  // o mais recente que for do time
  for (const id of ids) {
    const d = (ds || []).find(x => x.id === id)
    if (d && modelos.includes(d.template_nome)) return { disparoId: d.id, nome: d.nome, modelo: d.template_nome, criadoPor: d.criado_por || null }
  }
  return null
}

/** A pessoa respondeu um disparo do time: pausa a IA nesse lead, cria a tarefa e avisa. Idempotente; nunca lança. */
export async function timeAssumeDoDisparo(org: string, leadId: string, d: DisparoDoTime, texto?: string | null) {
  try {
    const { data: lead } = await sb.from('leads').select('id, nome, vendedor_id').eq('id', leadId).maybeSingle()
    if (!lead) return
    if (!(await pausadoNoPlantao(leadId)).pausado) await pausarNoPlantao(leadId, `respondeu o disparo "${d.nome}" (${d.modelo}), que é conversa do time`)
    const dono = d.criadoPor || lead.vendedor_id || null
    const { data: aberta } = await sb.from('tarefas_lead').select('id').eq('lead_id', leadId).eq('tipo', 'responder_disparo')
      .eq('concluida', false).eq('cancelada', false).limit(1)
    if (!aberta?.length) {
      await sb.from('tarefas_lead').insert({
        org_id: org, lead_id: leadId, vendedor_id: dono, tipo: 'responder_disparo',
        titulo: `Responder — ${lead.nome || 'contato'} respondeu "${d.nome}"`,
        descricao: `Respondeu o disparo "${d.nome}"${texto ? `: "${String(texto).slice(0, 200)}"` : ''}. A IA não responde nesta conversa: é com o time.`,
        data_vencimento: new Date().toISOString(),
      })
      await enviarPush(`💬 ${lead.nome || 'Contato'} respondeu "${d.nome}"`, `${String(texto || '').slice(0, 100)} · A IA ficou fora: é com o time.`, `/dashboard/crm?lead=${leadId}`)
    }
  } catch { /* o recebimento da mensagem nunca depende disto */ }
}
