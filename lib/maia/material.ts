// Maia: o MATERIAL DO CLIENTE (13/11, Guto: "a gente precisa que ela seja ativa e peça o conteúdo que ela precise").
// Tudo em tabelas que já existem (maia_midias, maia_eventos): nenhuma mudança no banco.
//
// 1) O BANCO DE MÍDIAS do negócio (maia_midias): entra pelo WhatsApp do dono (dono.ts), pelo painel da equipe ("Arquivos do
//    cliente"), pelo painel do dono ("mandar fotos e vídeos") e pela implantação (importar.mjs → ação subir_material).
//    Toda foto/vídeo ganha a descrição da Maia (descreveFoto / falaDoVideo; os quadros do vídeo a oficina descreve depois).
//    "Não usar": a equipe marca e a descrição ganha o prefixo [não usar]; a criação (pecas.ts, carrossel.ts) deixa de fora.
//    "Serve": o que a descrição diz (escura, tremida, print, documento, não serve → não serve).
// 2) A PAUTA DE CAPTAÇÃO (a Maia pede o que precisa): os lotes de anúncio são no início do mês (dia 4: 4 vídeos + 4 imagens)
//    e no dia 15 (2 + 2). 3 dias antes (dia 1 e dia 12) a Maia compara o banco com o lote e com o produto da vez e, se faltar,
//    manda pro dono UMA mensagem curta e concreta do que captar e como (junto com as pendências; fora da janela de 24 h vai
//    pela fila + modelo maia_novidades, canal.ts). Uma pauta por lote, sem repetir. Na implantação, a equipe pede no painel.
//    O dono mandou o que faltava: a pauta fecha sozinha. Chegou o dia do lote e não mandou: a Maia usa o melhor que tem e
//    avisa a equipe (avisaTime), uma vez. IA de imagem continua só em último caso (regra da criação).
import crypto from 'node:crypto'
import { maiaDb as db, maiaLocal } from './db'
import { horaLocal, fusoDo } from './horario'

export const NAO_USAR = '[não usar] '
const RUIM = /n[aã]o serve|escur|tremid|desfocad|borrad|fora de foco|\bprint\b|captura de tela|documento|or[cç]amento de outr/i
const semAc = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export const naoUsar = (m: any) => String(m?.descricao || '').startsWith(NAO_USAR)
export const serve = (m: any) => !naoUsar(m) && !RUIM.test(String(m?.descricao || ''))
// já cansada: usada em 3 peças ou mais
export const CANSADA = 3
export const fresca = (m: any) => serve(m) && (m.usos || 0) < CANSADA

// ─────────────── 1) o banco de mídias
async function descreve(neg: any, buf: Buffer, mime: string, tipo: 'foto' | 'video', nome?: string | null) {
  // teste: sem IA (a descrição vem do nome do arquivo ou da legenda)
  if (maiaLocal() && process.env.MAIA_SEM_IA_MIDIA === '1') return nome ? `${tipo === 'video' ? 'vídeo' : 'foto'}: ${nome}` : (tipo === 'video' ? 'vídeo' : 'foto')
  const { descreveFoto, falaDoVideo } = await import('./dono')
  return tipo === 'foto' ? await descreveFoto(buf, mime, neg) : await falaDoVideo(buf, mime)
}

const MIMES = /^(image\/(jpeg|png|webp)|video\/(mp4|quicktime|3gpp))$/
const tipoDo = (mime: string): 'foto' | 'video' => /^video\//.test(mime) ? 'video' : 'foto'
const extDo = (mime: string) => tipoDo(mime) === 'video' ? (/quicktime/.test(mime) ? 'mov' : 'mp4') : /png/.test(mime) ? 'png' : /webp/.test(mime) ? 'webp' : 'jpg'
const checaMime = (m: any) => { const mime = String(m || '').toLowerCase().replace('image/jpg', 'image/jpeg'); if (!MIMES.test(mime)) throw new Error('manda foto (JPG, PNG, WEBP) ou vídeo (MP4, MOV)'); return mime }

// 1º passo do envio grande (vídeo, ou a implantação subindo a pasta): o caminho e o link pra mandar o arquivo DIRETO pro
// armazenamento (a Vercel aceita só uns 4,5 MB por chamada). Depois: registraMidia com o mesmo caminho
export async function linkDeEnvio(neg: any, mimeIn: string) {
  const mime = checaMime(mimeIn)
  const caminho = `${neg.id}/midias/${crypto.randomUUID().slice(0, 8)}.${extDo(mime)}`
  return { caminho, url: await db.linkEnvio(caminho), mime }
}
// 2º passo: o arquivo já está no armazenamento; a Maia descreve e guarda no banco do negócio
export async function registraMidia(neg: any, d: { caminho: string; mime: string; nome?: string | null; legenda?: string | null; por: string }) {
  const mime = checaMime(d.mime)
  if (!String(d.caminho || '').startsWith(neg.id + '/midias/') || d.caminho.includes('..')) throw new Error('caminho inválido')
  if (!(await db.existe(d.caminho))) throw new Error('o arquivo não chegou no armazenamento')
  if (await db.um('midias', { negocio_id: neg.id, path: d.caminho })) throw new Error('esse arquivo já está no banco')
  const buf = await db.baixa(d.caminho)
  return guarda(neg, { buf, mime, caminho: d.caminho, nome: d.nome, legenda: d.legenda, por: d.por })
}
// guarda uma foto ou vídeo pequeno (painel, até uns 4 MB) no banco do negócio, do mesmo jeito do WhatsApp do dono
export async function sobeMidia(neg: any, d: { buf: Buffer; mime: string; nome?: string | null; legenda?: string | null; por: string }) {
  const mime = checaMime(d.mime)
  const caminho = await db.sobe(`${neg.id}/midias/${crypto.randomUUID().slice(0, 8)}.${extDo(mime)}`, d.buf, mime)
  return guarda(neg, { ...d, mime, caminho })
}
async function guarda(neg: any, d: { buf: Buffer; mime: string; caminho: string; nome?: string | null; legenda?: string | null; por: string }) {
  const mime = d.mime, tipo = tipoDo(mime), caminho = d.caminho
  if (d.buf.length > (tipo === 'video' ? 60 : 12) * 1024 * 1024) throw new Error(tipo === 'video' ? 'vídeo grande demais (máx. 60 MB)' : 'foto grande demais (máx. 12 MB)')
  const descricao = await descreve(neg, d.buf, mime, tipo, d.nome || d.legenda).catch(() => null)
  const m = await db.insere('midias', { negocio_id: neg.id, tipo, path: caminho, mime, legenda: d.legenda || null, descricao })
  await db.evento('material_chegou', neg.id, { midia_id: m.id, tipo, por: d.por, nome: d.nome || null })
  await confereChegada(neg).catch(() => null)
  // 30/11 (pauta-semana.ts): o que o dono ou a equipe sobe pelo painel também entra no item da pauta da semana
  if (!/^implantacao/.test(String(d.por || ''))) await import('./pauta-semana').then(P => P.anotaNaPauta(neg, m)).catch(() => null)
  return m
}

