// Maia: o webhook do WhatsApp dos NEGÓCIOS (05/11, pro Tech Provider). Cada negócio conectado pelo cadastro incorporado
// tem a conta (WABA) inscrita com este endereço (override_callback_uri, na conexão), então só chega aqui o que é dos negócios.
//   GET  → verificação da Meta (hub.verify_token = MAIA_WA_VERIFY_TOKEN)
//   POST → mensagens dos clientes do negócio (a Maia atende, se a equipe ligou o atendimento), o eco do que o dono
//          respondeu pelo celular (coexistência: a Maia fica quieta 2 h naquela conversa) e o status das enviadas
//   27/11 (lib/maia/historico.ts): os campos da coexistência "history" (o histórico do app, até 180 dias, inclusive a mídia em
//          value.messages), "smb_app_state_sync" (contatos) e "smb_message_echoes" (eco do app) têm o bruto guardado no
//          armazenamento e um evento. history e contatos NUNCA passam pelo atendimento (nem conversa, nem resposta); o eco
//          continua só registrando a fala do dono (ecoDoDono), sem resposta
import { NextResponse, after } from 'next/server'
import { createHmac, timingSafeEqual } from 'crypto'
import { maiaDb as db, maiaLocal } from '@/lib/maia/db'
import { avisaEquipe } from '@/lib/maia/canal'
import { recebeDoCliente, respondeCliente } from '@/lib/maia/atendente'
import { atendimentoLigado, emConfiguracao, waDoNegocio, marcaLidaNeg, baixaMidiaNeg } from '@/lib/maia/wa-negocio'
import { ecoDoDono } from '@/lib/maia/humano'
import { recadoFixo, respondeRecadoFixo } from '@/lib/maia/recado-fixo'
import { CAMPOS_GUARDADOS, guardaDaCoexistencia } from '@/lib/maia/historico'

export const maxDuration = 120
const VERIFY = () => process.env.MAIA_WA_VERIFY_TOKEN || 'maia-wa-2026'
const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
const QUIETA_MS = 2 * 3600e3   // depois que o dono responde pelo celular, a Maia não fala naquela conversa por 2 h

export async function GET(req: Request) {
  const u = new URL(req.url)
  if (u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === VERIFY()) return new Response(u.searchParams.get('hub.challenge') || '', { status: 200 })
  return new Response('não', { status: 403 })
}

function assinaturaOk(corpo: string, cab: string | null) {
  const seg = process.env.MAIA_META_APP_SECRET || process.env.META_APP_SECRET
  // 07/11 (segurança): sem o segredo do app, só aceita no modo local de teste. Em produção recusa tudo: sem a assinatura,
  // qualquer um forjaria mensagem de "cliente" pra qualquer negócio (basta saber o phone_number_id) e gastaria a IA dele
  if (!seg) return maiaLocal()
  if (!cab) return false
  const a = Buffer.from(cab), b = Buffer.from('sha256=' + createHmac('sha256', seg).update(corpo, 'utf8').digest('hex'))
  return a.length === b.length && timingSafeEqual(a, b)
}

// o texto de qualquer tipo de mensagem
function textoDe(m: any) {
  if (m.type === 'text') return m.text?.body || ''
  if (m.type === 'button') return m.button?.text || ''
  if (m.type === 'interactive') return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || ''
  if (m.type === 'reaction') return `(reagiu ${m.reaction?.emoji || ''})`
  if (m.type === 'image') return '(mandou uma foto)' + (m.image?.caption ? ' ' + m.image.caption : '')
  if (m.type === 'video') return '(mandou um vídeo)' + (m.video?.caption ? ' ' + m.video.caption : '')
  if (m.type === 'audio') return '(mandou um áudio)'
  if (m.type === 'document') return '(mandou um arquivo)' + (m.document?.caption ? ' ' + m.document.caption : '')
  if (m.type === 'location') return '(mandou a localização)'
  return `(${m.type || 'mensagem'})`
}

// 03/12 (venda do Samuel, Lotérica do Zart): o cliente respondeu "Essa" em cima da foto do bolão e a Maia não sabia qual era.
// A Meta manda o id da mensagem citada (context.id; na reação, reaction.message_id): junta ao texto o que foi citado
async function textoComCitacao(m: any) {
  const t = textoDe(m)
  const citada = m.context?.id || (m.type === 'reaction' ? m.reaction?.message_id : null)
  if (!citada) return t
  const q = await db.um('msgs', { wamid: String(citada) }).catch(() => null)
  const qt = String(q?.texto || '').trim()
  return qt ? `(respondendo a: ${qt.slice(0, 220)}) ${t}` : t
}

