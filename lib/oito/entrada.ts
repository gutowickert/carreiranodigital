// Oito Posts: uma mensagem que chegou no WhatsApp (15/10). Usada pelo webhook (de verdade) e pela simulação (validação do agente).
// Grava a mensagem, guarda a imagem (foto ou logo) no armazenamento, descobre a marca pela mensagem pronta do anúncio/site
// e atualiza a conversa (janela de 24 h, não lidas, SAIR). Quem responde é o agente (agente.ts), depois de uns segundos.
import { RICK } from '@/lib/maia/ligacao-rick'
import crypto from 'node:crypto'
import { oitoDb as db } from './db'
import { conversaDe, baixaMidia, ehSimulado } from './wa'
import { marcaDoTexto } from './agente'

const SAIR = new Set(['sair', 'parar', 'pare', 'stop', 'cancelar', 'descadastrar', 'salir', 'no mas', 'no más'])

// 08/11: números da equipe (não recebem a demonstração; o Guto escreve aqui pra manter a janela dos relatórios aberta).
// MAIA_FONES_EQUIPE (só dígitos, separados por vírgula) + o WhatsApp do perfil do Guto
let equipeCache: { em: number; fones: string[] } | null = null
export async function ehEquipe(tel: string) {
  const so = (x: any) => String(x || '').replace(/\D/g, '')   // 13/11: era /D/g (tirava só a letra D, não os não-dígitos)
  if (!equipeCache || Date.now() - equipeCache.em > 10 * 60e3) {
    const fones = String(process.env.MAIA_FONES_EQUIPE || '').split(',').map(so).filter(Boolean)
    fones.push(RICK.whatsapp)   // 30/11: o Rick recebe os avisos das ligações marcadas pela Maia (lib/maia/ligacao-rick.ts)
    try {
      const { supabaseAdmin } = await import('@/lib/supabase-admin')
      const { data } = await supabaseAdmin.from('usuarios_perfil').select('whatsapp').eq('email', 'guto.wickert@gmail.com').limit(1)
      const w = so(data?.[0]?.whatsapp); if (w) fones.push(w.length <= 11 ? '55' + w : w)
    } catch { /* modo local sem banco: só a variável */ }
    equipeCache = { em: Date.now(), fones }
  }
  const t = so(tel), fim = (x: string) => x.slice(-8)
  return !!t && equipeCache.fones.some(f => f === t || fim(f) === fim(t))
}