export async function marcaNaoUsar(midia_id: string, nao: boolean, por: string) {
  const m = await db.um('midias', { id: midia_id })
  if (!m) throw new Error('mídia não existe')
  const base = String(m.descricao || '').replace(NAO_USAR, '')
  const [x] = await db.atualiza('midias', { id: m.id }, { descricao: nao ? NAO_USAR + base : base })
  await db.evento('material_nao_usar', m.negocio_id, { midia_id: m.id, nao, por })
  return x
}

// o banco pro painel (equipe e dono): o mais novo primeiro, com o link da miniatura
export async function bancoDoNegocio(neg: any, limite = 60) {
  const ms = (await db.lista('midias', { negocio_id: neg.id }, { ordem: 'criado_em', desc: true, limite })).filter(m => m.tipo === 'foto' || m.tipo === 'video')
  const out = []
  for (const m of ms) out.push({ id: m.id, tipo: m.tipo, descricao: String(m.descricao || '').replace(NAO_USAR, ''), legenda: m.legenda || null, usos: m.usos || 0,
    nao_usar: naoUsar(m), serve: serve(m), cansada: (m.usos || 0) >= CANSADA, criado_em: m.criado_em, link: await db.link(m.path).catch(() => null) })
  return out
}

// ─────────────── 2) a pauta de captação
export type Lote = 'inicio' | 'meio' | 'implantacao'
export const LOTES = { inicio: { dia_pedido: 1, dia_lote: 4, fotos: 4, videos: 4 }, meio: { dia_pedido: 12, dia_lote: 15, fotos: 2, videos: 2 }, implantacao: { dia_pedido: 0, dia_lote: 0, fotos: 4, videos: 4 } } as const
export type Falta = { fotos: number; videos: number; produto: string | null; pessoa: boolean }

// o produto da vez: o que a estratégia diz que entra primeiro, senão o mais vendido, senão o produto da ficha
export function produtoDaVez(neg: any): string | null {
  const c = neg?.contexto || {}
  const v = c.estrategia?.produto_entrada || c.produto_entrada || c.mais_vendido || c.ficha?.mais_vendido || c.produto || c.ficha?.produto
  const t = Array.isArray(v) ? v[0] : v
  const s = String(typeof t === 'object' && t ? (t.nome || t.produto || '') : t || '').trim()
  return s ? s.split(/[.;\n]/)[0].slice(0, 60) : null
}
const palavras = (s: string) => semAc(s).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !['para', 'com', 'pelo', 'pela', 'personalizado', 'personalizada'].includes(w))

// o que falta no banco pro lote: fotos e vídeos frescos (servem e ainda não cansaram), o produto da vez e gente usando
export function avaliaBanco(midias: any[], lote: Lote, produto: string | null): Falta {
  const L = LOTES[lote]
  const fr = midias.filter(fresca)
  const fotos = fr.filter(m => m.tipo === 'foto'), videos = fr.filter(m => m.tipo === 'video')
  const ps = produto ? palavras(produto) : []
  const temProduto = !ps.length || fr.some(m => ps.some(w => semAc(m.descricao).includes(w) || semAc(m.legenda).includes(w)))
  const temPessoa = fr.some(m => /pessoa|cliente|m[aã]o|segurand|usand|mulher|homem|crian|sorri|rosto/i.test(String(m.descricao || '')))
  return { fotos: Math.max(0, L.fotos - fotos.length), videos: Math.max(0, L.videos - videos.length), produto: temProduto ? null : produto, pessoa: !temPessoa }
}
export const faltaAlgo = (f: Falta) => f.fotos > 0 || f.videos > 0 || !!f.produto || f.pessoa

// a mensagem pro dono: curta, concreta, com o como
export function textoPauta(neg: any, f: Falta, lote: Lote, dataLote: string | null) {
  // 01/12: vai pra quem cuida da operação (meta.operacao), então o nome é o dela (saiu "Rodrigo" pra Amanda)
  const nome = String(neg?.meta?.operacao?.whatsapp ? neg?.meta?.operacao?.nome || '' : neg?.dono_nome || '').split(' ')[0]
  const prod = f.produto || produtoDaVez(neg) || 'o teu produto'
  const itens: string[] = []
  if (f.videos > 0) itens.push(`${f.videos} ${f.videos === 1 ? 'vídeo curto' : 'vídeos curtos'} (uns 10 segundos) do dia a dia, mostrando ${prod} sendo feito ou usado, com o celular em pé`)
  let fotos = f.fotos
  if (f.produto) { itens.push(`1 foto de ${f.produto} de perto, com luz do dia`); fotos = Math.max(0, fotos - 1) }
  if (f.pessoa) { itens.push(`1 foto de alguém segurando ou usando ${prod}`); fotos = Math.max(0, fotos - 1) }
  if (fotos > 0) itens.push(`${fotos} ${fotos === 1 ? 'foto' : 'fotos'} de ${prod}, de ângulos diferentes`)
  const quando = lote === 'implantacao' ? 'pros primeiros anúncios' : `pros anúncios ${dataLote ? 'do dia ' + Number(dataLote.slice(8, 10)) : 'novos'}`
  const prazo = lote === 'implantacao' || !dataLote ? '' : `, até o dia ${Number(dataLote.slice(8, 10)) - 1}`
  return `${nome ? nome + ', ' : ''}${quando} eu preciso de:\n${itens.map(i => '• ' + i).join('\n')}\nNão precisa editar nada. Manda aqui mesmo${prazo}.`
}

