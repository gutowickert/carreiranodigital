// AGENDA "SÓ O QUE EU CRIO" (30/11/2026, pedido do Nando pro Rick): pra quem está na lista (configuracoes 'agenda.so_o_que_crio',
// lista de ids de usuarios_perfil), a agenda mostra SÓ:
//   - os compromissos que a própria pessoa criou (agenda_eventos.criado_por = ela), e
//   - as ligações que a Maia marcou pra ela (tipo 'ligacao', dono = ela, criado_por vazio: lib/maia/ligacao-rick.ts).
//   - as ligações que ela agendou no card do lead ("Agendar ligação": tarefas_lead tipo 'ligar_agendado', vendedor = ela).
// O resto sai do "Meus" e do balão do menu (lib/agenda-balao.ts segue a mesma regra). Tirar o id da lista desfaz tudo.
//
// ABAS DE OLHAR O TIME (30/11/2026, pedido do Nando: "o Rick precisa continuar vendo a agenda do Guto e do Deu Venda/Maia/implantação,
// pra marcar a agenda dos guri na ligação; antes ficava muito poluído"): quem está no modo ganha as abas de configuracoes 'agenda.olhar'
// ([{chave, nome, membros: [ids]}], o 1º membro é o dono dos horários livres; sem ela, OLHAR_PADRAO abaixo). Nelas aparecem só os compromissos com hora (reunião,
// ligação, encontro combinado); tarefa, follow-up e previsto só com "Ver tudo".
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

export type AbaOlhar = { chave: string; nome: string; membros: string[]; fontes: string[] }
// O padrão da escola (sem a configuração no banco): Guto · Deu Venda (Mateus, Guto) · Maia e implantação (Nando).
const OLHAR_PADRAO = [
  { chave: 'guto', nome: 'Guto', membros: ['f3861b55-9bee-4ffc-ad35-3eebdc1f7cd6'] },
  { chave: 'deu_venda', nome: 'Deu Venda', membros: ['b9c67274-4bb1-4ec6-a965-c7eedfaa9c9b', 'f3861b55-9bee-4ffc-ad35-3eebdc1f7cd6'] },
  { chave: 'maia', nome: 'Maia e implantação', membros: ['a37df4fd-f6f9-4603-a66a-e7258ad43004'] },
]
export async function abasDeOlhar(org: string): Promise<AbaOlhar[]> {
  try {
    const { data } = await sb.from('configuracoes').select('valor').eq('org_id', org).eq('chave', 'agenda.olhar').maybeSingle()
    const v = data?.valor ? JSON.parse(data.valor) : OLHAR_PADRAO
    if (!Array.isArray(v)) return []
    return v.filter((a: any) => a && typeof a.chave === 'string' && typeof a.nome === 'string' && !['meus', 'time'].includes(a.chave))
      .map((a: any) => ({ chave: a.chave, nome: a.nome, membros: Array.isArray(a.membros) ? a.membros.filter((x: any) => typeof x === 'string') : [], fontes: [] }))
  } catch { return [] }
}