export function textoDe(m: any) {
  if (m.type === 'text') return m.text?.body || ''
  if (m.type === 'button') return m.button?.text || m.button?.payload || ''
  if (m.type === 'interactive') return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || ''
  if (m.type === 'reaction') return m.reaction?.emoji ? `(reagiu ${m.reaction.emoji})` : ''
  if (m.type === 'image') return '(mandou uma imagem)' + (m.image?.caption ? ' ' + m.image.caption : '')
  if (m.type === 'document') return '(mandou um arquivo' + (/image\//.test(m.document?.mime_type || '') ? ' de imagem' : '') + ')' + (m.document?.caption ? ' ' + m.document.caption : '')
  if (m.type === 'audio' || m.type === 'voice') return '(mandou um áudio: peça pra escrever, por enquanto não ouvimos áudio)'
  if (m.type === 'video') return '(mandou um vídeo)'
  if (m.type === 'sticker') return '(figurinha)'
  return `(${m.type})`
}

// m: a mensagem no formato da Meta; imagem: {id} da Meta ou {buf, mime} já baixada (simulação; 06/11: pode ser vídeo, na demo da Maia)
export async function recebe(m: any, nome: string | null, arquivo?: { buf: Buffer; mime: string }) {
  // 08/11: o arquivo da simulação pode ser imagem, vídeo ou áudio (só a imagem entra como imagem)
  const imagem = arquivo && /^image\//.test(arquivo.mime) ? arquivo : undefined
  if (await db.um('wa_msgs', { wamid: m.id })) return null   // a Meta repete eventos
  const cv = await conversaDe(m.from, { nome })
  if (ehSimulado(cv.telefone) && !cv.simulado) { await db.atualiza('wa_conversas', { id: cv.id }, { simulado: true }); cv.simulado = true }
  let texto = textoDe(m)
  // imagem (foto ou documento de imagem): guarda e numera; o agente decide se é logo ou foto
  const midiaId = m.image?.id || (/image\//.test(m.document?.mime_type || '') ? m.document.id : null)
  if (imagem || midiaId) {
    try {
      const { buf, mime } = imagem || await baixaMidia(midiaId)
      const ext = /png/.test(mime) ? 'png' : /webp/.test(mime) ? 'webp' : 'jpg'
      const path = await db.sobe(`whats/${cv.telefone}/${crypto.randomUUID().slice(0, 8)}.${ext}`, buf, mime)
      const r = cv.rascunho || {}, midias = [...(r.midias || []), { path, mime, em: new Date().toISOString() }]
      await db.atualiza('wa_conversas', { id: cv.id }, { rascunho: { ...r, midias } }); cv.rascunho = { ...r, midias }
      texto = texto.replace('(mandou uma imagem)', `(mandou a imagem #${midias.length})`).replace(/\(mandou um arquivo de imagem\)/, `(mandou a imagem #${midias.length})`)
    } catch (e: any) { texto += ' [a imagem não pôde ser baixada]' }
  }
  // 28/12 (Guto): PDF (quase sempre comprovante de Pix) também fica guardado, numa lista só dele pra não mudar o número das imagens
  if (m.type === 'document' && m.document?.id && /pdf/i.test(m.document.mime_type || m.document.filename || '')) {
    try {
      const { buf } = await baixaMidia(m.document.id)
      const path = await db.sobe(`whats/${cv.telefone}/${crypto.randomUUID().slice(0, 8)}.pdf`, buf, 'application/pdf')
      const r = cv.rascunho || {}, arquivos = [...(r.arquivos || []), { path, mime: 'application/pdf', nome: String(m.document.filename || '').slice(0, 120), em: new Date().toISOString() }]
      await db.atualiza('wa_conversas', { id: cv.id }, { rascunho: { ...r, arquivos } }); cv.rascunho = { ...r, arquivos }
      texto = texto.replace('(mandou um arquivo)', `(mandou o arquivo PDF #${arquivos.length})`)
    } catch { texto += ' [o PDF não pôde ser baixado]' }
  }
  // 02/11 (Maia): quem chega pelo site da Maia entra no teste grátis dela; nessa fase o áudio é transcrito
  const { pedeMaia, transcreve } = await import('@/lib/maia/demo')
  // 08/11 (Guto): o Oito acabou; o número agora é só da Maia: TODO mundo que escreve cai na demonstração dela
  // (quem já tinha pedido pra sair só volta se pedir a Maia). A equipe (o Guto) nunca: o número dele é o canal dos relatórios
  const equipe = await ehEquipe(cv.telefone)
  if (equipe && (cv.fase === 'maia' || cv.modo === 'ia')) { await db.atualiza('wa_conversas', { id: cv.id }, { fase: 'equipe', modo: 'humano' }); cv.fase = 'equipe'; cv.modo = 'humano' }
  const viraMaia = !equipe && cv.fase !== 'maia' && (pedeMaia(texto) || !cv.optout)
  if (viraMaia) {
    // 06/11: o começo da demonstração (de onde veio: o anúncio de WhatsApp manda referral; e quantas mídias já tinha antes)
    const r = cv.rascunho || {}, maia = { inicio: new Date().toISOString(), origem: m.referral ? 'anuncio' : 'site', anuncio: m.referral?.source_id || null, base: (r.midias || []).length }
    await db.atualiza('wa_conversas', { id: cv.id }, { fase: 'maia', modo: 'ia', optout: false, ia_respostas: 0, rascunho: { ...r, maia } }); cv.fase = 'maia'; cv.modo = 'ia'; cv.optout = false; cv.rascunho = { ...r, maia }
  }
  // 19/12 (Contrata a Maia, carrossel de clique pro WhatsApp): guarda SEMPRE o último referral do anúncio (antes só na 1ª conversa),
  // pra vendedora saber de qual anúncio veio mesmo quando a pessoa já tinha conversado ou apagou o texto pronto
  if (m.referral?.source_id) {
    const rf = m.referral, r0 = cv.rascunho || {}
    const referral = { source_id: String(rf.source_id), source_type: rf.source_type || null, source_url: rf.source_url || null, headline: rf.headline ? String(rf.headline).slice(0, 200) : null, body: rf.body ? String(rf.body).slice(0, 300) : null, ctwa_clid: rf.ctwa_clid || null, em: new Date().toISOString() }
    await db.atualiza('wa_conversas', { id: cv.id }, { rascunho: { ...r0, referral } }).catch(() => null); cv.rascunho = { ...r0, referral }
  }
  const ehMaia = cv.fase === 'maia'
  // 06/11 (Maia): na demonstração o vídeo curto também é guardado (vira o anúncio em vídeo da amostra)
  if (ehMaia && m.type === 'video' && (m.video?.id || arquivo)) {
    try {
      const { buf, mime } = arquivo && /^video\//.test(arquivo.mime) ? arquivo : await baixaMidia(m.video.id)
      const ext = /quicktime/.test(mime) ? 'mov' : /3gpp/.test(mime) ? '3gp' : 'mp4'
      const path = await db.sobe(`whats/${cv.telefone}/${crypto.randomUUID().slice(0, 8)}.${ext}`, buf, mime)
      const r = cv.rascunho || {}, midias = [...(r.midias || []), { path, mime, em: new Date().toISOString() }]
      await db.atualiza('wa_conversas', { id: cv.id }, { rascunho: { ...r, midias } }); cv.rascunho = { ...r, midias }
      texto = texto.replace('(mandou um vídeo)', `(mandou o vídeo #${midias.length})`)
    } catch (e: any) { texto += ' [o vídeo não pôde ser baixado]' }
  }
  // 08/11: na simulação o áudio já vem junto (arquivo); no WhatsApp de verdade, pelo id da Meta
  const audioSim = arquivo && /^audio\//.test(arquivo.mime) ? arquivo : undefined
  if (ehMaia && (m.type === 'audio' || m.type === 'voice') && (m.audio?.id || audioSim)) {
    try { const { buf, mime } = audioSim || await baixaMidia(m.audio.id); const t = await transcreve(buf, mime); if (t) texto = '(áudio) ' + t } catch {}
  }
  await db.insere('wa_msgs', { conversa_id: cv.id, autor: 'cliente', tipo: m.type, texto, wamid: m.id, status: 'recebido' }).catch(() => null)
  const agora = new Date(), sair = SAIR.has(texto.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''))
  const marca = !cv.marca && !ehMaia ? marcaDoTexto(texto) : null
  await db.atualiza('wa_conversas', { id: cv.id }, {
    ultima_msg: texto.slice(0, 200), ultima_msg_em: agora.toISOString(), atualizado_em: agora.toISOString(), janela_ate: new Date(agora.getTime() + 24 * 3600e3).toISOString(),
    nao_lidas: (cv.nao_lidas || 0) + 1, proximo_followup_em: null, ...(nome && !cv.nome ? { nome } : {}), ...(marca ? { marca } : {}), ...(sair ? { optout: true, modo: 'encerrada' } : {}),
  })
  await db.evento('wa_recebida', { cliente_id: cv.cliente_id || null, marca: cv.marca || marca || null, detalhe: { conversa: cv.id, simulado: !!cv.simulado } })
  return { cv, texto, sair, responder: !sair && !equipe && cv.modo === 'ia' }
}
