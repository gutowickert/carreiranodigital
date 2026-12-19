// Maia: as FOTOS DO PORTFÓLIO na conversa com o cliente (19/12, Guto, Peixe Tattoo: "resolve o problema da Maia não enviar as fotos").
// As fotos são as do banco de mídias do negócio (maia_midias: o dono manda pelo WhatsApp ou pelo painel, a equipe sobe na implantação).
// Cada foto já tem a descrição da IA (dono.ts descreveFoto; no ramo tatuagem ela diz o estilo e o lugar do corpo).
// A Maia chama a ferramenta mandar_fotos com o estilo que o cliente quer; as fotos vão logo DEPOIS da mensagem dela, no máximo 3,
// sem repetir as que já foram nessa conversa. Sem foto daquele estilo: a ferramenta diz e a Maia manda o link do Instagram.
// Liga sozinho no ramo com portfolio (tatuagem); em outro ramo, com meta.portfolio = true. meta.portfolio = false desliga.
import { maiaDb as db } from './db'
import { perfilDo } from './ramo'
import { serve } from './material'

const semAc = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export function usaPortfolio(neg: any) {
  if (neg?.meta?.portfolio === false) return false
  return neg?.meta?.portfolio === true || !!perfilDo(neg).portfolio
}

// foto que nunca vai pro cliente: a que a equipe marcou "não usar", a ruim (escura, tremida, print) e a com nudez
const PROIBIDA = /nudez|\bnu\b|\bnua\b|seios?\b|mamilo|genita|intim/
export async function fotosDoPortfolio(neg: any): Promise<any[]> {
  const ms = await db.lista('midias', { negocio_id: neg.id, tipo: 'foto' }, { ordem: 'criado_em', desc: true, limite: 300 }).catch(() => [] as any[])
  return ms.filter((m: any) => m.path && serve(m) && !PROIBIDA.test(semAc(`${m.descricao || ''} ${m.legenda || ''}`)))
}

// os jeitos de chamar o mesmo estilo (o cliente fala "letra", a descrição diz "lettering")
const SINONIMOS: string[][] = [
  ['lettering', 'letra', 'letras', 'escrita', 'frase', 'nome', 'palavra', 'caligrafia', 'texto'],
  ['fineline', 'fine line', 'traco fino', 'tracos finos', 'delicad', 'minimalista', 'pequena'],
  ['realismo', 'realista', 'retrato', 'rosto'],
  ['sombreado', 'sombra', 'preto e cinza', 'black and grey', 'blackandgrey'],
  ['blackwork', 'preenchimento preto', 'preto solido', 'pontilhismo'],
  ['colorida', 'colorido', 'cores', 'color', 'aquarela'],
  ['old school', 'tradicional', 'oldschool'],
  ['fechamento', 'fechada', 'fechado', 'braco inteiro', 'manga'],
  ['cobertura', 'cover', 'cobrir', 'reforma'],
  ['flor', 'flores', 'floral', 'rosa', 'rosas'],
  ['antebraco'], ['braco'], ['perna', 'panturrilha', 'coxa'], ['costas'], ['mao', 'dedo', 'dedos'], ['pescoco', 'nuca'], ['costela'],
]
const GERAL = /^(geral|trabalhos?|portfolio|fotos?|qualquer|varios|todos|tudo|tatuage\w*|tattoo)?$/
// os grupos de palavras que o pedido toca (cada grupo conta uma vez)
function grupos(texto: string) {
  const t = ' ' + semAc(texto).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' '
  const achou: string[][] = []
  for (const g of SINONIMOS) if (g.some(p => t.includes(' ' + p))) achou.push(g)
  // palavra solta do pedido que não está nos grupos (ex.: "leão", "lobo", "ancora"): também vale
  for (const p of t.trim().split(' ')) if (p.length >= 4 && !SINONIMOS.some(g => g.some(x => x.split(' ').includes(p))) && !/^(estilo|tattoo|tatuage\w*|quero|queria|fazer|uma|umas|alguma|algum|trabalhos?|fotos?|ver|mostra|tens|tem)$/.test(p)) achou.push([p])
  return achou
}

const ID = (m: any) => String(m.id).slice(0, 8)
export const registroDe = (m: any) => `trabalho do estúdio [${ID(m)}]: ${String(m.legenda || m.descricao || 'foto').replace(/\s+/g, ' ').slice(0, 90)}`

// escolhe até `max` fotos do estilo pedido, sem as que já foram. Estilo geral: as mais novas.
export function escolhe(fotos: any[], estilo: string, jaFoi: Set<string>, max = 3): { fotos: any[]; doEstilo: boolean } {
  const livres = fotos.filter(m => !jaFoi.has(ID(m)))
  const e = semAc(estilo).trim()
  if (GERAL.test(e)) return { fotos: livres.slice(0, max), doEstilo: true }
  const gs = grupos(e)
  if (!gs.length) return { fotos: livres.slice(0, max), doEstilo: true }
  const nota = (m: any) => { const t = ' ' + semAc(`${m.descricao || ''} ${m.legenda || ''}`).replace(/[^a-z0-9 ]/g, ' ') + ' '; return gs.filter(g => g.some(p => t.includes(' ' + p))).length }
  const com = livres.map(m => ({ m, n: nota(m) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n)
  return { fotos: com.slice(0, max).map(x => x.m), doEstilo: com.length > 0 }
}

async function jaMandadas(cv: any) {
  const ms = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }).catch(() => [] as any[])
  const s = new Set<string>()
  for (const m of ms) { const x = /^\(imagem\) trabalho do estúdio \[([0-9a-f]{8})\]/.exec(String(m.texto || '')); if (x) s.add(x[1]) }
  return s
}

// a ferramenta só ESCOLHE (o envio é depois da mensagem da Maia, pra foto não chegar antes do texto)
export async function separaFotos(neg: any, cv: any, estilo: string, max = 3) {
  const todas = await fotosDoPortfolio(neg)
  if (!todas.length) return { ids: [] as string[], doEstilo: false, total: 0 }
  const r = escolhe(todas, estilo, await jaMandadas(cv), Math.max(1, Math.min(3, max || 3)))
  return { ids: r.fotos.map(m => m.id as string), doEstilo: r.doEstilo, total: todas.length }
}

export async function mandaFotos(neg: any, cv: any, ids: string[]) {
  if (!ids?.length) return 0
  const { mandaImagem } = await import('./canal')
  let n = 0
  for (const id of ids.slice(0, 3)) {
    const m: any = await db.um('midias', { id }).catch(() => null)
    if (!m?.path || m.negocio_id !== neg.id) continue
    const link = await db.link(m.path, 3 * 86400).catch(() => null)
    if (!link) continue
    const r: any = await mandaImagem(cv, link, '', 'maia', null, registroDe(m)).catch(() => null)
    if (r !== null) n++
  }
  if (n) await db.evento('portfolio_fotos_cliente', neg.id, { conversa_id: cv.id, fotos: n }).catch(() => null)
  return n
}

// a Maia disse que mandou/vai mandar fotos e não chamou a ferramenta (o erro do "seguem as opções" sem foto, Resolve 17/12)
export const prometeuFotos = (resposta: string) => /\b(segue[m]?|olha|olhe|da uma olhada|vou te mandar|te mando|ja te mando|mandei|separei|aqui (estao|vao)|vou mandar)\b[^.?!]{0,40}\b(fotos?|trabalhos?|tattoos?|tatuagens|exemplos?|portfolio)\b/.test(semAc(resposta))
