// Raio-X do Negócio: acesso às tabelas rx_* do Supabase da escola (chave de serviço, só no servidor), no mesmo jeito de lib/clientesdevolta/db.ts.
// Modo de teste: com RX_DB_LOCAL=1 nada vai pro banco; tudo fica num arquivo JSON local (RX_DB_ARQUIVO, padrão: pasta temporária/rx-db.json).
// Os filtros são simples (campo = valor) pra funcionar igual nos dois modos. A trava da geração usa a função rx_pega_proximo (supabase/raiox.sql).
import { randomUUID } from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'

export type Filtro = Record<string, string | number | boolean | null>
type Opcoes = { ordem?: string; limite?: number; desde?: string; campos?: string }   // ordem: 'criado_em.desc'; desde: criado_em >= ISO

export const modoLocal = () => process.env.RX_DB_LOCAL === '1'

// ---------- Supabase (produção) ----------
const U = () => process.env.NEXT_PUBLIC_SUPABASE_URL as string
const K = () => process.env.SUPABASE_SERVICE_ROLE_KEY as string
const H = (extra: Record<string, string> = {}) => ({ apikey: K(), Authorization: 'Bearer ' + K(), 'Content-Type': 'application/json', ...extra })
async function req(caminho: string, opts: any = {}): Promise<any> {
  const r = await fetch(U() + caminho, { ...opts, cache: 'no-store', headers: H(opts.headers) })
  const t = await r.text()
  if (!r.ok) throw new Error(`banco ${r.status}: ${t.slice(0, 300)}`)
  return t ? JSON.parse(t) : null
}
const qs = (f: Filtro, o: Opcoes = {}) => {
  const p = Object.entries(f).map(([k, v]) => `${k}=${v === null ? 'is.null' : 'eq.' + encodeURIComponent(String(v))}`)
  if (o.desde) p.push(`criado_em=gte.${encodeURIComponent(o.desde)}`)
  if (o.campos) p.push('select=' + o.campos)
  if (o.ordem) p.push('order=' + o.ordem)
  if (o.limite) p.push('limit=' + o.limite)
  return p.join('&')
}
const supa = {
  insere: (tab: string, linha: any) => req(`/rest/v1/rx_${tab}`, { method: 'POST', body: JSON.stringify(linha), headers: { Prefer: 'return=representation' } }).then((r: any[]) => r[0]),
  atualiza: (tab: string, f: Filtro, campos: any) => req(`/rest/v1/rx_${tab}?${qs(f)}`, { method: 'PATCH', body: JSON.stringify(campos), headers: { Prefer: 'return=representation' } }) as Promise<any[]>,
  busca: (tab: string, f: Filtro, o?: Opcoes) => req(`/rest/v1/rx_${tab}?${qs(f, o)}`) as Promise<any[]>,
  pegaProximo: async (codigo: string | null) => ((await req('/rest/v1/rpc/rx_pega_proximo', { method: 'POST', body: JSON.stringify({ p_codigo: codigo }) })) as any[])?.[0] || null,
}

// ---------- arquivo local (teste) ----------
const arquivo = () => process.env.RX_DB_ARQUIVO || path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'rx-db.json')
const le = (): Record<string, any[]> => { try { return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ arquivo(), 'utf8')) } catch { return {} } }
const grava = (d: Record<string, any[]>) => { fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(arquivo()), { recursive: true }); fs.writeFileSync(/*turbopackIgnore: true*/ arquivo(), JSON.stringify(d, null, 1)) }
const casa = (l: any, f: Filtro) => Object.entries(f).every(([k, v]) => (v === null ? l[k] == null : String(l[k]) === String(v)))
// tudo síncrono por dentro: duas chamadas ao mesmo tempo não se atropelam no mesmo processo
const local = {
  async insere(tab: string, linha: any) {
    const d = le(); const n = { id: randomUUID(), criado_em: new Date().toISOString(), ...linha }
    if (tab === 'pedidos' && (d.pedidos || []).some(p => p.codigo === n.codigo)) throw new Error('banco 409: código repetido')
    ;(d[tab] ||= []).push(n); grava(d); return n
  },
  async atualiza(tab: string, f: Filtro, campos: any) {
    const d = le(); const out: any[] = []
    for (const l of d[tab] || []) if (casa(l, f)) { Object.assign(l, campos); out.push(l) }
    if (out.length) grava(d)
    return out
  },
  async busca(tab: string, f: Filtro, o: Opcoes = {}) {
    let r = (le()[tab] || []).filter(l => casa(l, f) && (!o.desde || l.criado_em >= o.desde))
    if (o.ordem) { const [c, dir] = o.ordem.split('.'); r = r.sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (dir === 'desc' ? -1 : 1)) }
    return o.limite ? r.slice(0, o.limite) : r
  },
  // o mesmo que a função rx_pega_proximo do banco
  async pegaProximo(codigo: string | null) {
    const d = le(), agora = Date.now()
    const fila = (d.pedidos || []).filter(p => (!codigo || p.codigo === codigo) && (+p.tentativas || 0) < 3
      && (p.status === 'pago' || (p.status === 'gerando' && agora - Date.parse(p.gerando_desde || 0) > 7 * 60e3)))
      .sort((a, b) => String(a.pago_em || a.criado_em).localeCompare(String(b.pago_em || b.criado_em)))
    const p = fila[0]; if (!p) return null
    Object.assign(p, { status: 'gerando', gerando_desde: new Date().toISOString(), tentativas: (+p.tentativas || 0) + 1, progresso: 'Começando o teu raio-x...', progresso_em: new Date().toISOString(), erro: null })
    grava(d); return p
  },
}

const base = () => (modoLocal() ? local : supa)
export const rxDb = {
  insere: (tab: string, linha: any): Promise<any> => base().insere(tab, linha),
  atualiza: (tab: string, f: Filtro, campos: any): Promise<any[]> => base().atualiza(tab, f, campos),
  busca: (tab: string, f: Filtro, o?: Opcoes): Promise<any[]> => base().busca(tab, f, o),
  um: async (tab: string, f: Filtro, o?: Opcoes): Promise<any | null> => (await base().busca(tab, f, { ...o, limite: 1 }))[0] || null,
  // trava da geração: pega 1 pedido pago sem relatório (ou o desse código) e já marca "gerando"; null = nada pra gerar
  pegaProximo: (codigo: string | null = null): Promise<any | null> => base().pegaProximo(codigo),
  // histórico (nunca derruba quem chamou)
  evento: (tipo: string, pedido_id: string | null, detalhe: any = {}) =>
    base().insere('eventos', { pedido_id: pedido_id || null, tipo, detalhe }).catch(e => { console.error('rx/evento', tipo, String(e).slice(0, 200)); return null }),
}