const dataDoLote = (agoraData: string, lote: Lote) => lote === 'implantacao' ? null : `${agoraData.slice(0, 7)}-${String(LOTES[lote].dia_lote).padStart(2, '0')}`
const chaveDoLote = (agoraData: string, lote: Lote) => lote === 'implantacao' ? `implantacao-${agoraData}` : `${agoraData.slice(0, 7)}-${lote}`

export async function pautas(negocio_id: string) {
  return db.lista('eventos', { negocio_id, tipo: 'pauta_captacao' }, { ordem: 'criado_em', desc: true, limite: 20 })
}
export async function pautaAberta(negocio_id: string) {
  return (await pautas(negocio_id)).find(e => e.detalhe?.status === 'aberta') || null
}

// pede o material do lote (uma vez por lote). forcar: a equipe pediu no painel (implantação ou fora de época)
export async function pedePauta(neg: any, d: { lote: Lote; agora?: Date; por: string }) {
  const agora = d.agora || new Date()
  const hoje = horaLocal(agora, fusoDo(neg)).data
  const chave = chaveDoLote(hoje, d.lote)
  const ja = (await pautas(neg.id)).find(e => e.detalhe?.chave === chave)
  if (ja) return { ok: true, ja: true, pauta: ja }
  const midias = await db.lista('midias', { negocio_id: neg.id })
  const falta = avaliaBanco(midias, d.lote, produtoDaVez(neg))
  const data_lote = dataDoLote(hoje, d.lote)
  if (!faltaAlgo(falta)) {
    const ev = await db.evento('pauta_captacao', neg.id, { chave, lote: d.lote, data_lote, status: 'sem_falta', falta, por: d.por })
    return { ok: true, sem_falta: true, pauta: ev }
  }
  const texto = textoPauta(neg, falta, d.lote, data_lote)
  // a mensagem sai antes do evento, pra a própria pauta não entrar como "ainda esperando" no mesmo aviso
  const { conversaDaOperacao, mandaTexto } = await import('./canal')
  const { comPendencias } = await import('./pendencias')
  let envio: any = null
  if (neg.dono_whatsapp) envio = await mandaTexto(await conversaDaOperacao(neg), await comPendencias(neg, texto)).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
  const ev = await db.evento('pauta_captacao', neg.id, { chave, lote: d.lote, data_lote, status: 'aberta', falta, texto, pedida_em: agora.toISOString(), por: d.por, enviado: !!envio?.ok, na_fila: !!envio?.na_fila, recebidas: [] })
  return { ok: true, pauta: ev, texto }
}

// chegou mídia: a pauta aberta anota o que chegou e fecha quando não falta mais nada
export async function confereChegada(neg: any) {
  const p = await pautaAberta(neg.id)
  if (!p) return null
  if (p.detalhe?.modo === 'performance') return confereChegadaPerformance(neg, p)
  // o que chegou DEPOIS do pedido (a hora de gravação do evento da pauta, que é sempre a hora real)
  const desde = p.criado_em
  const midias = await db.lista('midias', { negocio_id: neg.id })
  const recebidas = midias.filter(m => (m.criado_em || '') > desde).map(m => m.id)
  const lote: Lote = p.detalhe?.lote || 'inicio'
  const pediu: Falta = p.detalhe?.falta || { fotos: 0, videos: 0, produto: null, pessoa: false }
  const falta = avaliaBanco(midias, lote, pediu.produto || produtoDaVez(neg))
  // fecha quando chegou tudo o que foi pedido: as fotos, os vídeos, a do produto e a de alguém usando (pela descrição da Maia)
  const fechou = falta.fotos === 0 && falta.videos === 0 && (!pediu.produto || !falta.produto) && (!pediu.pessoa || !falta.pessoa)
  const detalhe = { ...p.detalhe, recebidas, falta_agora: falta, ...(fechou ? { status: 'atendida', atendida_em: new Date().toISOString() } : {}) }
  await db.atualiza('eventos', { id: p.id }, { detalhe })
  return { fechou, recebidas: recebidas.length, falta }
}

// ─────────────── a rotina (de hora em hora, rotina.ts)
// dia 1 e dia 12, das 9h às 19h no fuso do negócio: pede o material do lote. Dia 4 e dia 15 (o dia do lote), das 9h:
// pauta ainda aberta → avisa a equipe uma vez e marca vencida (a Maia segue com o melhor que tem)
export async function rotinaMaterial(relogio = new Date()) {
  const { ehDemo } = await import('./demo-amostra')
  // 01/12: meta.captacao === false desliga o pedido de material pros anúncios (Lotérica do Zart: anuncia com os vídeos do Rodrigo e já tem a pauta da semana)
  const negs = (await db.lista('negocios')).filter(n => !ehDemo(n) && (n.status === 'ativo' || n.status === 'implantacao') && n.plano !== 'gestao' && n.meta?.captacao !== false)
  const feitos: any[] = []
  for (const neg of negs) {
    const h = horaLocal(relogio, fusoDo(neg))
    if (h.hora < 9 || h.hora >= 19) continue
    const dia = Number(h.data.slice(8, 10))
    // 01/12: o modo por performance (meta.captacao_modo = 'performance') não usa os dias 1 e 12
    if (modoPerformance(neg)) {
      try { const r = await rotinaPerformance(neg, relogio); if (r) feitos.push({ negocio: neg.id, ...r }) } catch (e: any) { feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) }) }
      continue
    }
    try {
      const lote: Lote | null = dia === LOTES.inicio.dia_pedido ? 'inicio' : dia === LOTES.meio.dia_pedido ? 'meio' : null
      if (lote && neg.status === 'ativo') { const r = await pedePauta(neg, { lote, agora: relogio, por: 'rotina' }); if (!r.ja) feitos.push({ negocio: neg.id, pediu: lote, sem_falta: !!r.sem_falta }) }
      if (dia === LOTES.inicio.dia_lote || dia === LOTES.meio.dia_lote) {
        const p = await pautaAberta(neg.id)
        if (p && p.detalhe?.data_lote && p.detalhe.data_lote <= h.data && !p.detalhe.avisou_equipe) {
          const f = p.detalhe.falta_agora || p.detalhe.falta || {}
          const falta = [f.videos ? `${f.videos} vídeo(s)` : '', f.fotos ? `${f.fotos} foto(s)` : '', f.produto ? `foto de ${f.produto}` : '', f.pessoa ? 'foto de alguém usando' : ''].filter(Boolean).join(', ')
          const { avisaTime } = await import('./acompanhamento')
          await avisaTime(`${neg.nome}: o material do lote não chegou`, `Hoje é o dia do lote de anúncios e o dono não mandou o que a Maia pediu (${falta || 'material novo'}). Chegaram ${(p.detalhe.recebidas || []).length} arquivo(s). A Maia segue com o melhor que tem no banco. Vale cobrar o dono ou pedir na próxima conversa.`, neg.id, true)
          await db.atualiza('eventos', { id: p.id }, { detalhe: { ...p.detalhe, status: 'vencida', avisou_equipe: new Date().toISOString() } })
          feitos.push({ negocio: neg.id, avisou: true })
        }
      }
    } catch (e: any) { feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) }) }
  }
  return feitos
}

