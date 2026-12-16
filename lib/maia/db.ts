// Maia: banco e arquivos (03/11). O mesmo jeito do Oito (lib/oito/db.ts), com as tabelas maia_* e a pasta "maia" do storage.
//   Supabase (produção): chave de serviço, só no servidor. 08/11 (T16): banco próprio da Maia com MAIA_SUPABASE_URL/_SERVICE_KEY
//   local (MAIA_LOCAL=1): arquivos JSON em .maia-local/, pra testar tudo sem tocar no banco
// Só igualdade nos filtros: o resto é feito em JS (a escala por negócio é pequena).
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

type Linha = Record<string, any>
type Filtro = Record<string, string | number | boolean | null>
// 12/11 (limites.ts): desde = [coluna, valor] filtra "coluna >= valor" no banco (ex.: ['criado_em', iso]), pra contar o dia
// sem trazer a tabela inteira. É o único filtro que não é igualdade
type Opc = { ordem?: string; desc?: boolean; limite?: number; campos?: string; desde?: [string, string] }

// 07/11 (segurança): o modo local nunca vale na Vercel, mesmo com MAIA_LOCAL=1 lá: ele abre /api/maia/arquivo sem senha
// e deixa o webhook aceitar evento sem assinatura
export const maiaLocal = () => process.env.MAIA_LOCAL === '1' && !process.env.VERCEL
const PASTA = () => path.join(/*turbopackIgnore: true*/ process.cwd(), process.env.MAIA_LOCAL_PASTA || '.maia-local')

// 08/11 (T4): a "assinatura" do link de envio no modo local (imita o link assinado do Supabase: só vale pra aquele caminho)
export const assinaEnvioLocal = (caminho: string) => crypto.createHmac('sha256', 'maia-local-envio:' + (process.env.MAIA_OFICINA_CHAVE || '')).update(caminho).digest('hex').slice(0, 32)

const arq = (tab: string) =>path.join(PASTA(), tab + '.json')
const le = (tab: string): Linha[] => { try { return JSON.parse(fs.readFileSync(arq(tab), 'utf8')) } catch { return [] } }
const grava = (tab: string, l: Linha[]) => { fs.mkdirSync(PASTA(), { recursive: true }); fs.writeFileSync(arq(tab), JSON.stringify(l, null, 1)) }
const casa = (l: Linha, f: Filtro) => Object.entries(f).every(([k, v]) => (v === null ? l[k] == null : String(l[k]) === String(v)))
// os valores padrão das colunas (no Supabase quem põe é o banco)
const PADRAO: Record<string, Linha> = {
  negocios: { plano: 'essencial', status: 'implantacao', contexto: {}, marca: {}, meta: {}, equipe_whatsapp: [], aprovacao_equipe: true, ativa_sozinha: false },
  midias: { usos: 0 },
  pecas: { status: 'gerando', midia_ids: [], versao: 1 },
  campanhas: { status: 'rascunho', publico: {}, peca_ids: [], meta_ad_ids: [], simulada: true },
  leads: { origem: 'anuncio', etapa: 'novo', followups: 0 },
  lead_eventos: { detalhe: {} },
  conversas: { modo: 'ia', nao_lidas: 0, ia_respostas: 0, simulada: false },
  msgs: { tipo: 'texto' },
  tarefas: { status: 'fila', dados: {}, resultado: {}, tentativas: 0 },
  eventos: { detalhe: {} },
  // 14/11 (recado.ts, db/maia-recado-base.sql): a base de contatos, os recados e cada envio
  base: { etiquetas: [], optout: false, origem: 'importado' },
  recados: { status: 'rascunho', etiquetas_alvo: [], enviados: 0, entregues: 0, falhas: 0, respostas: 0, quero: 0, saidas: 0, pulados: 0, vendas: 0, valor_vendas: 0 },
  recado_envios: { status: 'enviado' },
  // 22/11 (estrategia.ts, db/maia-estrategia.sql): o ciclo de estratégia de 15 dias (o histórico)
  estrategias: { status: 'aprovar_equipe', proposta: {}, sazonal: {} },
}
const SERIAL = new Set(['lead_eventos', 'eventos'])
const COM_ATUALIZADO = new Set(['negocios', 'pecas', 'leads', 'recados', 'estrategias'])
// as chaves únicas que o banco garante (modo local)
const UNICA: Record<string, string[]> = { base: ['negocio_id', 'telefone'], recado_envios: ['recado_id', 'telefone'] }
const repete = (tab: string, l: Linha[], nova: Linha) => !!UNICA[tab] && l.some(x => UNICA[tab].every(k => String(x[k]) === String(nova[k])))

