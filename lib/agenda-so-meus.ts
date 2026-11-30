// AGENDA "SÓ O QUE EU CRIO" (30/11/2026, pedido do Nando pro Rick): pra quem está na lista (configuracoes 'agenda.so_o_que_crio',
// lista de ids de usuarios_perfil), a agenda mostra SÓ:
//   - os compromissos que a própria pessoa criou (agenda_eventos.criado_por = ela), e
//   - as ligações que a Maia marcou pra ela (tipo 'ligacao', dono = ela, criado_por vazio: lib/maia/ligacao-rick.ts).
//   - as ligações que ela agendou no card do lead ("Agendar ligação": tarefas_lead tipo 'ligar_agendado', vendedor = ela).
// Some o resto: reunião em que foi só chamada, tarefa, follow-up automático de lead, encontro de entrega, e as abas Time/área. O balão do
// menu segue a mesma regra (lib/agenda-balao.ts), senão ele contaria o que a tela não mostra. Tirar o id da lista desfaz tudo.
// Nada é apagado: os itens continuam no banco e aparecem pra quem criou ou pros chefes, como antes.
import { supabaseAdmin as sb } from '@/lib/supabase-admin'

let cache: { org: string; em: number; ids: string[] } | null = null
export async function soOQueCrio(org: string, euId: string): Promise<boolean> {
  if (!cache || cache.org !== org || Date.now() - cache.em > 60e3) {
    let ids: string[] = []
    try {
      const { data } = await sb.from('configuracoes').select('valor').eq('org_id', org).eq('chave', 'agenda.so_o_que_crio').maybeSingle()
      const v = JSON.parse(data?.valor || '[]')
      if (Array.isArray(v)) ids = v.filter((x: any) => typeof x === 'string')
    } catch { /* sem configuração = ninguém no modo */ }
    cache = { org, em: Date.now(), ids }
  }
  return cache.ids.includes(euId)
}
export const eventoQueEuCriei = (e: { criado_por?: string | null; usuario_id?: string | null; tipo?: string | null }, euId: string) =>
  e.criado_por === euId || (e.usuario_id === euId && e.tipo === 'ligacao' && !e.criado_por)
export const ligacaoQueAgendei = (t: { tipo?: string | null; vendedor_id?: string | null }, euId: string) => t.tipo === 'ligar_agendado' && t.vendedor_id === euId
