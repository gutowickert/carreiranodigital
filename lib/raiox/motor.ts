// Raio-X do Negócio: o MOTOR. gerarRaioX(entrada, aoProgresso?) => RaioX.
// coleta (Google + sites + Instagram + anúncios) -> nota por fórmula (a mesma pra ti e pros 3) -> a Maia escreve (com a trava dos números).
// aoProgresso recebe frases em português pra mostrar na tela de obrigado ("lendo as avaliações dos concorrentes...").
// Tempo típico: coleta 40 a 70 s (o PageSpeed dos sites é o mais lento) + texto 60 a 150 s.
import type { Entrada, RaioX } from './tipos'
import { coletar, fontesReais, type Fontes, type Coleta } from './coleta'
import { montarNegocio, posicao as calcPosicao, premissas } from './nota'
import { montarDados, escreverRelatorio, encaixar, type UsoIA } from './relatorio'
import { logIaUso } from '@/lib/ia-uso'

export type Opcoes = { fontes?: Fontes; registrarUso?: boolean; agora?: number }
export type Meta = { ms: Record<string, number>; uso: UsoIA; coleta: Coleta }

function limpaEntrada(e: Entrada): Entrada {
  const s = (x: unknown, n: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
  const out: Entrada = { negocio: s(e.negocio, 120), cidade: s(e.cidade, 80), ramo: s(e.ramo, 80) }
  if (e.instagram && s(e.instagram, 60)) out.instagram = s(e.instagram, 60)
  if (e.site && s(e.site, 300)) out.site = s(e.site, 300)
  if (e.place_id && s(e.place_id, 300)) out.place_id = s(e.place_id, 300)
  if (!out.negocio || !out.cidade || !out.ramo) throw new Error('faltou o nome do negócio, a cidade ou o ramo')
  return out
}

export async function gerarRaioXCompleto(entrada: Entrada, aoProgresso?: (etapa: string) => void, opcoes: Opcoes = {}): Promise<{ raiox: RaioX; meta: Meta }> {
  const t0 = Date.now()
  const prog = (e: string) => { try { aoProgresso?.(e) } catch { /* a tela não pode derrubar o motor */ } }
  const ent = limpaEntrada(entrada)
  const agora = opcoes.agora ?? Date.now()

  const coleta = await coletar(ent, prog, opcoes.fontes || fontesReais)

  prog('calculando as notas: a mesma fórmula pra ti e pros 3 concorrentes...')
  const todos = [coleta.voce, ...coleta.concorrentes]
  const outrosDe = (i: number) => todos.filter((_, j) => j !== i)
  const voce = montarNegocio(coleta.voce, outrosDe(0), ent.cidade, coleta.anuncios_api, agora)
  const conc = coleta.concorrentes.map((c, i) => montarNegocio(c, outrosDe(i + 1), ent.cidade, coleta.anuncios_api, agora))
  const pos = calcPosicao(voce, conc)

  prog('lendo as avaliações dos clientes (as tuas e as dos concorrentes) e escrevendo o teu relatório...')
  const t1 = Date.now()
  const dados = montarDados(coleta, voce, conc, pos, ent, agora)
  const { texto, uso } = await escreverRelatorio(dados, prog)
  coleta.ms.texto = Date.now() - t1
  if (opcoes.registrarUso !== false) await logIaUso('raiox_relatorio', uso.modelo, { input_tokens: uso.entrada, output_tokens: uso.saida, cache_read_input_tokens: uso.cache_lido, cache_creation_input_tokens: uso.cache_gravado }, { custo_usd_opus55: uso.custo_usd, reescreveu: uso.reescreveu })

  prog('montando o relatório...')
  const partes = encaixar(texto, dados)
  const raiox: RaioX = {
    versao: 1, gerado_em: new Date(agora).toISOString(), entrada: ent,
    voce, concorrentes: conc, posicao: pos,
    ...partes,
    premissas: premissas(coleta.anuncios_api),
    faltou: [...new Set(coleta.faltou)],
  }
  coleta.ms.total = Date.now() - t0
  return { raiox, meta: { ms: coleta.ms, uso, coleta } }
}

export async function gerarRaioX(entrada: Entrada, aoProgresso?: (etapa: string) => void, opcoes?: Opcoes): Promise<RaioX> {
  return (await gerarRaioXCompleto(entrada, aoProgresso, opcoes)).raiox
}
