// Disparo da condição especial da Maia pras lotéricas (21/12/2026): R$ 697/mês (30% sobre 997), sem ativação, sem fidelidade.
// Sai pelo WhatsApp da Maia (conta do Oito, 51 99376-7137) com o vídeo "Maia trabalhando na lotérica" no cabeçalho.
// Lista: lib/maia/disparo-loterica-697-ids.json { geral: 72 donos que falaram com a Maia, reuniao: 16 que tiveram reunião com o Rick }; mandar grupo: 'geral' | 'reuniao'.
// Senha da equipe (x-senha). POST {acao}:
//   status            → situação do modelo na Meta
//   modelo            → pede o modelo (MARKETING, pt_BR, vídeo + 3 botões); se já existe, só mostra
//   teste             → 1 mensagem pro Guto (MAIA_GUTO_WHATS ou perfil)
//   enviar {limite}   → os próximos (padrão 30) que ainda não estão 'enviado'; para no 131042 ou em 5 falhas
//   falhas            → confere as recusas que chegaram pelo webhook (wa-falha) e corrige o status no lead
// Cada lead ganha qualificacao.disparo_condicao = { em, wamid, status, erro }. A conversa fica na fase 'maia' com o lead ligado:
// o clique no botão volta como mensagem normal e cai no funil das lotéricas. Conversa com o time (modo 'humano') fica com o time.
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { equipeOk, naoAutorizado } from '@/lib/maia/acesso'
import IDS from '@/lib/maia/disparo-loterica-697-ids.json'

export const maxDuration = 300
const GRAPH = 'https://graph.facebook.com/v25.0'
const TOKEN = () => process.env.OITO_WA_TOKEN || process.env.WA_OFICIAL_TOKEN || ''
const PHONE = () => process.env.OITO_WA_PHONE_ID || ''
const WABA = () => process.env.OITO_WA_WABA_ID || ''
const VIDEO_PATH = '/maia/disparo/maia-loterica-697.mp4'
const VIDEO_TXT = 'No vídeo, eu trabalhando numa lotérica de verdade: respondo o cliente na hora, até de madrugada, mostro os bolões, peço nome e CPF, mando o Pix e passo o comprovante pra equipe. Também faço os stories do dia e o anúncio da loja.\n'
const OFERTA = '30% de desconto, de R$ 997 por R$ 697 por mês, sem taxa de ativação e sem fidelidade. Você paga o primeiro mês e a ativação é online.'
const LISTAS = IDS as unknown as { geral: string[]; reuniao: string[] }
// 21/12: cada grupo com o seu modelo; o das 16 reuniões fala da conversa com o Rick
const GRUPOS: Record<string, { modelo: string; corpo: string; ids: string[] }> = {
  geral: { modelo: 'maia_loterica_condicao', ids: LISTAS.geral, corpo: 'Oi, {{1}}! Aqui é a Maia, da escola Carreira no Digital. Você conversou comigo sobre ter uma IA no WhatsApp da sua lotérica.\n' + VIDEO_TXT + 'Pra donos de lotérica que já falaram comigo, separei uma condição especial: ' + OFERTA },
  reuniao: { modelo: 'maia_loterica_condicao_reuniao', ids: LISTAS.reuniao, corpo: 'Oi, {{1}}! Aqui é a Maia, da escola Carreira no Digital. Você conversou com o Rick, da nossa equipe, sobre ter uma IA no WhatsApp da sua lotérica.\n' + VIDEO_TXT + 'Como você já viu de perto como eu funciono, separei uma condição especial pra você: ' + OFERTA },
}
const BOTOES = ['Quero começar', 'Tenho uma dúvida', 'Agora não']
const textoEnviado = (CORPO: string, nome: string) => `(vídeo: a Maia trabalhando na lotérica)\n${CORPO.replace('{{1}}', nome)}\n\n${BOTOES.map(b => `[${b}]`).join('  ')}`
const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
const agora = () => new Date().toISOString()
const ok = (d: any) => Response.json(d)