// ─────────────── 3) 01/12: o PEDIDO POR PERFORMANCE (Guto: "quero enviar de forma visual; subimos 2 anúncios hoje, temos 3 dias pra
// ver se performam, depois pedimos mais; a aprovação dos anúncios deveria estar atrelada à aprovação da estratégia antes do período")
// Liga por negócio: meta.captacao_modo = 'performance' (e meta.captacao !== false). Os outros negócios seguem nos dias 1 e 12.
//   - campanha ATIVA há 3 dias ou mais (maia_campanhas.ativada_em): a Maia lê os números (campanha-numeros.ts, só leitura), acha o
//     anúncio que mais trouxe resultado e monta o pedido do próximo lote: 2 no jeito do que funcionou (ângulos novos) + 1 de teste.
//   - estratégia da quinzena (estrategia.ts): APROVADA → o pedido usa as ações dela; ESPERANDO aprovação → o pedido fica
//     "segurado_estrategia" até ela ser aprovada (ou cancelada); sem estratégia → segue com os números.
//   - vira uma PÁGINA (/maia/material/<token>, pagina-gravacao.ts) e fica "aprovar_equipe": a equipe aprova no painel (aba Pautas)
//     e só então a Maia manda pra quem cuida da operação a mensagem curta com o link. Um por campanha; nunca com outro em andamento.
//   - chegou o que foi pedido (contado desde a aprovação): fecha sozinho. Passou o prazo (3 dias): avisa a equipe uma vez e vence.
export const modoPerformance = (neg: any) => neg?.meta?.captacao_modo === 'performance'
export const DIAS_NO_AR = 3, PRAZO_DIAS = 3
export const STATUS_PEDIDO: Record<string, string> = { segurado_estrategia: 'esperando a estratégia ser aprovada', aprovar_equipe: 'esperando a equipe aprovar', aberta: 'mandado pra loja', atendida: 'chegou', vencida: 'não chegou no prazo', substituida: 'substituído', descartada: 'descartado', sem_falta: 'não faltava nada' }
export type ItemMaterial = { n: number; tipo: 'video' | 'foto'; estilo: 'vencedor' | 'teste'; titulo: string; o_que_mostrar: string; onde: string; quem: string; enquadramento: string; duracao: string; exemplo: string; porque: string }
const DIA_MS = 86400e3
const somaDiasM = (dia: string, n: number) => new Date(Date.parse(dia + 'T12:00:00Z') + n * DIA_MS).toISOString().slice(0, 10)
const ddmmM = (d: string) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`
const SEMANA_M = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const diaExt = (d: string) => `${SEMANA_M[new Date(d + 'T12:00:00Z').getUTCDay()]} (${ddmmM(d)})`
const semEmo = (s: any) => String(s ?? '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s{2,}/g, ' ').trim()
const novoTokenM = () => crypto.randomBytes(24).toString('base64url')
export const linkDoPedido = async (token: string) => { const { basePublica } = await import('./painel-dono'); return `${basePublica()}/maia/material/${token}` }
export const PADRAO_M = {
  video: { duracao: '10 a 20 segundos', enquadramento: 'Celular em pé (na vertical), parado, na altura do peito. Começa já mostrando a cena, sem "oi".' },
  foto: { duracao: '1 foto (tira 3 ou 4 e manda a melhor)', enquadramento: 'Celular em pé (na vertical), o assunto no meio, com espaço em volta. Luz do dia, sem flash.' },
}

// a estratégia da quinzena que vale hoje: esperando aprovação segura o pedido; aprovada dá os temas
export async function estrategiaDoPedido(neg: any, hoje: string): Promise<{ espera: any | null; aprovada: { id: string; ciclo_de: string; ciclo_ate: string; acoes: string[] } | null }> {
  try {
    const E = await import('./estrategia')
    if (!(await E.estrategiaDisponivel())) return { espera: null, aprovada: null }
    const es = await db.lista('estrategias', { negocio_id: neg.id }, { ordem: 'criado_em', desc: true, limite: 12 })
    const vale = (e: any) => !e.ciclo_ate || String(e.ciclo_ate) >= hoje
    const p = es.find(e => ['aprovar_equipe', 'aprovar_dono'].includes(e.status) && vale(e))
    if (p) return { espera: { id: p.id, status: p.status, ciclo_de: p.ciclo_de, ciclo_ate: p.ciclo_ate }, aprovada: null }
    const a = es.find(e => e.status === 'aprovada' && vale(e))
    return { espera: null, aprovada: a ? { id: a.id, ciclo_de: a.ciclo_de, ciclo_ate: a.ciclo_ate, acoes: (a.proposta?.acoes || []).map((x: any) => String(x.texto || '')).filter(Boolean).slice(0, 8) } : null }
  } catch { return { espera: null, aprovada: null } }
}

// o que performou na campanha (só leitura: campanha-numeros.ts; sem Meta de verdade → zerado e marcado simulado)
export async function baseDaCampanha(neg: any, c: any, agora = new Date()) {
  void neg
  const dias_no_ar = c.ativada_em ? Math.floor((agora.getTime() - Date.parse(c.ativada_em)) / DIA_MS) : null
  const base: any = { campanha_id: c.id, campanha: c.nome || null, ativada_em: c.ativada_em || null, dias_no_ar, anuncios: [], vencedor: null, simulado: true, erro: null, resultado_rotulo: null }
  let nums: any = null
  try { const { numerosDaCampanha } = await import('./campanha-numeros'); nums = await numerosDaCampanha(c.id, 'total') } catch (e: any) { base.erro = String(e?.message || e).slice(0, 200) }
  const ids: string[] = c.meta_ad_ids || [], pecas: string[] = c.peca_ids || []
  base.simulado = !nums || !!nums.simulado
  base.resultado_rotulo = nums?.resultado?.rotulo || null
  for (let i = 0; i < Math.max(ids.length, pecas.length); i++) {
    const p = pecas[i] ? await db.um('pecas', { id: pecas[i] }).catch(() => null) : null
    const a = (nums?.anuncios || []).find((x: any) => String(x.id) === String(ids[i])) || null
    const midias: string[] = []
    for (const mid of (p?.midia_ids || []).slice(0, 3)) { const m = await db.um('midias', { id: mid }).catch(() => null); if (m?.descricao) midias.push(String(m.descricao).replace(NAO_USAR, '').slice(0, 160)) }
    const n = a?.numeros || {}
    base.anuncios.push({ peca_id: p?.id || null, ad_id: ids[i] || null, nome: String(p?.gancho || p?.titulo || a?.nome || `anúncio ${i + 1}`).slice(0, 120), tipo: /video|locucao/.test(String(p?.tipo || '')) ? 'video' : 'foto', texto: String(p?.texto || '').slice(0, 300), midias,
      resultado: Number(n.resultado) || 0, custo_resultado: n.custo_resultado ?? null, investido: Number(n.investido) || 0, cliques_link: Number(n.cliques_link) || 0, ctr_link: Number(n.ctr_link) || 0, situacao: a?.situacao?.texto || null })
  }
  const ord = base.anuncios.filter((x: any) => x.investido > 0).sort((x: any, y: any) => (y.resultado - x.resultado) || ((x.custo_resultado ?? 1e9) - (y.custo_resultado ?? 1e9)) || (y.ctr_link - x.ctr_link))
  if (ord.length) base.vencedor = { ...ord[0], porque: ord[0].resultado > 0 ? `foi o que mais trouxe ${String(base.resultado_rotulo || 'resultado').toLowerCase()} (${ord[0].resultado})` : 'ainda sem resultado: foi o que mais teve clique' }
  return base
}

const SISTEMA_PEDIDO = `Tu és a Maia, a gestora de tráfego do negócio. Tu escreves o PEDIDO DE MATERIAL pros próximos anúncios: os vídeos e fotos que a equipe da loja grava com o celular. Vira uma página que a pessoa abre no celular: escreve como quem explica pra alguém que nunca gravou. Fala "tu", frases curtas, sem emoji, sem negrito.
REGRAS:
- Os itens "vencedor" repetem o JEITO do anúncio que mais funcionou (o mesmo tipo de cena e de pessoa), com ÂNGULOS NOVOS (outro assunto, outra cena dentro do mesmo jeito). O item "teste" testa outro ângulo ou o tema da estratégia aprovada.
- "titulo": nome curto (até 8 palavras). "o_que_mostrar": a cena concreta (quem faz o quê, o que aparece). "onde": o lugar exato no negócio. "quem": quem aparece (ou "só as mãos", "ninguém, só o produto"). "enquadramento": celular EM PÉ, distância, o que fica no meio. "duracao": vídeo de 10 a 30 segundos; foto: quantas. "exemplo": 1 ou 2 frases de como fica. "porque": meia frase ligando ao que performou ou à estratégia.
- Material real do negócio, gravado em 15 minutos com o que já tem lá. Nada de texto na tela, música ou edição (a Maia faz).
- Usa SÓ o que está nos dados. Não inventa preço, promoção, desconto, prêmio, número nem promessa de ganho ou resultado.
- Respeita os CUIDADOS e as REGRAS DO NEGÓCIO.`
const SISTEMA_PEDIDO_JOGO = `\nNEGÓCIO DE JOGO/APOSTA: só maiores de 18 anos aparecem jogando; nunca "o que mais sai", "o que mais premia", "a sorte está aqui" nem chance maior.`
const ehJogoM = (neg: any) => /loter|aposta|jogo|bingo/.test(semAc(neg?.nicho))

// o lote: 2 no formato do que funcionou + 1 de teste no outro formato
export function contaDoLote(vencedor: any): { tipo: 'video' | 'foto'; estilo: 'vencedor' | 'teste' }[] {
  const t: 'video' | 'foto' = vencedor?.tipo === 'foto' ? 'foto' : 'video'
  return [{ tipo: t, estilo: 'vencedor' }, { tipo: t, estilo: 'vencedor' }, { tipo: t === 'video' ? 'foto' : 'video', estilo: 'teste' }]
}

export async function escrevePedido(neg: any, base: any, est: any, nota = ''): Promise<ItemMaterial[]> {
  const lote = contaDoLote(base?.vencedor)
  const c = neg?.contexto || {}
  const anuncios = (base?.anuncios || []).map((a: any) => `- "${a.nome}" (${a.tipo}): resultado ${a.resultado}${a.cliques_link ? `, ${a.cliques_link} cliques` : ''}; mostrava: ${(a.midias || []).join(' | ') || 'sem descrição'}; texto: ${String(a.texto || '').slice(0, 160)}`).join('\n')
  const pedido = `NEGÓCIO: ${neg.nome} (${neg.nicho || '?'}), ${neg.cidade || ''}.