export async function POST(req: Request) {
  const corpo = await req.text()
  if (!assinaturaOk(corpo, req.headers.get('x-hub-signature-256'))) return NextResponse.json({ erro: 'assinatura' }, { status: 401 })
  let b: any = {}
  try { b = JSON.parse(corpo || '{}') } catch { return NextResponse.json({ ok: true, ignorado: 'json' }) }   // nunca 500 pra Meta
  const responder = new Map<string, string>()   // conversa → negócio
  // 07/11 (piloto): áudio e foto do cliente são baixados, guardados e transcritos/descritos depois de responder 200 pra Meta
  const comMidia: { neg: any; m: any; nome: string | null; referral: any }[] = []
  // 27/11: o que é da coexistência (histórico, contatos, eco) é guardado depois do 200 (responde rápido pra Meta)
  const guardar: { neg: any; campo: string; ch: any; waba: string | null }[] = []
  const fixos: { neg: any; v: any }[] = []   // 31/12 (recado-fixo.ts): atendimento desligado com um recado fixo ligado
  for (const entry of b.entry || []) for (const ch of entry.changes || []) {
    const v = ch.value || {}
    const phoneId = v.metadata?.phone_number_id
    if (!phoneId) continue
    const campo = String(ch.field || 'messages')
    const neg = await db.um('negocios', { wa_phone_id: String(phoneId) }).catch(() => null)
    if (!neg || neg.status === 'cancelado') continue
    if (CAMPOS_GUARDADOS.has(campo)) guardar.push({ neg, campo, ch, waba: entry.id ? String(entry.id) : null })
    // o histórico (inclusive a mídia dele, que vem em value.messages) e os contatos param aqui: nunca viram conversa nem resposta
    if (campo === 'history' || campo === 'smb_app_state_sync') continue
    // nenhum outro campo (account_update etc.) entra no atendimento: só o de mensagens e o eco do app
    if (campo !== 'messages' && campo !== 'smb_message_echoes') continue

    for (const s of v.statuses || []) {
      const st = s.status === 'delivered' ? 'entregue' : s.status === 'read' ? 'lido' : s.status === 'failed' ? 'falhou' : s.status === 'sent' ? 'enviado' : s.status
      await db.atualiza('msgs', { wamid: s.id }, { status: st }).catch(() => null)
      // 14/11 (recado.ts): entregue/lido/falhou do recado pra base (sem a tabela, não faz nada)
      await import('@/lib/maia/recado').then(x => x.anotaStatusEnvio(s.id, st)).catch(() => null)
    }

    // 28/11: negócio em configuração (WhatsApp conectado, atendimento desligado pela equipe): o que chega dos clientes só é
    // guardado pra leitura. Nada vira contato, conversa, aviso pro dono, pergunta de venda nem retomada (a Maia chamou o dono
    // da Lotérica por um comprovante de cliente antes de estar pronta)
    if (emConfiguracao(neg)) {
      if (recadoFixo(neg)) fixos.push({ neg, v })
      if (campo === 'messages' && (v.messages || []).length) guardar.push({ neg, campo, ch, waba: entry.id ? String(entry.id) : null })
      continue
    }

    // coexistência: o que o dono respondeu pelo app do celular chega como eco. Fica na conversa e a Maia sai de cena 2 h.
    // 13/11: o dono respondeu direto: a pergunta do cliente sai da pendência dele (humano.ts, ecoDoDono)
    for (const e of v.message_echoes || []) await ecoDoDono(neg, { to: e.to, id: e.id || null, type: e.type || 'texto', texto: textoDe(e) }).catch(() => null)

    for (const m of v.messages || []) {
      // 19/12 (Fachini, Angelita): mensagem apagada pelo cliente chegava como "(revoke)" e a Maia respondia "não consegui entender". Ignora
      if (m.type === 'revoke') continue
      const nome = v.contacts?.find((x: any) => String(x.wa_id) === String(m.from))?.profile?.name || null
      // 06/11: o ctwa_clid (o id do clique no anúncio) vai junto: é com ele que a venda volta pra Meta (lib/maia/conversoes.ts)
      const referral = m.referral ? { source_id: m.referral.source_id, headline: m.referral.headline, ctwa_clid: m.referral.ctwa_clid || null, source_url: m.referral.source_url || null } : null
      // 17/12 (Resolve, Pedro): comprovante do Pix em PDF chegava como "(mandou um arquivo)" e a venda saía sem valor: PDF e
      // imagem mandada como arquivo agora são baixados e lidos como a foto
      if ((m.type === 'audio' || m.type === 'image' || (m.type === 'document' && /pdf|image/.test(String(m.document?.mime_type || '')))) && !(m.id && (await db.um('msgs', { wamid: m.id }).catch(() => null)))) { comMidia.push({ neg, m, nome, referral }); continue }
      const r = await recebeDoCliente(neg, { telefone: m.from, nome, texto: await textoComCitacao(m), wamid: m.id, referral, campos: [...Object.keys(m), ...Object.keys(m.referral || {}).map(k => 'referral.' + k)] }).catch(async (e: any) => { await avisaEquipe('erro na entrada de cliente', String(e?.message || e).slice(0, 160), neg.id); return null })
      if (!r) continue
      if (atendimentoLigado(neg)) { marcaLidaNeg(waDoNegocio(neg)!, m.id).catch(() => null); if (r.responder) responder.set(r.cv.id, neg.id) }
    }
  }

  if (fixos.length) after(async () => { for (const f of fixos) await respondeRecadoFixo(f.neg, f.v).catch((e: any) => console.error('[recado fixo]', e?.message)) })

  if (guardar.length) after(async () => {
    for (const g of guardar) await guardaDaCoexistencia(g.neg, g.campo, g.ch, g.waba).catch(async (e: any) => { await avisaEquipe('erro ao guardar o histórico do WhatsApp', String(e?.message || e).slice(0, 160), g.neg.id) })
  })

  // espera o cliente terminar de mandar e responde só se nada mais chegou e o dono não falou nas últimas 2 h
  if (responder.size || comMidia.length) after(async () => {
    for (const { neg, m, nome, referral } of comMidia) {
      const w = waDoNegocio(neg), id = m.audio?.id || m.image?.id || m.document?.id
      // sem conseguir baixar, segue sem o arquivo: a Maia diz que não conseguiu ouvir/ver (nunca finge)
      const midia = w && id ? await baixaMidiaNeg(w, id).catch(() => null) : null
      const r = await recebeDoCliente(neg, { telefone: m.from, nome, texto: await textoComCitacao(m), wamid: m.id, referral, tipo: m.type, midia, legenda: m.image?.caption || m.document?.caption || null })
        .catch(async (e: any) => { await avisaEquipe('erro na entrada de cliente', String(e?.message || e).slice(0, 160), neg.id); return null })
      if (!r) continue
      if (atendimentoLigado(neg)) { marcaLidaNeg(waDoNegocio(neg)!, m.id).catch(() => null); if (r.responder) responder.set(r.cv.id, neg.id) }
    }
    // 12/11 (custo): 20 s (antes 12). O cliente costuma mandar 2 ou 3 mensagens seguidas: a Maia responde tudo de uma vez
    const ESPERA = +(process.env.MAIA_ESPERA_MS || 20000)
    await espera(ESPERA)
    for (const [id, negocio_id] of responder) {
      const msgs = await db.lista('msgs', { conversa_id: id }, { ordem: 'criado_em', desc: true, limite: 20 })
      const ultCliente = msgs.find(x => x.autor === 'cliente')
      if (ultCliente && Date.now() - Date.parse(ultCliente.criado_em) < ESPERA - 1000) continue
      const ultDono = msgs.find(x => x.autor === 'dono')
      if (ultDono && Date.now() - Date.parse(ultDono.criado_em) < QUIETA_MS) continue
      // 15/12 (Resolve): só UMA chamada responde. A mensagem do cliente grava ultima_msg_em; quem pega a vez marca agora, e a outra
      // chamada que terminou a espera junto já acha a marca nova e sai (antes as duas respondiam e a cliente recebia tudo em dobro)
      const vez = await db.pegaVez('conversas', { id }, 'ultima_msg_em', new Date(Date.now() - (ESPERA - 1000)).toISOString(), { ultima_msg_em: new Date().toISOString() }).catch(() => true)
      if (!vez) continue
      const lidoAte = msgs[0]?.criado_em || new Date(0).toISOString()
      await respondeCliente(id).catch(async (e: any) => { await avisaEquipe('a Maia falhou com um cliente', String(e?.message || e).slice(0, 160), negocio_id) })
      // 15/12 (Resolve, Solange): a pergunta do FGTS chegou enquanto a Maia escrevia a resposta do "Bom dia" e ficou sem resposta (a
      // chamada dela achou a resposta da Maia depois e saiu). Chegou mensagem do cliente durante a resposta: responde ela agora
      const depois = await db.lista('msgs', { conversa_id: id }, { ordem: 'criado_em', desc: true, limite: 30 }).catch(() => [] as any[])
      const ultMaia = depois.find((x: any) => x.autor === 'maia')
      const perdidas = depois.filter((x: any) => x.autor === 'cliente' && String(x.criado_em) > String(lidoAte) && ultMaia && String(x.criado_em) < String(ultMaia.criado_em))
      if (perdidas.length) await respondeCliente(id, { desde: perdidas[perdidas.length - 1].criado_em }).catch(async (e: any) => { await avisaEquipe('a Maia falhou com um cliente', String(e?.message || e).slice(0, 160), negocio_id) })
    }
  })
  return NextResponse.json({ ok: true })
}