async function graph(caminho: string, opts: any = {}) {
  const r = await fetch(GRAPH + caminho, { ...opts, headers: { Authorization: 'Bearer ' + TOKEN(), ...(typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } })
  const j: any = await r.json().catch(() => ({}))
  return { ok: r.ok, j, erro: r.ok ? null : `${j?.error?.code || r.status} ${j?.error?.error_user_msg || j?.error?.message || ''}`.trim(), codigo: j?.error?.code }
}
async function statusDoModelo(NOME_MODELO: string) {
  const r = await graph(`/${WABA()}/message_templates?name=${NOME_MODELO}&fields=name,status,category,rejected_reason,language`)
  if (!r.ok) return { ok: false, erro: r.erro }
  const m = (r.j.data || []).find((x: any) => x.name === NOME_MODELO)
  return { ok: true, existe: !!m, status: m?.status || null, categoria: m?.category || null, motivo: m?.rejected_reason || null }
}
async function video(req: Request) {
  const r = await fetch(new URL(VIDEO_PATH, req.url))
  if (!r.ok) throw new Error('vídeo não encontrado: ' + r.status)
  return Buffer.from(await r.arrayBuffer())
}

// o primeiro nome (ou o nome da lotérica, ou "tudo bem")
const ESTRANHO = /^(meu|minha|numero|número|err|erro|loteria|loterica|lotérica|lotericas|deus|pastor|pr|dr|dra|sr|sra|oi|ola|olá|bom|boa|whats|whatsapp|null|undefined|teste|cliente|dono|dona|s|ml)$/i
const TITULO = /^(pastor|pr|dr|dra|sr|sra|seu|dona|irmão|irmao)$/i
const capit = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
function primeiroNome(nome: any, loterica: any) {
  const bruto = String(nome || '')
  if (!/@|\d/.test(bruto)) {
    const palavras = bruto.normalize('NFC').replace(/[ㅤᅟᅠ​-‍⠀]/g, '').replace(/[^\p{L}\s'-]/gu, ' ').split(/\s+/).filter(Boolean)
    while (palavras.length > 1 && TITULO.test(palavras[0])) palavras.shift()
    const p = (palavras[0] || '').replace(/^['-]+|['-]+$/g, '')
    const curtoMaiusculo = p.length <= 2 && p === p.toUpperCase()
    if (p.length >= 2 && !curtoMaiusculo && !ESTRANHO.test(p)) return capit(p)
  }
  const lot = String(loterica || '').replace(/\s+/g, ' ').trim()
  if (lot && lot.length <= 40 && !/\d{5,}|@/.test(lot)) return lot
  return 'tudo bem'
}

async function sobeMidia(buf: Buffer) {
  const fd = new FormData()
  fd.append('messaging_product', 'whatsapp'); fd.append('type', 'video/mp4')
  fd.append('file', new Blob([new Uint8Array(buf)], { type: 'video/mp4' }), 'maia-loterica.mp4')
  const r = await graph(`/${PHONE()}/media`, { method: 'POST', body: fd })
  if (!r.ok || !r.j.id) throw new Error('não subiu o vídeo: ' + r.erro)
  return r.j.id as string
}
async function manda(NOME_MODELO: string, mediaId: string, tel: string, nome: string) {
  const corpo = { messaging_product: 'whatsapp', to: tel, type: 'template', template: { name: NOME_MODELO, language: { code: 'pt_BR' }, components: [
    { type: 'header', parameters: [{ type: 'video', video: { id: mediaId } }] },
    { type: 'body', parameters: [{ type: 'text', text: nome }] },
  ] } }
  const r = await graph(`/${PHONE()}/messages`, { method: 'POST', body: JSON.stringify(corpo) })
  return r.ok ? { ok: true, wamid: r.j?.messages?.[0]?.id as string } : { ok: false, erro: r.erro, codigo: r.codigo }
}
async function falhasDe(wamids: string[], desde: string) {
  const { data } = await sb.from('webhook_logs').select('recebido_em,payload').eq('origem', 'wa-falha').gte('recebido_em', desde).limit(2000)
  return (data || []).filter((w: any) => wamids.includes(w.payload?.wamid)).map((w: any) => ({ wamid: w.payload.wamid, codigo: w.payload.codigo, erro: w.payload.erro }))
}
async function whatsGuto() {
  if (process.env.MAIA_GUTO_WHATS) return process.env.MAIA_GUTO_WHATS.replace(/\D/g, '')
  const { data } = await sb.from('usuarios_perfil').select('whatsapp').eq('email', 'guto.wickert@gmail.com').limit(1)
  const d = String(data?.[0]?.whatsapp || '').replace(/\D/g, '')
  return d ? (d.length <= 11 ? '55' + d : d) : null
}

export async function POST(req: Request) {
  if (!equipeOk(req)) return naoAutorizado()
  if (!TOKEN() || !PHONE() || !WABA()) return ok({ erro: 'faltam as chaves do WhatsApp da Maia (OITO_WA_*)' })
  const b: any = await req.json().catch(() => ({}))
  const G = GRUPOS[b.grupo || 'geral']
  if (!G) return ok({ erro: 'grupo desconhecido' })
  const NOME_MODELO = G.modelo, CORPO = G.corpo
  try {
    if (b.acao === 'status') return ok(await statusDoModelo(NOME_MODELO))

    if (b.acao === 'modelo') {
      const antes = await statusDoModelo(NOME_MODELO)
      if (!antes.ok || antes.existe) return ok({ etapa: antes.existe ? 'já existia' : 'consultar', ...antes })
      const a = await graph('/app?fields=id')
      const app = process.env.MAIA_META_APP_ID_UPLOAD || (a.ok ? a.j.id : '')
      if (!app) return ok({ etapa: 'achar o app', erro: a.erro })
      const buf = await video(req)
      const ses = await graph(`/${app}/uploads?file_name=maia-loterica.mp4&file_length=${buf.length}&file_type=video/mp4`, { method: 'POST' })
      if (!ses.ok || !ses.j.id) return ok({ etapa: 'abrir upload', erro: ses.erro })
      const up = await fetch(`${GRAPH}/${ses.j.id}`, { method: 'POST', headers: { Authorization: 'OAuth ' + TOKEN(), file_offset: '0' }, body: new Uint8Array(buf) })
      const uj: any = await up.json().catch(() => ({}))
      if (!up.ok || !uj.h) return ok({ etapa: 'enviar vídeo', erro: `${uj?.error?.code || up.status} ${uj?.error?.message || ''}` })
      const modelo = { name: NOME_MODELO, category: 'MARKETING', language: 'pt_BR', components: [
        { type: 'HEADER', format: 'VIDEO', example: { header_handle: [uj.h] } },
        { type: 'BODY', text: CORPO, example: { body_text: [['Carlos']] } },
        { type: 'BUTTONS', buttons: BOTOES.map(text => ({ type: 'QUICK_REPLY', text })) },
      ] }
      const r = await graph(`/${WABA()}/message_templates`, { method: 'POST', body: JSON.stringify(modelo) })
      return ok(r.ok ? { etapa: 'pedido', id: r.j.id, status: r.j.status, categoria: r.j.category } : { etapa: 'criar modelo', erro: r.erro, detalhe: r.j?.error?.error_data || null })
    }

    if (b.acao === 'teste' || b.acao === 'enviar') {
      const st = await statusDoModelo(NOME_MODELO)
      if (st.status !== 'APPROVED') return ok({ parou: `modelo ${st.existe ? st.status : 'não criado'}`, motivo: st.motivo || null })
      const mediaId = await sobeMidia(await video(req))
      if (b.acao === 'teste') {
        const guto = await whatsGuto()
        if (!guto) return ok({ parou: 'sem WhatsApp do Guto' })
        const r = await manda(NOME_MODELO, mediaId, guto, 'Guto')
        return ok({ teste: r.ok ? 'aceito' : 'erro', erro: r.erro || null, wamid: r.wamid || null, final: guto.slice(-4) })
      }
      const limite = Math.min(Number(b.limite) || 30, 60)
      const res: any = { enviados: 0, ja_tinha: 0, optout: 0, falhou: 0, parou: null, faltam: 0 }
      const ids = G.ids
      for (const id of ids) {
        const { data: lead } = await sb.from('leads').select('id,nome,whatsapp,qualificacao').eq('id', id).single()
        if (!lead?.whatsapp) continue
        const q = lead.qualificacao || {}
        if (q.disparo_condicao?.status === 'enviado') { res.ja_tinha++; continue }
        if (res.enviados + res.falhou >= limite) { res.faltam++; continue }
        const tel = String(lead.whatsapp).replace(/\D/g, '')
        const { data: cvs } = await sb.from('oito_wa_conversas').select('*').like('telefone', '%' + tel.slice(-8))
        if ((cvs || []).some((c: any) => c.optout)) { res.optout++; continue }
        const nome = primeiroNome(lead.nome, q.maia_qualif?.negocio)
        const r = await manda(NOME_MODELO, mediaId, tel, nome)
        const reg = { em: agora(), wamid: r.wamid || null, status: r.ok ? 'enviado' : 'falhou', ...(r.ok ? {} : { erro: String(r.erro).slice(0, 200) }), modelo: NOME_MODELO, nome_usado: nome }
        await sb.from('leads').update({ qualificacao: { ...q, disparo_condicao: reg } }).eq('id', lead.id)
        if (!r.ok) {
          res.falhou++
          if (r.codigo === 131042 || res.falhou >= 5) { res.parou = r.codigo === 131042 ? '131042 pagamento' : '5 falhas'; break }
          await espera(1000); continue
        }
        res.enviados++
        let cv = (cvs || []).find((c: any) => c.rascunho?.maia?.lead_id === lead.id) || (cvs || [])[0]
        const texto = textoEnviado(CORPO, nome)
        if (!cv) {
          const { data: novo } = await sb.from('oito_wa_conversas').insert({ telefone: tel, nome: lead.nome || null, fase: 'maia', modo: 'ia', ia_respostas: 0, rascunho: { maia: { lead_id: lead.id, venda: true, disparo_condicao: reg.em } } }).select().single()
          cv = novo
        } else {
          const r0 = cv.rascunho || {}
          const muda: any = { rascunho: { ...r0, maia: { ...(r0.maia || {}), lead_id: lead.id, venda: true, disparo_condicao: reg.em } } }
          if (cv.modo !== 'humano') Object.assign(muda, { fase: 'maia', modo: 'ia' })
          await sb.from('oito_wa_conversas').update(muda).eq('id', cv.id)
        }
        if (cv) {
          await sb.from('oito_wa_msgs').insert({ conversa_id: cv.id, autor: 'sistema', tipo: 'modelo', texto, wamid: r.wamid || null, status: 'enviado' })
          await sb.from('oito_wa_conversas').update({ ultima_msg: texto.slice(0, 200), ultima_msg_em: agora(), atualizado_em: agora() }).eq('id', cv.id)
        }
        await espera(1000)
      }
      return ok(res)
    }

    if (b.acao === 'falhas') {
      const ids = G.ids
      const { data: leads } = await sb.from('leads').select('id,nome,qualificacao').in('id', ids)
      const env = (leads || []).filter((l: any) => l.qualificacao?.disparo_condicao?.wamid)
      const desde = env.map((l: any) => l.qualificacao.disparo_condicao.em).sort()[0] || agora()
      const f = await falhasDe(env.map((l: any) => l.qualificacao.disparo_condicao.wamid), desde)
      for (const x of f) {
        const l: any = env.find((y: any) => y.qualificacao.disparo_condicao.wamid === x.wamid)
        if (!l || l.qualificacao.disparo_condicao.status === 'falhou') continue
        await sb.from('leads').update({ qualificacao: { ...l.qualificacao, disparo_condicao: { ...l.qualificacao.disparo_condicao, status: 'falhou', erro: String(x.erro || x.codigo).slice(0, 200) } } }).eq('id', l.id)
      }
      const cont: any = {}
      for (const l of leads || []) { const s = l.qualificacao?.disparo_condicao?.status || 'não enviado'; cont[s] = (cont[s] || 0) + 1 }
      return ok({ recusas_webhook: f.length, codigos: [...new Set(f.map(x => x.codigo))], situacao: cont })
    }
    return ok({ erro: 'acao desconhecida' })
  } catch (e: any) {
    return ok({ erro: String(e?.message || e).slice(0, 300) })
  }
}
