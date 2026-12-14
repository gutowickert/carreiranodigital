// Mais estrelas no Google: leitura da nota e do total de avaliações no Google (Places API), só leitura.
// Reaproveita lib/diagnostico/google.ts (empresaGoogle e buscarRamoGoogle) com a chave GOOGLE_API_KEY do servidor.
// Usado na prévia grátis da página de vendas (o negócio e 3 concorrentes) e no painel Estrelas da área do aluno.
// Cache em memória de 6 h por busca (a mesma pessoa abrindo de novo não gasta outra chamada no Google).
import { empresaGoogle, buscarRamoGoogle } from '@/lib/diagnostico/google'

export type Ficha = { nome: string; endereco: string | null; nota: number | null; total: number; maps: string | null }
const cache = new Map<string, { em: number; v: any }>()
const SEIS_H = 6 * 3600e3
const chave = (...p: string[]) => p.map(s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')).join('|')
async function comCache<T>(k: string, fn: () => Promise<T>): Promise<T> {
  const c = cache.get(k)
  if (c && Date.now() - c.em < SEIS_H) return c.v
  const v = await fn()
  if (cache.size > 2000) cache.clear()
  cache.set(k, { em: Date.now(), v })
  return v
}
const norm = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

// teste local (EST_DB_LOCAL=1 e sem GOOGLE_API_KEY): números de mentira, só pra testar as telas. Nunca vale na Vercel (lá tem a chave e não tem EST_DB_LOCAL).
const simulado = () => process.env.EST_DB_LOCAL === '1' && !process.env.GOOGLE_API_KEY
const SIM: Ficha[] = [
  { nome: 'Concorrente A (simulado)', endereco: 'Centro, Cidade', nota: 4.7, total: 286, maps: null },
  { nome: 'Concorrente B (simulado)', endereco: 'Bairro, Cidade', nota: 4.5, total: 141, maps: null },
  { nome: 'Concorrente C (simulado)', endereco: 'Bairro, Cidade', nota: 4.8, total: 97, maps: null },
]

// a ficha do negócio: o primeiro candidato da busca "nome + cidade" (até 3 candidatos vêm, pra a pessoa conferir)
export async function fichaDoNegocio(negocio: string, cidade: string): Promise<{ ok: boolean; ficha?: Ficha; outras?: Ficha[]; erro?: string }> {
  if (simulado()) return { ok: true, ficha: { nome: negocio, endereco: `Rua Exemplo, 100, ${cidade}`, nota: 4.9, total: 23, maps: null }, outras: [] }
  return comCache(chave('f', negocio, cidade), async () => {
    const r: any = await empresaGoogle(negocio, cidade)
    if (!r?.ok) return { ok: false, erro: r?.erro || 'não deu pra ler o Google agora' }
    const lista: Ficha[] = (r.candidatos || []).map((c: any) => ({ nome: c.nome || '', endereco: c.endereco || null, nota: typeof c.nota === 'number' ? c.nota : null, total: +c.total_avaliacoes || 0, maps: c.link_maps || null }))
    if (!lista.length) return { ok: false, erro: 'não achei esse negócio no Google' }
    return { ok: true, ficha: lista[0], outras: lista.slice(1) }
  })
}

// os concorrentes do mesmo ramo na cidade, com mais avaliações primeiro (tira o próprio negócio da lista)
export async function concorrentes(ramo: string, cidade: string, tirar: string, quantos = 3): Promise<Ficha[]> {
  if (!String(ramo || '').trim() || !String(cidade || '').trim()) return []
  if (simulado()) return SIM.slice(0, quantos)
  const r: any = await comCache(chave('r', ramo, cidade), () => buscarRamoGoogle(ramo, cidade, 8))
  if (!r?.ok) return []
  const eu = norm(tirar)
  return (r.empresas || [])
    .filter((e: any) => e?.nome && (!eu || (norm(e.nome) !== eu && !norm(e.nome).includes(eu) && !eu.includes(norm(e.nome)))))
    .map((e: any) => ({ nome: e.nome, endereco: e.endereco || null, nota: typeof e.nota === 'number' ? e.nota : null, total: +e.avaliacoes || 0, maps: e.maps || null }))
    .sort((a: Ficha, b: Ficha) => b.total - a.total)
    .slice(0, quantos)
}