O QUE A MAIA SABE: ${JSON.stringify({ ...c, pecas_aprovadas: undefined, estilo: undefined }).slice(0, 2500)}
A CAMPANHA NO AR HÁ ${base?.dias_no_ar ?? '?'} DIAS${base?.simulado ? ' (sem números de verdade: decide pelo tipo de cena)' : ''}:
${anuncios || '- sem anúncio lido'}
O QUE MAIS FUNCIONOU: ${base?.vencedor ? `"${base.vencedor.nome}" (${base.vencedor.tipo}), ${base.vencedor.porque}` : 'ainda não dá pra dizer'}
${est?.aprovada ? `ESTRATÉGIA DA QUINZENA APROVADA (${ddmmM(est.aprovada.ciclo_de)} a ${ddmmM(est.aprovada.ciclo_ate)}): ${est.aprovada.acoes.join(' | ')}\nO item de teste segue o tema da estratégia.` : 'ESTRATÉGIA: nenhuma aprovada agora (segue o que performou).'}
${nota ? `A EQUIPE PEDIU PRA REFAZER: ${String(nota).slice(0, 400)}\n` : ''}OS ITENS (nessa ordem): ${lote.map((l, i) => `${i + 1}) ${l.tipo === 'video' ? 'vídeo' : 'foto'}, estilo ${l.estilo}`).join('; ')}.
Devolve {"itens":[${lote.map(l => `{"tipo":"${l.tipo}","estilo":"${l.estilo}","titulo":"...","o_que_mostrar":"...","onde":"...","quem":"...","enquadramento":"...","duracao":"...","exemplo":"...","porque":"..."}`).join(',')}]}`
  const sis = SISTEMA_PEDIDO + (ehJogoM(neg) ? SISTEMA_PEDIDO_JOGO : '')
  const monta = (r: any): ItemMaterial[] => lote.map((l, i) => {
    const x = (r?.itens || [])[i] || {}
    const P = PADRAO_M[l.tipo]
    return { n: i + 1, tipo: l.tipo, estilo: l.estilo, titulo: semEmo(x.titulo).slice(0, 80), o_que_mostrar: semEmo(x.o_que_mostrar).slice(0, 500), onde: semEmo(x.onde).slice(0, 200), quem: semEmo(x.quem).slice(0, 120),
      enquadramento: semEmo(x.enquadramento).slice(0, 300) || P.enquadramento, duracao: semEmo(x.duracao).slice(0, 60) || P.duracao, exemplo: semEmo(x.exemplo).slice(0, 400), porque: semEmo(x.porque).slice(0, 200) }
  })
  const { travaPauta } = await import('./pauta-semana')
  const probs = (its: ItemMaterial[]) => [...travaPauta(neg, its.map(i => ({ n: i.n, titulo: i.titulo, o_que_gravar: i.o_que_mostrar, como: i.enquadramento, porque: i.porque, onde: i.onde, quem: i.quem, exemplo: i.exemplo }))),
    ...its.filter(i => !i.titulo || !i.o_que_mostrar).map(i => `item ${i.n}: faltou título ou o que mostrar`)]
  try {
    const { emJson } = await import('./ia')
    let itens = monta(await emJson(sis, pedido, [], { uso: { tipo: 'pedido_material', negocio_id: neg.id } }))
    let p = probs(itens)
    if (p.length) { itens = monta(await emJson(sis, pedido + `\nCORRIGE: ${p.join('; ')}`, [], { uso: { tipo: 'pedido_material', negocio_id: neg.id } })); p = probs(itens) }
    if (!p.length) return itens
  } catch { /* a IA fora do ar: vai o pedido padrão */ }
  return pedidoPadrao(neg, base, lote)
}
// sem IA (ou a IA errou duas vezes): o pedido padrão, concreto, a partir do que funcionou
export function pedidoPadrao(neg: any, base: any, lote = contaDoLote(base?.vencedor)): ItemMaterial[] {
  const prod = produtoDaVez(neg) || 'o produto que mais vende'
  const v = base?.vencedor
  return lote.map((l, i) => {
    const P = PADRAO_M[l.tipo]
    const venc = l.estilo === 'vencedor'
    return { n: i + 1, tipo: l.tipo, estilo: l.estilo,
      titulo: venc ? (i === 0 ? 'No jeito do que funcionou, outro assunto' : 'No jeito do que funcionou, outra cena') : (l.tipo === 'video' ? 'Vídeo de teste: o dia a dia' : 'Foto de teste: de perto'),
      o_que_mostrar: venc ? `O mesmo tipo de cena do anúncio "${v?.nome || 'que mais trouxe contato'}", mas falando ou mostrando outra coisa de ${prod}.` : (l.tipo === 'video' ? `Alguém da equipe mostrando ${prod} no balcão, com as mãos, do jeito que explica pra um cliente.` : `${prod} de perto, bem iluminado, com o balcão ou a vitrine atrás.`),
      onde: 'No balcão ou no lugar onde o cliente é atendido.', quem: venc ? 'Quem apareceu no anúncio que funcionou (ou alguém da equipe).' : 'Alguém da equipe, ou só as mãos.',
      enquadramento: P.enquadramento, duracao: P.duracao, exemplo: '', porque: venc ? (v ? `"${v.nome}" ${v.porque}` : 'repetir o jeito que trouxe mais contato') : 'testar outro jeito pra ter com o que comparar' }
  })
}

export const textoDoPedido = (link: string, prazo: string) => `O pedido de vídeos e fotos pros próximos anúncios está aqui: ${link}\nGrava até ${diaExt(prazo)} e manda aqui mesmo.`
const faltaDosItens = (itens: ItemMaterial[]): Falta => ({ videos: itens.filter(i => i.tipo === 'video').length, fotos: itens.filter(i => i.tipo === 'foto').length, produto: null, pessoa: false })

// monta o pedido (a rotina, ou a equipe pelo botão). Não manda: fica pra equipe aprovar (ou segurado esperando a estratégia)
export async function montaPedidoPerformance(neg: any, c: any, op: { agora?: Date; por?: string; forcar?: boolean } = {}) {
  const agora = op.agora || new Date()
  const hoje = horaLocal(agora, fusoDo(neg)).data
  const chave = `perf-${c.id}-${String(c.ativada_em || '').slice(0, 10)}`
  const todas = await pautas(neg.id)
  const aberto = todas.find(e => e.detalhe?.modo === 'performance' && ['segurado_estrategia', 'aprovar_equipe', 'aberta'].includes(e.detalhe?.status))
  if (aberto) return { ja: true, aberto: true, pauta: aberto }
  const ja = todas.find(e => e.detalhe?.chave === chave)
  if (ja && !op.forcar) return { ja: true, pauta: ja }
  const base = await baseDaCampanha(neg, c, agora)
  const est = await estrategiaDoPedido(neg, hoje)
  const comum = { modo: 'performance', chave, lote: 'performance', token: novoTokenM(), base, por: op.por || 'rotina', montado_em: agora.toISOString(), recebidas: [] as string[] }
  const { avisaEquipe } = await import('./canal')
  if (est.espera) {
    const ev = await db.evento('pauta_captacao', neg.id, { ...comum, status: 'segurado_estrategia', estrategia_espera: est.espera, itens: [], falta: { fotos: 0, videos: 0, produto: null, pessoa: false } })
    await avisaEquipe('pedido de material esperando a estratégia', `${neg.nome}: a campanha está no ar há ${base.dias_no_ar ?? '?'} dias e a Maia quer pedir o material do próximo lote, mas a estratégia da quinzena está esperando aprovação. Aprovada a estratégia, o pedido vai pra equipe aprovar.`, neg.id).catch(() => null)
    return { pauta: ev, segurado: true }
  }
  const itens = await escrevePedido(neg, base, est)
  const ev = await db.evento('pauta_captacao', neg.id, { ...comum, status: 'aprovar_equipe', estrategia: est.aprovada, itens, falta: faltaDosItens(itens) })
  await avisaEquipe('pedido de material pra aprovar', `${neg.nome}: a campanha está no ar há ${base.dias_no_ar ?? '?'} dias${base.vencedor ? ` e o que mais funcionou foi "${base.vencedor.nome}"` : ''}. O pedido do próximo lote está no painel (aba Pautas). Prévia: ${await linkDoPedido(comum.token)}`, neg.id).catch(() => null)
  return { pauta: ev, aprovar: true }
}

// a rotina do modo performance (de hora em hora, 9h às 19h): solta o segurado, vence o atrasado e monta o próximo pedido
export async function rotinaPerformance(neg: any, relogio = new Date()) {
  if (neg.status !== 'ativo') return null
  const hoje = horaLocal(relogio, fusoDo(neg)).data
  const ps = (await pautas(neg.id)).filter(e => e.detalhe?.modo === 'performance')
  // 1) segurado esperando a estratégia: ela foi aprovada (ou cancelada)? vai pra equipe aprovar
  const seg = ps.find(e => e.detalhe?.status === 'segurado_estrategia')
  if (seg) {
    const est = await estrategiaDoPedido(neg, hoje)
    if (est.espera) return null
    const itens = await escrevePedido(neg, seg.detalhe.base, est)
    await db.atualiza('eventos', { id: seg.id }, { detalhe: { ...seg.detalhe, status: 'aprovar_equipe', estrategia: est.aprovada, itens, falta: faltaDosItens(itens), solto_em: relogio.toISOString() } })
    const { avisaEquipe } = await import('./canal')
    await avisaEquipe('pedido de material pra aprovar', `${neg.nome}: ${est.aprovada ? 'a estratégia foi aprovada e o pedido do próximo lote já usa ela' : 'a estratégia saiu da espera'}. Está no painel (aba Pautas). Prévia: ${await linkDoPedido(seg.detalhe.token)}`, neg.id).catch(() => null)
    return { soltou: seg.id }
  }
  // 2) mandado pra loja e passou do prazo sem chegar tudo: avisa a equipe uma vez e vence
  const ab = ps.find(e => e.detalhe?.status === 'aberta')
  if (ab) {
    if (ab.detalhe.prazo && ab.detalhe.prazo < hoje && !ab.detalhe.avisou_equipe) {
      const { avisaTime } = await import('./acompanhamento')
      await avisaTime(`${neg.nome}: o material dos anúncios não chegou`, `O prazo do pedido (${ddmmM(ab.detalhe.prazo)}) passou e chegaram ${(ab.detalhe.recebidas || []).length} de ${(ab.detalhe.itens || []).length} arquivo(s). A Maia segue com o melhor que tem no banco. Vale cobrar a loja.`, neg.id, true)
      await db.atualiza('eventos', { id: ab.id }, { detalhe: { ...ab.detalhe, status: 'vencida', avisou_equipe: relogio.toISOString() } })
      return { venceu: ab.id }
    }
    return null
  }
  if (ps.some(e => e.detalhe?.status === 'aprovar_equipe')) return null
  // 3) campanha ativa há 3 dias ou mais, sem pedido dela ainda: monta
  const c = (await db.lista('campanhas', { negocio_id: neg.id })).filter(x => x.status === 'ativa' && x.ativada_em && relogio.getTime() - Date.parse(x.ativada_em) >= DIAS_NO_AR * DIA_MS)
    .sort((a, b) => String(b.ativada_em).localeCompare(String(a.ativada_em)))[0]
  if (!c) return null
  const r: any = await montaPedidoPerformance(neg, c, { agora: relogio })
  return r.ja ? null : { pedido: r.pauta?.id, segurado: !!r.segurado }
}

// ─────────────── a equipe no painel (aprovar, editar, refazer, descartar, pedir agora)
async function pedidoPorId(id: any) {
  const ev = await db.um('eventos', { id })
  if (!ev || ev.tipo !== 'pauta_captacao' || ev.detalhe?.modo !== 'performance') throw new Error('pedido não existe')
  return ev
}
export async function pedidoDoToken(token: string) {
  const t = String(token || '')
  if (t.length < 20) return null
  return (await db.lista('eventos', { tipo: 'pauta_captacao' }, { ordem: 'criado_em', desc: true, limite: 400 })).find((e: any) => e.detalhe?.token === t) || null
}
// aprova e manda pra quem cuida da operação a mensagem curta com o link (o prazo é de 3 dias)
export async function equipeAprovaPedido(id: any, por: string, agora = new Date()) {
  const ev = await pedidoPorId(id)
  if (ev.detalhe.status !== 'aprovar_equipe') throw new Error('esse pedido não está esperando aprovação (' + (STATUS_PEDIDO[ev.detalhe.status] || ev.detalhe.status) + ')')
  const neg = await db.um('negocios', { id: ev.negocio_id })
  const prazo = somaDiasM(horaLocal(agora, fusoDo(neg)).data, PRAZO_DIAS)
  const texto = textoDoPedido(await linkDoPedido(ev.detalhe.token), prazo)
  const { conversaDaOperacao, mandaTexto } = await import('./canal')
  let envio: any = null
  if (neg?.dono_whatsapp || neg?.meta?.operacao?.whatsapp) envio = await mandaTexto(await conversaDaOperacao(neg), texto).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
  // o pedido antigo que ficou aberto (dias 1 e 12, ou o da implantação) dá lugar a este
  for (const e of (await pautas(ev.negocio_id)).filter(e => e.id !== ev.id && e.detalhe?.status === 'aberta')) await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, status: 'substituida', substituida_por: ev.id } })
  // liberado_em: a hora REAL (o que chegar depois dela conta pro pedido)
  const detalhe = { ...ev.detalhe, status: 'aberta', aprovado_por: por, aprovado_em: agora.toISOString(), liberado_em: new Date().toISOString(), pedida_em: agora.toISOString(), prazo, data_lote: prazo, texto, enviado: !!envio?.ok, na_fila: !!envio?.na_fila, envio_erro: envio?.erro || null }
  await db.atualiza('eventos', { id: ev.id }, { detalhe })
  await db.evento('pedido_material_aprovado', ev.negocio_id, { pedido: ev.id, por })
  return { ok: true, pauta: { ...ev, detalhe }, texto }
}
const CAMPOS_M = ['titulo', 'o_que_mostrar', 'onde', 'quem', 'enquadramento', 'duracao', 'exemplo', 'porque'] as const
export async function equipeEditaPedido(id: any, itensNovos: any[], por: string) {
  const ev = await pedidoPorId(id)
  if (ev.detalhe.status !== 'aprovar_equipe') throw new Error('só dá pra editar antes de aprovar')
  const itens = (ev.detalhe.itens as ItemMaterial[]).map(i => {
    const x = (itensNovos || []).find((y: any) => Number(y?.n) === i.n)
    if (!x) return i
    const novo: any = { ...i }
    for (const k of CAMPOS_M) if (k in x) novo[k] = String(x[k] ?? '').trim().slice(0, 600)
    if (x.tipo === 'video' || x.tipo === 'foto') novo.tipo = x.tipo
    return novo as ItemMaterial
  })
  if (itens.some(i => !i.titulo || !i.o_que_mostrar)) throw new Error('cada item precisa de título e do que mostrar')
  const detalhe = { ...ev.detalhe, itens, falta: faltaDosItens(itens), editado_por: por, editado_em: new Date().toISOString() }
  await db.atualiza('eventos', { id: ev.id }, { detalhe })
  return { ok: true, pauta: { ...ev, detalhe } }
}
export async function refazPedido(id: any, por: string, nota = '', agora = new Date()) {
  const ev = await pedidoPorId(id)
  if (ev.detalhe.status !== 'aprovar_equipe') throw new Error('só dá pra refazer antes de aprovar')
  const neg = await db.um('negocios', { id: ev.negocio_id })
  const c = ev.detalhe.base?.campanha_id ? await db.um('campanhas', { id: ev.detalhe.base.campanha_id }) : null
  const base = c ? await baseDaCampanha(neg, c, agora) : ev.detalhe.base
  const est = await estrategiaDoPedido(neg, horaLocal(agora, fusoDo(neg)).data)
  if (est.espera) throw new Error('a estratégia da quinzena está esperando aprovação: aprova ela antes')
  const itens = await escrevePedido(neg, base, est, nota)
  const detalhe = { ...ev.detalhe, base, estrategia: est.aprovada, itens, falta: faltaDosItens(itens), refeito_por: por, refeito_em: agora.toISOString(), nota_refazer: nota || null }
  await db.atualiza('eventos', { id: ev.id }, { detalhe })
  return { ok: true, pauta: { ...ev, detalhe } }
}
export async function descartaPedido(id: any, por: string) {
  const ev = await pedidoPorId(id)
  if (!['aprovar_equipe', 'segurado_estrategia'].includes(ev.detalhe.status)) throw new Error('só dá pra descartar antes de aprovar')
  await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'descartada', descartado_por: por, descartado_em: new Date().toISOString() } })
  return { ok: true }
}
// a equipe pede na mão (botão do painel): a campanha ativa mais nova, mesmo antes dos 3 dias
export async function pedidoPerformanceAgora(neg: any, por: string) {
  const c = (await db.lista('campanhas', { negocio_id: neg.id })).filter(x => x.status === 'ativa').sort((a, b) => String(b.ativada_em || '').localeCompare(String(a.ativada_em || '')))[0]
  if (!c) throw new Error('nenhuma campanha ativa: o pedido por performance olha o que a campanha no ar trouxe')
  const r: any = await montaPedidoPerformance(neg, c, { por, forcar: true })
  if (r.aberto) throw new Error('já tem um pedido em andamento (' + (STATUS_PEDIDO[r.pauta?.detalhe?.status] || r.pauta?.detalhe?.status) + ')')
  return r
}
// o painel: os pedidos (os por performance com o link da página), o pendente primeiro
export async function pedidosDoPainel(neg: any) {
  const out: any[] = []
  for (const e of (await pautas(neg.id)).slice(0, 8)) {
    const d = e.detalhe || {}
    out.push({ id: e.id, criado_em: e.criado_em, ...d, base: d.base ? { campanha: d.base.campanha, dias_no_ar: d.base.dias_no_ar, simulado: d.base.simulado, vencedor: d.base.vencedor ? { nome: d.base.vencedor.nome, tipo: d.base.vencedor.tipo, porque: d.base.vencedor.porque } : null, erro: d.base.erro } : null,
      status_nome: STATUS_PEDIDO[d.status] || d.status, link: d.token ? await linkDoPedido(d.token) : null })
  }
  const pend = (x: any) => Number(['aprovar_equipe', 'segurado_estrategia'].includes(x.status))
  return out.sort((a, b) => pend(b) - pend(a))
}

// chegou mídia num pedido por performance: conta o que chegou depois da aprovação, por tipo, e fecha quando chegou tudo
async function confereChegadaPerformance(neg: any, p: any) {
  const desde = p.detalhe?.liberado_em || p.criado_em
  const midias = await db.lista('midias', { negocio_id: neg.id })
  const novas = midias.filter(m => (m.criado_em || '') > desde)
  const pediu: Falta = p.detalhe?.falta || { fotos: 0, videos: 0, produto: null, pessoa: false }
  const falta: Falta = { videos: Math.max(0, pediu.videos - novas.filter(m => m.tipo === 'video').length), fotos: Math.max(0, pediu.fotos - novas.filter(m => m.tipo === 'foto').length), produto: null, pessoa: false }
  const fechou = falta.videos === 0 && falta.fotos === 0
  await db.atualiza('eventos', { id: p.id }, { detalhe: { ...p.detalhe, recebidas: novas.map(m => m.id), falta_agora: falta, ...(fechou ? { status: 'atendida', atendida_em: new Date().toISOString() } : {}) } })
  return { fechou, recebidas: novas.length, falta }
}
