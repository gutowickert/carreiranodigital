// Quem chama a Maia por conta própria falando do VALEZÃO (29/12/2026, sim do Guto). O número é o mesmo da escola: em 29/12 uma loja
// que já ia entrar no jogo escreveu "Fabrício da Grilu aqui" e a vendedora ofereceu a agência. Aqui a conversa é reconhecida ANTES da
// vendedora, fica marcada em rascunho.valezao, vai pro atendimento de gente (modo humano) e recebe uma resposta só.
// Reconhece por: a palavra Valezão na mensagem ainda sem resposta; o telefone de uma empresa do jogo; ou o nome dela nas primeiras
// mensagens. A lista fica em oito_estado, chave valezao_empresas: { fones: string[], nomes: string[] }.
// Lead da escola com código #MAIA ou vindo de anúncio, conversa do time e conversa já com uma pessoa nunca passam por aqui.
// Qualquer erro: devolve false e a conversa segue o caminho de sempre.
import { oitoDb as db } from '@/lib/oito/db'
import { enviaTexto, registraSaida } from '@/lib/oito/wa'

export type EmpresasValezao = { fones?: string[]; nomes?: string[] }
export const RESPOSTA_ENTRADA = 'Oi! Aqui é a assistente do Valezão 😊 Recebi tua mensagem e já te respondo por aqui.'

const limpa = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const fim8 = (t: string) => String(t || '').replace(/\D/g, '').slice(-8)
const JOGO = /\bvalez(ao|inho)\b|\bjogo do vale\b/

// só a decisão, sem banco: devolve o motivo, ou null quando a conversa não é do jogo
export function falaDoValezao(cv: any, msgs: { autor: string; texto?: string }[], lista: EmpresasValezao = {}): { motivo: 'palavra' | 'telefone' | 'nome'; empresa: string } | null {
  if (!cv || cv.modo !== 'ia' || cv.optout || cv.fase === 'equipe' || cv.rascunho?.valezao || cv.rascunho?.maia?.anuncio || cv.rascunho?.referral) return null
  const doCliente = msgs.filter(m => m.autor === 'cliente').map(m => String(m.texto || ''))
  if (!doCliente.length || doCliente.some(t => /#\s*maia/i.test(t))) return null
  let i = msgs.length; while (i > 0 && msgs[i - 1].autor === 'cliente') i--
  const novas = msgs.slice(i).map(m => limpa(m.texto || '')).join(' | ')
  if (!novas) return null
  const nome = String(cv.nome || '').slice(0, 80)
  if (JOGO.test(novas)) return { motivo: 'palavra', empresa: nome }
  // telefone e nome só valem no começo da conversa: quem já fala com a escola de outro assunto não muda de atendimento
  if (doCliente.length > 4 || cv.rascunho?.maia?.lead_id) return null
  const f = fim8(cv.telefone)
  if (f.length === 8 && (lista.fones || []).some(x => fim8(x) === f)) return { motivo: 'telefone', empresa: nome }
  const achou = (lista.nomes || []).find(n => { const l = limpa(n); return l.length >= 5 && ` ${novas} `.includes(` ${l} `) })
  return achou ? { motivo: 'nome', empresa: achou } : null
}

export async function entradaValezao(id: string): Promise<boolean> {
  try {
    const cv: any = await db.um('wa_conversas', { id })
    if (!cv || cv.modo !== 'ia' || cv.rascunho?.valezao) return false
    const time = `${process.env.MAIA_AVISO_EQUIPE_WHATS || ''},${process.env.MAIA_FONES_EQUIPE || ''},${process.env.MAIA_MATEUS_WHATS || ''}`.split(',').map(fim8).filter(x => x.length === 8)
    if (time.includes(fim8(cv.telefone))) return false
    const msgs = await db.lista('wa_msgs', { conversa_id: id }, { ordem: 'criado_em' })
    const lista = await empresas()
    const r = falaDoValezao(cv, msgs as any, lista)
    if (!r) return false
    await db.atualiza('wa_conversas', { id }, { fase: 'maia', modo: 'humano', rascunho: { ...(cv.rascunho || {}), valezao: { empresa: r.empresa || cv.telefone, cidade: '', pedido: 'Chamou por conta própria (' + r.motivo + ')', em: new Date().toISOString() } } })
    // daqui pra frente a conversa já é do jogo: se o envio falhar, quem atende responde
    try { await registraSaida(cv, 'ia', RESPOSTA_ENTRADA, await enviaTexto(cv.telefone, RESPOSTA_ENTRADA)) } catch (e: any) { console.error('valezao entrada: envio', e?.message) }
    return true
  } catch (e: any) { console.error('valezao entrada', e?.message); return false }
}

async function empresas(): Promise<EmpresasValezao> {
  if (process.env.OITO_LOCAL === '1') return (globalThis as any).__valezaoEmpresas || {}
  const K = process.env.SUPABASE_SERVICE_ROLE_KEY as string
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/oito_estado?chave=eq.valezao_empresas&select=valor`, { headers: { apikey: K, Authorization: 'Bearer ' + K }, cache: 'no-store', signal: AbortSignal.timeout(8000) })
    return r.ok ? ((await r.json())[0]?.valor || {}) : {}
  } catch { return {} }
}
