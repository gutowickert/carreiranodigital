// Livre/ocupado de uma pessoa pra marcar reunião pelo card do lead (app/api/agenda/livres, components/MarcarComTime).
// Mesma regra da faixa "livre" da agenda (app/dashboard/agenda/page.tsx, horariosLivres).
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { abasDeOlhar } from '@/lib/agenda-so-meus'
import { apelido } from '@/lib/apelidos'

const HORAS = [9, 10, 11, 14, 15, 16, 17]
const BR = -3 * 3600e3
const diaBR = (t: number) => new Date(t + BR).toISOString().slice(0, 10)
export const instante = (dia: string, h: number) => new Date(`${dia}T${String(h).padStart(2, '0')}:00:00-03:00`).getTime()

export async function quemPodeSerMarcado(org: string) {
  const ids = [...new Set((await abasDeOlhar(org)).flatMap(a => a.membros))]
  if (!ids.length) return []
  const { data } = await sb.from('usuarios_perfil').select('id, nome, ativo').in('id', ids)
  // na ordem das abas (Guto primeiro)
  return ids.map(id => (data || []).find(p => p.id === id)).filter((p: any) => p && p.ativo !== false).map((p: any) => ({ id: p.id, nome: apelido(p.id, p.nome) }))
}

export async function ocupados(org: string, pessoa: string, de: number, ate: number): Promise<[number, number][]> {
  const [evs, marcos] = await Promise.all([
    sb.from('agenda_eventos').select('inicio, fim, dia_todo, tipo').eq('org_id', org).eq('concluido', false)
      .or(`usuario_id.eq.${pessoa},participantes.cs.{${pessoa}}`)
      .gte('inicio', new Date(de - 864e5).toISOString()).lte('inicio', new Date(ate).toISOString()).limit(1000),
    sb.from('projeto_marcos').select('data_combinada, duracao_min, estado').eq('org_id', org).eq('responsavel_id', pessoa)
      .not('data_combinada', 'is', null).not('estado', 'in', '(concluido,cancelado)')
      .gte('data_combinada', new Date(de - 864e5).toISOString()).lte('data_combinada', new Date(ate).toISOString()).limit(1000),
  ])
  const l: [number, number][] = []
  for (const e of evs.data || []) {
    if (e.tipo === 'tarefa') continue
    const ini = new Date(e.inicio).getTime()
    if (e.dia_todo) { const d = diaBR(ini); l.push([instante(d, 0), instante(d, 0) + 864e5]); continue }
    // fim errado não ocupa mais que o próprio dia
    const fimDoDia = instante(diaBR(ini), 0) + 864e5
    const fim = e.fim ? Math.min(new Date(e.fim).getTime(), fimDoDia) : ini + 36e5
    l.push([ini, Math.max(fim, ini + 15 * 6e4)])
  }
  for (const m of marcos.data || []) { const ini = new Date(m.data_combinada).getTime(); l.push([ini, ini + (m.duracao_min || 60) * 6e4]) }
  return l
}

export async function livres(org: string, pessoa: string, agora = Date.now()) {
  const dias: string[] = []
  for (let n = 0; dias.length < 4 && n < 12; n++) {
    const d = diaBR(agora + n * 864e5), sem = new Date(d + 'T12:00:00Z').getUTCDay()
    if (sem !== 0 && sem !== 6) dias.push(d)
  }
  const oc = await ocupados(org, pessoa, instante(dias[0], 0), instante(dias[dias.length - 1], 0) + 864e5)
  return dias.map(dia => ({
    dia,
    horas: HORAS.map(h => instante(dia, h)).filter(t => t > agora + 30 * 6e4 && !oc.some(([a, b]) => t < b && t + 36e5 > a)).map(t => new Date(t).toISOString()),
  })).filter((d, i) => i > 0 || d.horas.length).slice(0, 3)   // hoje já passou: não ocupa um dos 3
}

