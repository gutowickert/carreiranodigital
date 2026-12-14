// Raio-X do Negócio: ajudas comuns das rotas (resposta sem cache, entrada limpa, pedido pelo token do relatório).
import { NextResponse } from 'next/server'
import { rxDb as db } from './db'
import { limpa, limpaToken, rxConfig as cfg, DIA } from './config'
import type { Entrada } from './motor'

export const semCache = { 'Cache-Control': 'no-store' }
export const resposta = (corpo: any, status = 200) => NextResponse.json(corpo, { status, headers: semCache })

// o token longo do relatório é a única chave: sem ele, nada
export async function pedidoDoToken(t: unknown) {
  const token = limpaToken(t)
  if (token.length < 20) return null
  return db.um('pedidos', { token })
}

// o formulário da página → Entrada do motor (lib/raiox/tipos.ts). null = faltou o essencial.
export function limpaEntrada(b: any): Entrada | null {
  const negocio = limpa(b?.negocio, 120), cidade = limpa(b?.cidade, 80), ramo = limpa(b?.ramo, 60)
  if (negocio.length < 2 || cidade.length < 2 || ramo.length < 2) return null
  const e: Entrada = { negocio, cidade, ramo }
  const ig = limpa(b?.instagram, 120).replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 30)
  if (ig) e.instagram = ig
  let site = limpa(b?.site, 200).replace(/\s/g, '')
  if (site && !/^https?:\/\//i.test(site)) site = 'https://' + site
  if (site && /^https?:\/\/[^/]+\.[^/]+/i.test(site)) e.site = site
  const pid = limpa(b?.place_id, 200).replace(/[^A-Za-z0-9_-]/g, '')
  if (pid) e.place_id = pid
  return e
}

// chat com a Maia: aberto por 30 dias a partir do primeiro relatório pronto, até 60 mensagens
export function estadoChat(p: any) {
  const ate = p.pronto_em ? new Date(Date.parse(p.pronto_em) + cfg.diasChat * DIA).toISOString() : null
  const usadas = +p.mensagens_usadas || 0
  return { aberto: !!ate && Date.now() < Date.parse(ate) && usadas < cfg.limiteMensagens, ate, usadas, restantes: Math.max(0, cfg.limiteMensagens - usadas), limite: cfg.limiteMensagens }
}