// 08/11 (T16): o banco PRÓPRIO da Maia quando existir (MAIA_SUPABASE_URL + MAIA_SUPABASE_SERVICE_KEY, as duas juntas);
// senão, o da escola, como até hoje. A cópia dos dados do banco antigo pro novo: scripts/maia-copiar-banco.mjs
const proprio = () => !!(process.env.MAIA_SUPABASE_URL && process.env.MAIA_SUPABASE_SERVICE_KEY)
const U = () => (proprio() ? process.env.MAIA_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL) as string
const K = () => (proprio() ? process.env.MAIA_SUPABASE_SERVICE_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY) as string
export const bancoDaMaia = () => (maiaLocal() ? 'local' : proprio() ? 'proprio' : 'escola')
const H = (extra: Record<string, string> = {}) => ({ apikey: K(), Authorization: 'Bearer ' + K(), 'Content-Type': 'application/json', ...extra })
async function req(caminho: string, opts: any = {}): Promise<any> {
  const r = await fetch(U() + caminho, { ...opts, headers: H(opts.headers), cache: 'no-store' })
  const t = await r.text()
  if (!r.ok) throw new Error(`banco ${r.status}: ${t.slice(0, 300)}`)
  return t ? JSON.parse(t) : null
}
const qs = (f: Filtro) => Object.entries(f).map(([k, v]) => v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`).join('&')

export const maiaDb = {
  modo: () => (maiaLocal() ? 'local' : 'supabase'),

  async lista(tab: string, f: Filtro = {}, o: Opc = {}): Promise<Linha[]> {
    if (maiaLocal()) {
      let l = le(tab).filter(x => casa(x, f) && (!o.desde || String(x[o.desde[0]] ?? '') >= o.desde[1]))
      if (o.ordem) l.sort((a, b) => (a[o.ordem!] > b[o.ordem!] ? 1 : a[o.ordem!] < b[o.ordem!] ? -1 : 0) * (o.desc ? -1 : 1))
      return o.limite ? l.slice(0, o.limite) : l
    }
    // o banco devolve no máximo 1000 por vez: pagina até acabar (ou até o limite pedido)
    const todas: Linha[] = []
    for (let de = 0; ; de += 1000) {
      const ate = o.limite ? Math.min(de + 999, o.limite - 1) : de + 999
      const p = [qs(f), o.desde ? `${o.desde[0]}=gte.${encodeURIComponent(o.desde[1])}` : '', `select=${o.campos || '*'}`, o.ordem ? `order=${o.ordem}.${o.desc ? 'desc' : 'asc'}` : ''].filter(Boolean).join('&')
      const parte: Linha[] = await req(`/rest/v1/maia_${tab}?${p}`, { headers: { Range: `${de}-${ate}` } })
      todas.push(...parte)
      if (parte.length < ate - de + 1 || (o.limite && todas.length >= o.limite)) break
    }
    return todas
  },
  async um(tab: string, f: Filtro): Promise<Linha | null> { return (await maiaDb.lista(tab, f, { limite: 1 }))[0] || null },

  async insere(tab: string, linha: Linha): Promise<Linha> {
    if (maiaLocal()) {
      const l = le(tab), agora = new Date().toISOString()
      const nova: Linha = { ...(PADRAO[tab] || {}), id: SERIAL.has(tab) ? l.length + 1 : crypto.randomUUID(), criado_em: agora, ...linha }
      if (COM_ATUALIZADO.has(tab)) nova.atualizado_em = agora
      // as chaves únicas que o banco garante
      if (tab === 'msgs' && nova.wamid && l.some(x => x.wamid === nova.wamid)) throw new Error('duplicate wamid 23505')
      if (tab === 'leads' && nova.telefone && l.some(x => x.negocio_id === nova.negocio_id && x.telefone === nova.telefone)) throw new Error('duplicate lead 23505')
      if (tab === 'conversas' && l.some(x => x.negocio_id === nova.negocio_id && x.canal === nova.canal && x.telefone === nova.telefone)) throw new Error('duplicate conversa 23505')
      if (tab === 'negocios' && nova.dono_whatsapp && l.some(x => x.dono_whatsapp === nova.dono_whatsapp)) throw new Error('duplicate dono 23505')
      if (repete(tab, l, nova)) throw new Error(`duplicate ${tab} 23505`)
      l.push(nova); grava(tab, l); return nova
    }
    const r = await req(`/rest/v1/maia_${tab}`, { method: 'POST', body: JSON.stringify(linha), headers: { Prefer: 'return=representation' } })
    return r[0]
  },

  // 14/11 (recado.ts): várias linhas numa chamada só (a importação da base: centenas de contatos). Quem repete a chave única
  // (onConflict, ex. 'negocio_id,telefone') é ignorado, sem derrubar o resto. Devolve as que entraram
  async insereMuitos(tab: string, linhas: Linha[], onConflict?: string): Promise<Linha[]> {
    if (!linhas.length) return []
    if (maiaLocal()) {
      const l = le(tab), agora = new Date().toISOString(), out: Linha[] = []
      for (const linha of linhas) {
        const nova: Linha = { ...(PADRAO[tab] || {}), id: SERIAL.has(tab) ? l.length + 1 : crypto.randomUUID(), criado_em: agora, ...linha }
        if (COM_ATUALIZADO.has(tab)) nova.atualizado_em = agora
        if (repete(tab, l, nova)) continue
        l.push(nova); out.push(nova)
      }
      grava(tab, l); return out
    }
    const out: Linha[] = []
    for (let i = 0; i < linhas.length; i += 500) {
      const r = await req(`/rest/v1/maia_${tab}${onConflict ? '?on_conflict=' + onConflict : ''}`, { method: 'POST', body: JSON.stringify(linhas.slice(i, i + 500)), headers: { Prefer: 'return=representation' + (onConflict ? ',resolution=ignore-duplicates' : '') } })
      out.push(...(r || []))
    }
    return out
  },

  async atualiza(tab: string, f: Filtro, campos: Linha): Promise<Linha[]> {
    if (COM_ATUALIZADO.has(tab)) campos = { ...campos, atualizado_em: new Date().toISOString() }
    if (maiaLocal()) {
      const l = le(tab), mudou: Linha[] = []
      for (const x of l) if (casa(x, f)) { Object.assign(x, campos); mudou.push(x) }
      grava(tab, l); return mudou
    }
    return req(`/rest/v1/maia_${tab}?${qs(f)}`, { method: 'PATCH', body: JSON.stringify(campos), headers: { Prefer: 'return=representation' } })
  },

  // 15/12 (Resolve, Solange): duas chamadas do webhook terminaram a espera juntas e a cliente recebeu tudo em dobro. "Pega a vez":
  // muda a linha só se a coluna está vazia ou é mais velha que 'antesDe' (uma condição só no banco, então só uma chamada ganha)
  async pegaVez(tab: string, f: Filtro, coluna: string, antesDe: string, campos: Linha): Promise<boolean> {
    if (maiaLocal()) {
      const l = le(tab); let ok = false
      for (const x of l) if (casa(x, f) && (x[coluna] == null || String(x[coluna]) < antesDe)) { Object.assign(x, campos); ok = true }
      if (ok) grava(tab, l); return ok
    }
    const or = `or=(${coluna}.is.null,${coluna}.lt.${encodeURIComponent(antesDe)})`
    const r = await req(`/rest/v1/maia_${tab}?${qs(f)}&${or}`, { method: 'PATCH', body: JSON.stringify(campos), headers: { Prefer: 'return=representation' } })
    return Array.isArray(r) && r.length > 0
  },

  async apaga(tab: string, f: Filtro) {
    if (maiaLocal()) { grava(tab, le(tab).filter(x => !casa(x, f))); return }
    await req(`/rest/v1/maia_${tab}?${qs(f)}`, { method: 'DELETE' })
  },

  // 07/11 (piloto, LGPD): apaga uma pasta inteira do armazenamento (ex.: as mídias de um contato). Devolve quantos arquivos.
  async apagaPasta(prefixo: string): Promise<number> {
    const p = prefixo.replace(/^\/+|\/+$/g, '')
    if (!p || p.split('/').length < 3) throw new Error('pasta curta demais pra apagar')   // nunca apaga a pasta do negócio inteiro
    if (maiaLocal()) {
      const dir = path.join(PASTA(), 'arquivos', p)
      if (!fs.existsSync(dir)) return 0
      const n = fs.readdirSync(dir).length
      fs.rmSync(dir, { recursive: true, force: true }); return n
    }
    const l = await fetch(`${U()}/storage/v1/object/list/maia`, { method: 'POST', headers: H(), body: JSON.stringify({ prefix: p, limit: 1000, offset: 0 }) })
    if (!l.ok) throw new Error('storage ' + l.status)
    const itens: any[] = await l.json()
    const caminhos = itens.filter(i => i?.name && i.id).map(i => `${p}/${i.name}`)
    if (!caminhos.length) return 0
    const r = await fetch(`${U()}/storage/v1/object/maia`, { method: 'DELETE', headers: H(), body: JSON.stringify({ prefixes: caminhos }) })
    if (!r.ok) throw new Error('storage ' + r.status + ': ' + (await r.text()).slice(0, 200))
    return caminhos.length
  },

  // 07/12 (Guto: "excluir os stories passados pra não deixar muito lixo"): os arquivos de uma pasta cujo NOME passa no filtro.
  // Nunca apaga a pasta do negócio inteiro (mínimo 2 níveis: <negocio>/<pasta>). Devolve quantos apagou.
  async apagaArquivosDaPasta(prefixo: string, filtro: (nome: string) => boolean): Promise<number> {
    const p = prefixo.replace(/^\/+|\/+$/g, '')
    if (!p || p.split('/').length < 2) throw new Error('pasta curta demais pra apagar')
    if (maiaLocal()) {
      const dir = path.join(PASTA(), 'arquivos', p)
      if (!fs.existsSync(dir)) return 0
      const nomes = fs.readdirSync(dir).filter(filtro)
      for (const n of nomes) fs.rmSync(path.join(dir, n), { force: true })
      return nomes.length
    }
    const l = await fetch(`${U()}/storage/v1/object/list/maia`, { method: 'POST', headers: H(), body: JSON.stringify({ prefix: p, limit: 1000, offset: 0 }) })
    if (!l.ok) throw new Error('storage ' + l.status)
    const itens: any[] = await l.json()
    const caminhos = itens.filter(i => i?.name && i.id && filtro(i.name)).map(i => `${p}/${i.name}`)
    if (!caminhos.length) return 0
    const r = await fetch(`${U()}/storage/v1/object/maia`, { method: 'DELETE', headers: H(), body: JSON.stringify({ prefixes: caminhos }) })
    if (!r.ok) throw new Error('storage ' + r.status + ': ' + (await r.text()).slice(0, 200))
    return caminhos.length
  },

  evento(tipo: string, negocio_id: string | null, detalhe: any = {}) {
    return maiaDb.insere('eventos', { tipo, negocio_id, detalhe }).catch(() => null)
  },

  // ---------- arquivos (bucket privado "maia") ----------
  async sobe(caminho: string, buf: Buffer, tipo: string) {
    if (maiaLocal()) { const p = path.join(PASTA(), 'arquivos', caminho); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, buf); return caminho }
    const r = await fetch(`${U()}/storage/v1/object/maia/${caminho}`, { method: 'POST', headers: { apikey: K(), Authorization: 'Bearer ' + K(), 'Content-Type': tipo, 'x-upsert': 'true' }, body: buf as any })
    if (!r.ok) throw new Error('storage ' + r.status + ': ' + (await r.text()).slice(0, 200))
    return caminho
  },
  async baixa(caminho: string): Promise<Buffer> {
    if (maiaLocal()) return fs.readFileSync(path.join(PASTA(), 'arquivos', caminho))
    const r = await fetch(`${U()}/storage/v1/object/maia/${caminho}`, { headers: { apikey: K(), Authorization: 'Bearer ' + K() } })
    if (!r.ok) throw new Error('storage ' + r.status)
    return Buffer.from(await r.arrayBuffer())
  },
  // link pra mostrar ou mandar no WhatsApp: assinado no Supabase; no modo local, servido pela própria API
  async link(caminho: string | null | undefined, segundos = 60 * 60 * 24 * 7): Promise<string | null> {
    if (!caminho) return null
    if (maiaLocal()) return `/api/maia/arquivo?p=${encodeURIComponent(caminho)}`
    const j = await req(`/storage/v1/object/sign/maia/${caminho}`, { method: 'POST', body: JSON.stringify({ expiresIn: segundos }) })
    return U() + '/storage/v1' + j.signedURL
  },
  // link de envio direto pro armazenamento (a oficina manda o vídeo sem passar pela Vercel): o createSignedUploadUrl do Supabase
  // (bucket maia, na pasta do negócio; vale 2 h). 08/11 (T4, passo 5): no modo local também tem link (a rota /api/maia/arquivo
  // aceita PUT com a assinatura local), pra testar o mesmo caminho da produção. Relativo no modo local: a rota da oficina completa.
  async linkEnvio(caminho: string): Promise<string | null> {
    if (maiaLocal()) return `/api/maia/arquivo?p=${encodeURIComponent(caminho)}&envio=${assinaEnvioLocal(caminho)}`
    const j = await req(`/storage/v1/object/upload/sign/maia/${caminho}`, { method: 'POST', body: '{}', headers: { 'x-upsert': 'true' } })
    return U() + '/storage/v1' + j.url
  },
  // 08/11 (T4): o arquivo chegou mesmo no armazenamento? (a oficina diz que mandou: confere antes de aceitar a entrega)
  async existe(caminho: string): Promise<boolean> {
    if (maiaLocal()) return fs.existsSync(path.join(PASTA(), 'arquivos', caminho))
    const i = caminho.lastIndexOf('/'), dir = caminho.slice(0, i), nome = caminho.slice(i + 1)
    const r = await fetch(`${U()}/storage/v1/object/list/maia`, { method: 'POST', headers: H(), body: JSON.stringify({ prefix: dir, limit: 100, offset: 0, search: nome }) })
    if (!r.ok) return false
    const itens: any[] = await r.json().catch(() => [])
    return itens.some(x => x?.name === nome)
  },
  arquivoLocal: (caminho: string) => path.join(PASTA(), 'arquivos', caminho),
}
