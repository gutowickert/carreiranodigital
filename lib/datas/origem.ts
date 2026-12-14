// Datas que vendem: código do pedido (DAT-XXXXX) e a origem (utm, teste, rastro da Meta) que vai junto em todo pedido.
import type { NextRequest } from 'next/server'
import { randomBytes } from 'crypto'
import { datConfig as cfg } from './config'
import { rastroMeta } from './capi'
import { limpa } from './aluno'

export const novoCodigo = () => cfg.prefixo + Array.from(randomBytes(5)).map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')
// a Meta manda {{campaign.name}}/{{ad.name}} codificado duas vezes: decodifica pra bater com o nome na Meta (igual ao Recado)
const dec = (v: any) => { if (v == null) return v; let x = String(v); for (let i = 0; i < 2 && /%[0-9A-F]{2}|\+/i.test(x); i++) { try { x = decodeURIComponent(x.replace(/\+/g, ' ')) } catch { break } } return x.slice(0, 200) }

export function montaOrigem(req: NextRequest, o: any) {
  o = o && typeof o === 'object' ? o : {}
  const out: any = {}
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'visitante']) if (o[k]) out[k] = k.startsWith('utm_c') ? dec(o[k]) : limpa(o[k], 200)
  if (o.teste === true || o.teste === 1 || o.teste === '1') out.teste = true
  if (o.dono === true) out.dono = true
  out.meta = rastroMeta(req, o)
  return out
}

