// Maia: o RECADO FIXO (31/12, Lotérica do Zart: "deixa um recado na Maia, acabou o bolão, desejando feliz ano novo").
// Com o atendimento DESLIGADO (emConfiguracao), quem escreve recebe um texto fixo, sem IA, uma vez a cada 3 dias por pessoa. Nada
// mais liga: não cria contato, conversa, retomada nem aviso. Quem a equipe atendeu nas últimas horas não recebe.
// Configuração por negócio (desligado por padrão): meta.recado_fixo = { ligado: true, texto: '...', ate?: ISO }
import { maiaDb as db } from './db'
import { waDoNegocio, enviaTextoNeg } from './wa-negocio'

const H = 3600e3
const REPETE_H = 72, EQUIPE_H = 6, VELHA_MS = 15 * 60e3, ESPERA_MS = 1500
const fim = (t: any) => String(t || '').replace(/\D/g, '').slice(-8)   // com ou sem o 9 do celular

export function recadoFixo(neg: any, agora = new Date()): string | null {
  const c = neg?.meta?.recado_fixo
  if (c?.ligado !== true || !String(c.texto || '').trim()) return null
  if (c.ate && !(agora.getTime() < Date.parse(c.ate))) return null
  return String(c.texto).trim()
}

// só mensagem de verdade e de agora (a Meta reenvia as velhas quando algo falha)
export const merece = (m: any, agora = new Date()) =>
  !!m?.from && !!m?.id && !['reaction', 'revoke', 'system', 'edit'].includes(m.type) && !(Number(m.timestamp) > 0 && agora.getTime() - Number(m.timestamp) * 1000 > VELHA_MS)

const marcas = async (neg: any, tel: string, horas: number) =>
  (await db.lista('eventos', { negocio_id: neg.id, tipo: 'recado_fixo' }, { desde: ['criado_em', new Date(Date.now() - horas * H).toISOString()], ordem: 'criado_em' })).filter((e: any) => e.detalhe?.fim === fim(tel))

export async function respondeRecadoFixo(neg: any, v: any, envia = enviaTextoNeg, espera = ESPERA_MS) {
  const texto = recadoFixo(neg), w = waDoNegocio(neg)
  if (!texto || !w || process.env.MAIA_CLIENTES_LIGADO !== '1') return []
  // a equipe falou com a pessoa pelo celular: ela já está sendo atendida
  for (const e of v?.message_echoes || []) if (e.to) await db.evento('recado_fixo', neg.id, { fim: fim(e.to), por: 'equipe' })
  const feitos: string[] = []
  const porPessoa = new Map<string, any>((v?.messages || []).filter((m: any) => merece(m)).map((m: any) => [fim(m.from), m]))
  for (const [f, m] of porPessoa) {
    const antes = await marcas(neg, m.from, REPETE_H)
    if (antes.some((e: any) => e.detalhe.por !== 'equipe' || Date.now() - Date.parse(e.criado_em) < EQUIPE_H * H)) continue
    const desde = new Date(Date.now() - EQUIPE_H * H).toISOString()
    const cvs = (await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente' }, { desde: ['ultima_msg_em', desde] })).filter((c: any) => fim(c.telefone) === f)
    let comEquipe = false
    for (const c of cvs) if ((await db.lista('msgs', { conversa_id: c.id, autor: 'dono' }, { desde: ['criado_em', desde], limite: 1 })).length) comEquipe = true
    if (comEquipe) continue
    // duas mensagens ao mesmo tempo chegam em chamadas separadas: cada uma marca e só a primeira marca responde
    await db.evento('recado_fixo', neg.id, { fim: f, por: 'maia', wamid: m.id })
    if (espera) await new Promise(r => setTimeout(r, espera))
    const primeira = (await marcas(neg, m.from, REPETE_H)).find((e: any) => e.detalhe.por === 'maia')
    if (primeira?.detalhe?.wamid !== m.id) continue
    const r = await envia(w, m.from, texto)
    if (!r.ok) await db.evento('recado_fixo_falhou', neg.id, { fim: f, erro: r.erro || null })
    else feitos.push(f)
  }
  return feitos
}
