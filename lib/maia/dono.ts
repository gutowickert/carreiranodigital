// Maia: a conversa com o DONO do negócio, no WhatsApp da Maia (03/11).
// O dono manda fotos e vídeos curtos, aprova com 👍, pergunta os números, conta as vendas ("fechei com a Ana, 180").
// Ela responde na hora (isso é conversa, não passa pela equipe). O que ela GERA (anúncios, vídeos, relatório) vai pra equipe antes.
import crypto from 'node:crypto'
import { maiaDb as db, maiaLocal } from './db'
import { comFerramentas, emJson, JEITO, type Ferramenta } from './ia'
import { soltaFilaDoDono, conversaDoDono, conversa, mandaTexto, mandaRespostaCliente, avisaEquipe } from './canal'
import { donoAprova, donoAjuste, pecaDaMensagem } from './aprovacao'
import { geraAnuncios } from './pecas'
import { achaLead, novoLead, ganhou, perdeu, mudaEtapa, agendaFollowup, numeros, dataCombinada, type Etapa } from './funil'
import { baixaMidia } from '@/lib/oito/wa'
import { descreveTom, tomDoNegocio } from './tom'
import { diasDoNegocio } from './horario'
import { iaDoDia, avisaUmaVez } from './limites'
import { lotericaDo } from './ramo'
// 07/11: os períodos moram junto com o painel do dono (o painel e a ferramenta "numeros" contam igual)
// 23/11 (teste do Instagram da escola): post da agenda social não tem gancho nem título de anúncio, só a legenda. A Maia via
// "undefined" e dizia ao dono que o "anúncio veio sem título nem gancho", e mandava refazer. Agora cada peça diz o que é.
export function descrevePeca(p: any) {
  const ehPost = /^(Post |Carrossel)/.test(String(p?.titulo || '')) || (p?.tipo === 'post' && !p?.gancho)
  if (ehPost) return `POST pro Instagram/Facebook, legenda: "${String(p?.texto || '').replace(/\s+/g, ' ').slice(0, 90)}"`
  return `ANÚNCIO "${p?.gancho || p?.titulo || String(p?.texto || '').slice(0, 60)}"`
}
import { hojeBR, periodo, linkPainel, garanteLinkFixo, VALIDADE_DIAS } from './painel-dono'

const MAX_IA_DIA = 120
// 16/12 (Fachini: a Natália, advogada, ouviu "bolões, stories, Pix"): as regras e ferramentas da lotérica só pra lotérica.
// Mesma regra de boloes.ts vendeBolao: o ramo decide; sem ramo, pelo nicho/cadastro, como antes
const semAcD = (t: any) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const ehLoterica = (neg: any) => { const l = lotericaDo(neg); return l !== null ? l : /loter/.test(semAcD(neg?.nicho)) || /bolao|boloes/.test(semAcD(JSON.stringify(neg?.contexto || {}))) }
const FERR_LOTERICA = new Set(['refazer_stories', 'bolao_esgotado', 'corrigir_bolao', 'conferir_envios'])
const ehJoinha = (t: string) => /^\s*(👍|👍🏻|👍🏼|👍🏽|👍🏾|👍🏿|ok|aprovado|aprovo|aprova|pode subir|pode|show|top|perfeito|manda ver|bora)\s*[!.]*\s*$/i.test(t)
// 07/11: o dono pediu o painel (o link vai mesmo que a IA esqueça de chamar a ferramenta)
const pedePainel = (t: string) => /\b(meu painel|o painel|painel|dashboard|link (do|dos) (painel|resultados?|n[uú]meros))\b/i.test(t || '')

// o que a Maia viu numa foto (pra escolher a certa na hora de criar o anúncio)
export async function descreveFoto(buf: Buffer, mime: string, neg: any) {
  try {
    const r = await emJson<{ descricao: string }>('Tu descreves fotos de pequenos negócios pra uma redatora de anúncios. Objetivo, em português, até 25 palavras: o que aparece, a qualidade da foto (nítida, escura, tremida) e se serve pra anúncio.',
      `Foto do negócio ${neg.nome} (${neg.nicho || ''}).${/tatua|tattoo|tatoo/.test(String(neg.nicho || '').toLowerCase()) ? ' Se for uma tatuagem, começa pelo ESTILO (lettering, fineline, realismo, sombreado, blackwork, colorida, old school, fechamento, cobertura), o tema (flor, nome, frase, animal...) e o lugar do corpo. Se aparecer nudez, escreve "mostra nudez".' : ''} Devolve {"descricao":"..."}`, [{ b64: buf.toString('base64'), mime: /png/.test(mime) ? 'image/png' : 'image/jpeg' }], { uso: { tipo: 'peca_foto', negocio_id: neg?.id || null } })   // 13/11: custo por peça (custo.ts)
    return r.descricao
  } catch { return null }
}

// 08/11 (teste completo, 8f): o que se ouve no vídeo do dono (a Vercel não tem ffmpeg; o Deepgram aceita o mp4 direto)
export async function falaDoVideo(buf: Buffer, mime: string) {
  if (maiaLocal() && process.env.MAIA_LOCAL_DEEPGRAM !== '1') return 'vídeo (a fala não foi ouvida no modo de teste)'
  try {
    const { transcreve } = await import('./demo')
    const t = (await transcreve(buf, mime || 'video/mp4')).trim()
    return t ? `vídeo com fala: "${t.slice(0, 400)}"` : 'vídeo sem fala'
  } catch { return 'vídeo' }
}

// a oficina tirou 3 quadros do vídeo (começo, meio, fim): a IA descreve e junta com a fala. Sem quadros, marca e segue
export async function descreveVideo(midia_id: string, quadros_b64: string[], duracao: number | null) {
  const m = await db.um('midias', { id: midia_id })
  if (!m) return { erro: 'mídia não existe' }
  const neg = await db.um('negocios', { id: m.negocio_id })
  const fala = String(m.descricao || '').replace(/\s*\(Quadros: descrevendo\)\s*$/, '')
  let quadros = 'não deu pra ver'
  if (quadros_b64.length) {
    try {
      const r = await emJson<{ descricao: string }>('Tu descreves vídeos curtos de pequenos negócios pra uma redatora de anúncios. Recebes 3 quadros (começo, meio e fim) do mesmo vídeo. Objetivo, em português, até 35 palavras: o que aparece, o que acontece, a qualidade (nítido, escuro, tremido) e se serve pra anúncio. Só o que se vê: não inventa produto, sabor nem preço.',
        `Vídeo do negócio ${neg?.nome || ''} (${neg?.nicho || ''}). Devolve {"descricao":"..."}`, quadros_b64.map(b64 => ({ b64, mime: 'image/jpeg' })), { uso: { tipo: 'peca_foto', negocio_id: m.negocio_id } })   // 13/11: custo por peça (custo.ts)
      quadros = String(r?.descricao || '').trim().replace(/[.\s]+$/, '') || quadros
    } catch { /* fica "não deu pra ver" */ }
  }
  const descricao = `${duracao ? 'Vídeo de ' + Math.round(duracao) + ' s' : 'Vídeo'}. Quadros: ${quadros}. ${fala && !/^vídeo$/i.test(fala) ? fala.charAt(0).toUpperCase() + fala.slice(1) : ''}`.trim()
  await db.atualiza('midias', { id: m.id }, { descricao: descricao.slice(0, 900), ...(duracao ? { duracao: Math.round(duracao * 10) / 10 } : {}) })
  return { ok: true, descricao }
}

// 10/12 (Zart, Amanda): a equipe escreve em pedaços ("o de 15 da Virada" / "não ofereça mais" / foto / "coloca esse no lugar").
// As mensagens dos últimos 15 min (sem a última, que é a que chegou agora) vão junto pra ler os bolões.
async function conversaRecente(conversa_id: string) {
  const desde = new Date(Date.now() - 15 * 60e3).toISOString()
  const ms = (await db.lista('msgs', { conversa_id }, { ordem: 'criado_em', desc: true, limite: 9 }).catch(() => [] as any[]))
    .filter((x: any) => x.criado_em >= desde).slice(1).reverse()
  return ms.map((x: any) => `${x.autor === 'dono' ? 'EQUIPE' : 'MAIA'}: ${String(x.texto || '').slice(0, 300)}`).join('\n')
}

// 10/12: o que a Maia está oferecendo de verdade agora (pra responder "tu ainda oferece o de 29?" pela lista, não de memória)
async function bolosAVenda(neg: any) {
  const B = await import('./boloes')
  if (!B.vendeBolao(neg)) return ''
  const hoje = await B.boloesDeHoje(neg).catch(() => null), v = await B.boloesVirada(neg).catch(() => [] as any[])
  const nomes = (bs: any[]) => [...new Set(bs.map(B.nomeCurto))].join('; ') || 'nenhum'
  return `BOLÕES QUE ESTOU OFERECENDO AGORA: de hoje: ${nomes((hoje?.itens || []).filter((b: any) => !b.esgotado))}. Da Virada: ${nomes(v.filter((b: any) => !b.esgotado))}. Esgotados (não ofereço): ${nomes([...(hoje?.itens || []), ...v].filter((b: any) => b.esgotado))}.\n`
}

// uma mensagem que chegou do dono. m = a mensagem no formato da Meta; midia = já baixada (simulação) ou baixa da Meta
export async function recebeDoDono(neg: any, m: any, nome: string | null, midia?: { buf: Buffer; mime: string }) {
  if (m.id && (await db.um('msgs', { wamid: m.id }))) return null   // a Meta repete eventos
  // 01/12: quem escreveu é da equipe (não o dono): a mensagem e a resposta ficam na conversa dela (antes iam pra do dono e a
  // resposta da Maia chegava no celular do dono)
  const deQuem = m.from ? (await import('./canal')).foneDono(m.from) : ''
  const cv = deQuem && neg.dono_whatsapp && deQuem !== (await import('./canal')).foneDono(neg.dono_whatsapp) ? await conversa(neg.id, 'dono', deQuem, { nome }) : await conversaDoDono(neg)
  let texto = m.type === 'text' ? m.text?.body || '' : m.type === 'reaction' ? `(reagiu ${m.reaction?.emoji || ''})` : m.type === 'button' ? m.button?.text || '' : m.type === 'interactive' ? m.interactive?.button_reply?.title || '' : ''
  let midia_id: string | null = null
  let fotoBolao: { b64: string; mime: string } | null = null, fotoCaminho: string | null = null   // 28/11 (boloes.ts): a arte dos bolões do dia, pra ler os números
  // 14/11 (recado.ts): a lista de contatos pra base (planilha .csv, cartão .vcf ou contatos compartilhados): importa sem IA
  const { ehListaDoDono } = await import('./recado')
  const lista = ehListaDoDono(m)
  if (lista) texto = m.type === 'contacts' ? `(mandou ${(m.contacts || []).length} contato(s))` : `(mandou a lista ${m.document?.filename || 'de contatos'})`
  const idMeta = m.image?.id || m.video?.id || m.audio?.id || (/image\/|video\//.test(m.document?.mime_type || '') ? m.document.id : null)
  if ((midia || idMeta) && !lista) {
    try {
      const { buf, mime } = midia || await baixaMidia(idMeta)
      if (/audio/.test(mime)) {
        const { transcreve } = await import('./demo')
        texto = '(áudio) ' + ((await transcreve(buf, mime)) || '[não deu pra entender o áudio]')
      } else {
        const tipo = /video/.test(mime) ? 'video' : 'foto'
        const ext = tipo === 'video' ? 'mp4' : /png/.test(mime) ? 'png' : 'jpg'
        const caminho = await db.sobe(`${neg.id}/midias/${crypto.randomUUID().slice(0, 8)}.${ext}`, buf, mime)
        const legenda = m.image?.caption || m.video?.caption || m.document?.caption || null
        // 08/11 (teste completo, 8f): vídeo também ganha descrição: a fala (Deepgram, aqui mesmo) e depois os quadros (a oficina
        // tira 3 quadros com o ffmpeg e o sistema descreve: descreveVideo)
        const descricao = tipo === 'foto' ? await descreveFoto(buf, mime, neg) : await falaDoVideo(buf, mime)
        if (tipo === 'foto') { fotoBolao = { b64: buf.toString('base64'), mime: /png/.test(mime) ? 'image/png' : 'image/jpeg' }; fotoCaminho = caminho }   // 28/11: o caminho vai junto: a foto entra no story do bolão
        const md = await db.insere('midias', { negocio_id: neg.id, tipo, path: caminho, mime, legenda, descricao })
        midia_id = md.id
        // 13/11 (material.ts): a pauta de captação aberta anota o que chegou e fecha quando não falta mais nada
        await db.evento('material_chegou', neg.id, { midia_id: md.id, tipo, por: 'dono_whatsapp' })
        await import('./material').then(x => x.confereChegada(neg)).catch(() => null)
        texto = `(mandou ${tipo === 'video' ? 'um vídeo' : 'uma foto'}${descricao ? ': ' + descricao : ''})${legenda ? ' ' + legenda : ''}`
      }
    } catch (e: any) { texto += ' [a mídia não pôde ser baixada: ' + String(e?.message || '').slice(0, 80) + ']' }
  }
  await db.insere('msgs', { conversa_id: cv.id, negocio_id: neg.id, autor: 'dono', tipo: m.type || 'texto', texto, midia_id, wamid: m.id || null, status: 'recebido' }).catch(() => null)
  await db.atualiza('conversas', { id: cv.id }, { ultima_msg: texto.slice(0, 200), ultima_msg_em: new Date().toISOString(), janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString(), nao_lidas: (cv.nao_lidas || 0) + 1, ...(nome && !cv.nome ? { nome } : {}) })

  // 30/11 (pedido-boloes.ts): quem mandou a lista dos bolões não precisa mais receber o pedido que estava na fila
  const ehListaAgora = await import('./boloes').then(B => B.ehListaDeBoloes(neg, texto) || (!!fotoBolao && B.ehListaDeBoloes(neg, (m.image?.caption || m.document?.caption || '') + ' bolão ' + texto))).catch(() => false)
  // 30/11: quem escreveu é alguém da EQUIPE (não o dono): a conversa dela no número da Maia também abre a janela de 24 h e recebe
  // o que estava na fila dela (o pedido dos bolões, a pauta da semana). Antes só a conversa do dono abria.
  {
    const { foneDono } = await import('./canal')
    const de = m.from ? foneDono(m.from) : null
    if (de && neg.dono_whatsapp && de !== foneDono(neg.dono_whatsapp)) {
      const cvEq = await conversa(neg.id, 'dono', de, { nome }).catch(() => null)
      if (cvEq && cvEq.id !== cv.id) {
        const janela = new Date(Date.now() + 24 * 3600e3).toISOString()
        await db.atualiza('conversas', { id: cvEq.id }, { janela_ate: janela, ...(nome && !cvEq.nome ? { nome } : {}) }).catch(() => null)
        if (ehListaAgora) await import('./pedido-boloes').then(P => P.descartaPedidoNaFila(neg, cvEq.id)).catch(() => null)
        await soltaFilaDoDono({ ...cvEq, janela_ate: janela }).catch(() => 0)
      }
    }
  }
  if (ehListaAgora) await import('./pedido-boloes').then(P => P.descartaPedidoNaFila(neg, cv.id)).catch(() => null)
  // 05/11: a janela de 24 h abriu: entrega o que estava esperando na fila (fora da janela só sai modelo aprovado)
  await soltaFilaDoDono({ ...cv, janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString() }).catch(() => 0)

  // 11/12 (premio-video.ts): o vídeo do prêmio da vez que a lotérica gravou com o roteiro. Vem ANTES da leitura dos bolões: a fala
  // transcrita ("tem bolão da Timemania...") parecia uma lista de bolões
  if (midia_id && !lista) {
    const mdv = await db.um('midias', { id: midia_id }).catch(() => null)
    if (mdv?.tipo === 'video') {
      const r = await import('./premio-video').then(P => P.videoDaLoja(neg, { ...cv, janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString() }, mdv as any)).catch(() => null)
      if (r) return { cv, texto, responder: false, premio_video: r }
    }
  }
  if (lista) {
    const { importaListaDoDono } = await import('./recado')
    const r = await importaListaDoDono(neg, m, midia).catch((e: any) => ({ ok: false, resposta: 'Não consegui ler essa lista agora (' + String(e?.message || e).slice(0, 100) + '). Tenta mandar de novo em .csv, ou sobe pelo teu painel.' }))
    await mandaTexto({ ...cv, janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString() }, r.resposta)
    return { cv, texto, responder: false, lista: r }
  }
  // 28/11 (boloes.ts): a lista (ou a arte) dos bolões do dia que a equipe da lotérica manda de manhã, ou "esgotou o de X".
  // Lê, grava e confirma pra quem mandou (dono ou alguém da equipe), sem passar pela IA do dono. Vira também o story do dia.
  if (m.type !== 'reaction' && m.type !== 'interactive' && m.type !== 'button') {
    const B = await import('./boloes')
    const legendaFoto = m.image?.caption || m.document?.caption || ''
    if (B.ehListaDeBoloes(neg, texto) || (fotoBolao && B.ehListaDeBoloes(neg, legendaFoto + ' bolão ' + texto))) {
      // 10/12: a conversa dos últimos 15 min vai junto ("o de 15 da Virada" numa mensagem, "esgotou" na outra; "coloca esse no lugar" antes da foto)
      const contexto = await conversaRecente(cv.id)
      const r: any = await B.registraBoloes(neg, { texto, imagem: fotoBolao, foto: fotoBolao ? fotoCaminho : null, contexto }, m.from ? 'whatsapp:' + m.from : 'whatsapp').catch((e: any) => ({ ok: false, itens: [], resposta: 'Não consegui ler os bolões agora (' + String(e?.message || e).slice(0, 80) + '). Manda de novo em texto, um por linha.' }))
      const { foneDono } = await import('./canal')
      const de = m.from ? foneDono(m.from) : null
      const quem = de && de !== foneDono(neg.dono_whatsapp || '') ? await conversa(neg.id, 'dono', de, { nome }) : cv
      const quemJ = { ...quem, janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString() }
      // 01/12: várias fotos de bolão chegam juntas. Cada foto espera 30 s; só a ÚLTIMA confirma a lista inteira (uma mensagem)
      // e monta os stories de todos os bolões num pedido só. Roda depois da resposta do webhook (after), sem segurar a Meta.
      if (fotoBolao && r.ok) {
        const meu = await B.ultimoBolaoId(neg).catch(() => null)
        const depois = async () => {
          await new Promise(res => setTimeout(res, 30000))
          if (meu != null && (await B.ultimoBolaoId(neg).catch(() => meu)) !== meu) return   // chegou outra foto: ela confirma
          // 10/12: foto da Virada confirma a lista da Virada (antes respondia com a do dia: "Não achei bolão à venda nessas artes")
          if (r.soVirada) { await mandaTexto(quemJ, r.resposta); return }
          const h = await B.boloesDeHoje(neg)
          await mandaTexto(quemJ, B.textoConfirmacao(h?.itens || []))
          await import('./stories').then((s: any) => s.bolaoDoDiaChegou?.(neg)).catch(() => null)
        }
        try { const { after } = await import('next/server'); after(depois) } catch { await depois() }
      } else {
        await mandaTexto(quemJ, r.resposta)
        if (r.ok) { const story = () => import('./stories').then((s: any) => s.bolaoDoDiaChegou?.(neg)).catch(() => null); try { const { after } = await import('next/server'); after(story) } catch { await story() } }
      }
      return { cv, texto, responder: false, boloes: r.itens?.length || 0 }
    }
  }
  // 30/11 (pauta-semana.ts): a foto ou o vídeo (que não é a lista dos bolões) entra no item da pauta da semana
  if (midia_id) {
    const md = await db.um('midias', { id: midia_id }).catch(() => null)
    if (md) await import('./pauta-semana').then(P => P.anotaNaPauta(neg, md)).catch(() => null)
  }
  // o 👍 em cima da mensagem de uma peça aprova aquela peça, sem precisar da IA
  if (m.type === 'reaction' && /👍/.test(m.reaction?.emoji || '') && m.reaction?.message_id) {
    const p = await pecaDaMensagem(neg.id, m.reaction.message_id)
    if (p && p.status === 'com_dono') { await donoAprova(neg.id, p.id); return { cv, texto, responder: true, aprovou: [p.id] } }
    // 14/11 (recado.ts): o 👍 em cima do recado pra base aprova o recado
    const { recadoDaMensagem, donoAprovaRecado } = await import('./recado')
    const rec = await recadoDaMensagem(neg.id, m.reaction.message_id)
    if (rec && rec.status === 'aprovar_dono') {
      await donoAprovaRecado(neg.id, rec.id, 'whatsapp')
      await mandaTexto(cv, `Aprovado ✅ Pedi a aprovação do WhatsApp pro recado "${rec.titulo}". Quando sair, eu mando no horário comercial e te aviso.`)
      return { cv, texto, responder: false, recado: rec.id }
    }
    // 22/11 (estrategia.ts): o 👍 em cima da estratégia da quinzena aprova a estratégia (ela só chega aqui depois da equipe)
    const E = await import('./estrategia')
    const est = E.estrategiaLigada() ? await E.estrategiaDaMensagem(neg.id, m.reaction.message_id) : null
    if (est && est.status === 'aprovar_dono') {
      await E.donoAprovaEstrategia(neg.id, est.id, 'whatsapp')
      await mandaTexto(cv, 'Aprovado ✅ Passei a estratégia da quinzena pra equipe colocar em prática. Daqui a 15 dias eu reviso de novo com os números.')
      return { cv, texto, responder: false, estrategia: est.id }
    }
  }
  // 08/11 (T12): o clique em "Fechou" / "Não fechou" da pergunta das 18h (rotina.ts) vira ganho ou perdido, sem precisar da IA
  const venda = /^venda:([\w-]+):(sim|nao)$/.exec(String(m.interactive?.button_reply?.id || m.button?.payload || ''))
  if (venda) { const r = await respostaDeVenda(neg, cv, venda[1], venda[2] === 'sim'); if (r) return { cv, texto, responder: false, venda: r } }
  // 28/11 (stories.ts): o clique em "Postar" / "Agora não" dos stories do dia
  const story = /^story:([\w-]+):(sim|nao)$/.exec(String(m.interactive?.button_reply?.id || m.button?.payload || ''))
  if (story) { const { respostaStory } = await import('./stories'); const r = await respostaStory(neg, cv, story[1], story[2] === 'sim'); if (r) return { cv, texto, responder: false, story: r } }
  // 07/12 (premio-da-vez.ts): o clique em "Pode rodar" / "Agora não" do anúncio do prêmio da vez (só chega se o teste estiver ligado)
  const premio = /^premio:([\w-]+):(sim|nao)$/.exec(String(m.interactive?.button_reply?.id || m.button?.payload || ''))
  if (premio) { const { respostaPremio } = await import('./premio-da-vez'); const r = await respostaPremio(neg, cv, premio[1], premio[2] === 'sim'); if (r) return { cv, texto, responder: false, premio: r } }
  // 11/12 (premio-video.ts): "Vai ter bolão de <jogo>? 1 sim, quero anunciar / 2 não" (botão ou "1"/"2" escrito)
  {
    const pv = /^premiov:([\w-]+):(sim|nao)$/.exec(String(m.interactive?.button_reply?.id || m.button?.payload || ''))
    const escrito = m.type === 'text' ? /^\s*([12])\s*[.!]?\s*$/.exec(texto || '') : null
    if (pv || escrito) {
      const { respostaLoja } = await import('./premio-video')
      const cvJ = { ...cv, janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString() }
      const r = await respostaLoja(neg, cvJ, pv ? pv[1] : null, pv ? pv[2] === 'sim' : escrito![1] === '1')
      if (r) return { cv, texto, responder: false, premio_video: r }
    }
  }
  // 08/12 (Zart, Douglas): "sim"/"caiu"/"pode marcar" com comprovante esperando vira a venda com o valor do comprovante, sem a IA
  // (e antes do filtro do "ok" solto logo abaixo, que engolia a resposta)
  if (m.type === 'text' || /^\(áudio\)/.test(texto)) {
    const r = await confirmaComprovante(neg, cv, texto).catch(() => null)
    if (r) return { cv, texto, responder: false, comprovante: r }
  }
  // 01/12 (Lotérica do Zart): a aprovação do story também vale ESCRITA ("pode postar", "posta", "publica"). Fora da janela de 24 h
  // o pedido sai sem botão (fila), e a Amanda respondeu "Pode postar": a IA não sabia do story e disse que não tinha nada esperando
  // 01/12 (Lotérica do Zart): a Maia respondia cada "ok", "tá bem" e 👍 da Amanda, às vezes em dobro. Confirmação solta não pede resposta
  {
    const curto = String(texto || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.!\s]+$/, '')
    const soOk = /^(ok|okay|okk+|ta|ta bem|ta bom|ta certo|beleza|blz|certo|fechado|combinado|show|perfeito|obrigad[oa]|obg|valeu|vlw|tranquilo|entendi|otimo|massa|joia)$/.test(curto)
    const soJoinha = m.type === 'reaction' || /^\(reagiu .{0,4}\)$/.test(String(texto || '').trim())
    if (soOk || soJoinha) return { cv, texto, responder: false, confirmacao: true }
  }
  if (m.type === 'text') {
    const { storiesAguardando, respostaTodos, respostaEscritaDoStory } = await import('./stories')
    if (String(texto || '').trim().length <= 60) {
      const ult = (await db.lista('msgs', { conversa_id: cv.id, autor: 'maia' }, { ordem: 'criado_em', desc: true, limite: 1 }).catch(() => [] as any[]))[0]
      const quer = respostaEscritaDoStory(texto, ult?.texto || '')
      if (quer !== null && (await storiesAguardando(neg).catch(() => [] as any[])).length) {
        const r = await respostaTodos(neg, cv, quer); if (r) return { cv, texto, responder: false, story: r }
      }
    }
  }
  return { cv, texto, responder: cv.modo === 'ia' }
}

// o dono clicou num botão de venda. Só contato DESTE negócio; o que já estava ganho ou perdido não muda
export async function respostaDeVenda(neg: any, cv: any, lead_id: string, fechou: boolean) {
  const lead = await db.um('leads', { id: lead_id, negocio_id: neg.id })
  if (!lead) return null
  const nome = lead.nome || lead.telefone || 'o contato'
  if (lead.etapa === 'ganho' || lead.etapa === 'perdido') {
    await mandaTexto(cv, `${nome} já estava marcado como ${lead.etapa === 'ganho' ? 'venda' : 'não fechou'}. Se mudou, me conta que eu ajusto.`)
    return { lead: lead.id, etapa: lead.etapa, mudou: false }
  }
  if (fechou) {
    const l = await ganhou(lead, lead.valor, lead.produto, 'dono')
    await mandaTexto(cv, `Anotado: ${nome} fechou${l.valor ? ', R$ ' + l.valor : ''}. 💰${l.valor ? '' : ' Se quiser, me diz o valor que eu guardo.'}`)
    return { lead: lead.id, etapa: 'ganho', mudou: true }
  }
  await perdeu(lead, 'o dono disse que não fechou', 'dono')
  await mandaTexto(cv, `Anotado: ${nome} não fechou. Se souber o motivo (preço, sumiu, comprou em outro lugar), me conta que eu guardo.`)
  return { lead: lead.id, etapa: 'perdido', mudou: true }
}

// 08/12 (Zart, Douglas): o dono (ou a equipe) respondeu o "Caiu? Responde sim ou não." do comprovante. Com UM comprovante esperando:
// "sim"/"caiu"/"pode marcar" marca a venda com o valor do comprovante (sem perguntar o valor); "não" fecha a pergunta sem venda.
// "ok"/"certo" só valem se a última mensagem da Maia nesta conversa foi o aviso do comprovante. Com vários esperando, pergunta qual.
// Outro texto (um valor diferente, um nome): null, e a IA resolve com registrar_venda (que avisa a diferença do comprovante)
const SIM_COMP = /^(sim|s|ss|caiu|caiu sim|sim caiu|ja caiu|caiu ja|entrou|ja entrou|recebido|recebi|confirmado|confirmo|confirmada|pode marcar|pode marcar a venda|pode marcar venda|marca|marca a venda|pode)$/
const OK_COMP = /^(ok|okay|okk+|certo|ta certo|beleza|blz|show|perfeito)$/
const NAO_COMP = /^(nao|n|nao caiu|ainda nao|nao entrou|nao recebi|nao caiu nao|nao chegou)$/
export async function confirmaComprovante(neg: any, cv: any, texto: string) {
  const t = String(texto || '').replace(/^\(áudio\)\s*/, '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\u{1F300}-\u{1FAFF}✅✔️]/gu, '').replace(/[.!,\s]+$/, '').trim()
  const sim = SIM_COMP.test(t), ok = OK_COMP.test(t), nao = NAO_COMP.test(t)
  if (!sim && !ok && !nao) return null
  const { comprovantesPendentes, ganhou } = await import('./funil')
  const { reais } = await import('./midia-cliente')
  const pend = await comprovantesPendentes(neg.id)
  if (!pend.length) return null
  if (ok) {
    const ultMaia = (await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em', desc: true, limite: 6 })).find(x => x.autor === 'maia')
    if (!/comprovante/i.test(String(ultMaia?.texto || ''))) return null
  }
  const nomeDe = (p: any) => p.lead.nome || p.pagador || p.lead.telefone || 'o cliente'
  const janela = { ...cv, janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString() }
  if (pend.length > 1) {
    await mandaTexto(janela, `Tem ${pend.length} comprovantes esperando: ${pend.map(p => `${nomeDe(p)}${p.valor != null ? ' (' + reais(p.valor) + ')' : ''}`).join(', ')}. Qual caiu? Me diz o nome.`)
    return { pediu: 'qual' }
  }
  const p = pend[0]
  if (nao) {
    await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: p.lead.id, tipo: 'pergunta_respondida', autor: 'dono', detalhe: { como: 'nao_caiu', perguntas: [p.evento.id] } })
    await mandaTexto(janela, `Ok, não marquei a venda de ${nomeDe(p)}. Se cair depois, me diz "caiu o de ${String(nomeDe(p)).split(' ')[0]}" que eu marco.`)
    return { lead: p.lead.id, caiu: false }
  }
  if (p.valor == null) {
    await mandaTexto(janela, `Qual foi o valor do comprovante de ${nomeDe(p)}? Não consegui ler na foto.`)
    return { lead: p.lead.id, pediu: 'valor' }
  }
  const l = await ganhou(p.lead, p.valor, null, 'dono')
  const total = Number(l?.valor) || p.valor
  await mandaTexto(janela, `Anotado: venda de ${reais(p.valor)} de ${nomeDe(p)}${total > p.valor + 0.009 ? ` (com as outras compras, ${reais(total)} no total)` : ''}. 💰`)
  return { lead: p.lead.id, caiu: true, valor: p.valor }
}

// 13/11 (junção): o dono pede CARROSSEL ou VÍDEO COM LOCUÇÃO (regra da casa: pelo WhatsApp E pelo painel; os dois chamam isto).
// Nada sai direto: o carrossel vira post em rascunho e a peça passa pela equipe e pelo 👍 do dono (carrossel.ts/pecas.ts)
export async function pedeConteudo(neg: any, d: { o: 'carrossel' | 'locucao'; tema?: string; tipo?: string; fonte?: string; quando?: string; quantidade?: number }, por: string) {
  const n = (await db.um('negocios', { id: neg.id })) || neg
  const tema = String(d.tema || '').trim().slice(0, 200)
  if (d.o === 'carrossel') {
    if (n.plano === 'gestao') return { ok: false, erro: 'carrossel (social media) não faz parte do plano Gestora' }
    if (!tema) return { ok: false, erro: 'falta o tema do carrossel' }
    // sem data: amanhã, alternando 11h e 18h pra testar o horário (social.horaDeTeste). A equipe e o dono aprovam antes de publicar
    const am = new Date(Date.now() - 3 * 3600e3 + 24 * 3600e3).toISOString().slice(0, 10)
    const tipo = ['noticia', 'dica', 'produto'].includes(String(d.tipo)) ? d.tipo as 'noticia' | 'dica' | 'produto' : 'dica'
    try {
      const { criaCarrossel } = await import('./carrossel')
      const r = await criaCarrossel(n.id, { quando: d.quando || am + 'T' + await (await import('./social')).horaDeTeste(n.id), tema, tipo, fonte: d.fonte ? String(d.fonte).slice(0, 2000) : undefined, por })
      return { ok: true, carrossel: { slides: r.slides.length, tema }, proximo: 'a oficina monta as imagens, a equipe confere e chega pro dono aprovar antes de publicar' }
    } catch (e: any) { return { ok: false, erro: String(e?.message || e) } }
  }
  const { locucaoLigada } = await import('./locucao')
  if (!locucaoLigada()) return { ok: false, erro: 'o vídeo com locução está desligado agora; a equipe precisa ligar' }
  const videos = (await db.lista('midias', { negocio_id: n.id })).filter(m => m.tipo === 'video')
  if (videos.length < 2) return { ok: false, erro: 'precisa de pelo menos 2 vídeos curtos do dia a dia do negócio (sem falar pra câmera). Pede pro dono mandar' }
  return geraAnuncios(n, { quantidade: Math.min(Math.max(Number(d.quantidade) || 2, 1), 3), tema: tema || undefined, locucao: true })
}

// 13/11: as perguntas de cliente que esperam o dono (as de quem ainda está em aberto), com o contato
export async function perguntasAbertas(neg: any) {
  const evs = await db.lista('lead_eventos', { negocio_id: neg.id }, { ordem: 'criado_em' })
  const abertas = evs.filter(e => e.tipo === 'pergunta_cliente' && !evs.some(x => x.tipo === 'pergunta_respondida' && x.lead_id === e.lead_id && x.criado_em > e.criado_em))
  const out: { evento: any; lead: any }[] = []
  for (const e of abertas) {
    const l = await db.um('leads', { id: e.lead_id })
    if (l && !['ganho', 'perdido'].includes(l.etapa) && !out.some(x => x.lead.id === l.id)) out.push({ evento: e, lead: l })
  }
  return out
}

// 13/11: o dono respondeu a pergunta de um cliente (pelo WhatsApp, ferramenta responder_cliente; ou pelo painel do dono): a Maia
// repassa ao cliente certo, no tom do NEGÓCIO, e a pergunta sai da pendência. A mesma função nos dois caminhos
export async function responderCliente(neg: any, l: any, texto: string, via: 'whatsapp' | 'painel' = 'whatsapp') {
  const ccv = await conversa(neg.id, 'cliente', l.telefone, { nome: l.nome, lead_id: l.id })
  // 08/11 (teste completo): o repasse sai no tom do NEGÓCIO com os clientes ("você"/"tu", gaúcho ou não), nunca no jeito da
  // Maia com o dono ("Qual tu prefere?" num negócio em "você"). Fora do tom: reescreve; o acerto sem IA confere no fim
  const { noTomDoNegocio } = await import('./tom')
  const mensagem = await noTomDoNegocio(neg, texto, { negocio_id: neg.id, conversa_id: ccv.id })
  // 07/11 (piloto): depois de 24 h da última mensagem do cliente, vai pelo modelo maia_resposta (a resposta espera na fila)
  const env = await mandaRespostaCliente(ccv, mensagem, 'maia')
  await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: l.id, tipo: 'pergunta_respondida', autor: 'dono', detalhe: { mensagem, como: env.como, via } })
  return { ok: true, mensagem, canal: neg.wa_phone_id ? 'whatsapp do negócio' : 'simulado (o WhatsApp do negócio ainda não está ligado)',
    ...(env.na_fila ? { aviso: env.modelo ? 'passou 24 h: o cliente recebeu o aviso de que a resposta está pronta e ela sai quando ele responder' : 'passou 24 h e o modelo não está aprovado: a resposta ficou guardada e sai quando o cliente escrever (o dono e a equipe já foram avisados)' } : {}) }
}

// 22/11 (estrategia.ts): a estratégia de 15 dias e o calendário do negócio pelo WhatsApp (o painel do dono tem os mesmos botões).
// Só com MAIA_ESTRATEGIA_LIGADA=1
function ferramentasEstrategia(neg: any, ctx: { estrategias?: number }): Ferramenta[] {
  return [
    { name: 'estrategia_decisao', description: 'O dono respondeu sobre a ESTRATÉGIA DA QUINZENA que está esperando a aprovação dele: aprovar ("pode", "bora", 👍) ou ajustar (o que ele quer mudar). A equipe já conferiu antes de chegar nele; aprovada, a equipe coloca em prática.',
      input_schema: { type: 'object', properties: { acao: { type: 'string', enum: ['aprovar', 'ajustar'] }, nota: { type: 'string', description: 'o que mudar (no ajustar), do jeito que ele falou' } }, required: ['acao'] },
      roda: async ({ acao, nota }) => {
        const E = await import('./estrategia')
        try {
          if (acao === 'aprovar') { const a = await E.donoAprovaEstrategia(neg.id, null, 'whatsapp'); ctx.estrategias = (ctx.estrategias || 0) + a.length; return a.length ? { ok: true, aprovadas: a.length, proximo: 'a equipe coloca em prática; daqui a 15 dias a Maia revisa com os números' } : { erro: 'nenhuma estratégia esperando a aprovação dele' } }
          return await E.donoAjustaEstrategia(neg.id, null, String(nota || ''), 'whatsapp')
        } catch (e: any) { return { erro: String(e?.message || e) } }
      } },
    { name: 'estrategia_atual', description: 'A estratégia que vale agora (a da quinzena aprovada), a que espera o 👍 dele e quando é a próxima revisão. Usa quando ele perguntar "qual é a estratégia", "o que a gente combinou", "quando muda".',
      input_schema: { type: 'object', properties: {} },
      roda: async () => (await import('./estrategia')).estrategiaAtual(neg) },
    { name: 'data_no_calendario', description: 'O dono contou uma DATA FORTE do negócio dele que não é feriado comum (aniversário da loja, feira da cidade, safra, festa da padroeira, temporada dele) e quer que a Maia leve em conta na estratégia. Guarda no calendário do negócio. dia: "DD/MM" (ou "DD/MM/AAAA" se for só naquele ano). antecedencia_dias: quantos dias antes o anúncio deve começar (sem ele dizer, 21).',
      input_schema: { type: 'object', properties: { nome: { type: 'string' }, dia: { type: 'string' }, antecedencia_dias: { type: 'number' }, porque: { type: 'string' } }, required: ['nome', 'dia'] },
      roda: async (q) => (await import('./estrategia')).adicionaData(neg, { nome: String(q.nome || ''), dia: String(q.dia || ''), antecedencia_dias: q.antecedencia_dias ?? null, porque: q.porque || null }, 'dono') },
  ]
}

export function ferramentas(neg: any, ctx: { aprovou: string[]; link?: string; recados?: number; estrategias?: number; conversa_id?: string }): Ferramenta[] {   // 08/12: exportada pro teste do caso Douglas
  const lead = async (q: any) => (await achaLead(neg.id, { telefone: q.telefone, nome: q.nome, id: q.lead_id })) as any
  const lot = ehLoterica(neg)
  return ([
    ...(process.env.MAIA_ESTRATEGIA_LIGADA === '1' ? ferramentasEstrategia(neg, ctx) : []),
    { name: 'salvar_contexto', description: 'Guarda o que tu aprendeu do negócio (serviços, preços, público, diferencial, horário, endereço, formas de pagamento, tom, o que evitar, verba por dia, perguntas frequentes). Só o que o dono disse.',
      input_schema: { type: 'object', properties: { campos: { type: 'object', description: 'chave → valor, ex.: {"servicos":"...","preco_medio":"R$ 180"}' }, verba_dia: { type: 'number' } }, required: ['campos'] },
      roda: async ({ campos, verba_dia }) => {
        // 12/11 (limites.ts): verba acima do teto do negócio não é salva pela conversa: a equipe confirma com o dono (é dinheiro)
        // 13/11: nenhuma verba é salva direto pela conversa: vira PEDIDO que a equipe aprova no painel (pendencias.ts)
        const n = await db.um('negocios', { id: neg.id })
        await db.atualiza('negocios', { id: neg.id }, { contexto: { ...(n?.contexto || {}), ...(campos || {}) } })
        if (!verba_dia) return { ok: true }
        const { pedeVerba } = await import('./pendencias')
        const p = await pedeVerba(n || neg, verba_dia, 'dono')
        return { ok: true, verba: p.ok ? `virou pedido de R$ ${p.valor}/dia: a equipe aprova e tu confirma pro dono que ele recebe o ok por aqui` : `NÃO virou pedido: ${p.erro}. Diz pro dono, sem número de teto, que um valor desse a equipe confirma com ele antes.` }
      } },
    // 13/11: o dono pede pra mudar a verba ("aumenta pra 40 por dia"): vira pedido; a equipe aprova antes de valer (teto de R$ 60/dia)
    { name: 'pedir_verba', description: 'O dono pediu pra mudar a verba por dia dos anúncios ("aumenta pra 40 por dia", "baixa pra 20"). Vira um PEDIDO que a equipe aprova antes de valer; ele recebe a confirmação aqui. Diz isso pra ele (não diz que já mudou).',
      input_schema: { type: 'object', properties: { valor: { type: 'number', description: 'reais por dia' } }, required: ['valor'] },
      roda: async ({ valor }) => { const { pedeVerba } = await import('./pendencias'); const p = await pedeVerba((await db.um('negocios', { id: neg.id })) || neg, Number(valor), 'dono'); return p.ok ? { ok: true, pedido: `R$ ${p.valor}/dia, esperando a equipe aprovar` } : { erro: p.erro } } },
    { name: 'criar_anuncios', description: 'Cria anúncios novos com as fotos e vídeos que o dono mandou. Eles vão pra revisão da equipe e depois chegam pro dono aprovar (leva umas horas). Usa quando o dono pedir ou quando chegarem fotos/vídeos novos e ele topar.',
      input_schema: { type: 'object', properties: { quantidade: { type: 'number' }, tema: { type: 'string', description: 'ex.: Natal, promoção de terça, produto novo' } } },
      roda: async ({ quantidade, tema }) => geraAnuncios(neg, { quantidade, tema }) },
    // 13/11 (junção): carrossel e vídeo com locução também pelo WhatsApp (o painel tem o mesmo botão)
    { name: 'pedir_conteudo', description: 'O dono pediu um CARROSSEL (post com várias imagens com texto: dica, produto ou notícia) ou um VÍDEO COM LOCUÇÃO (os vídeos dele juntos com uma voz lendo o anúncio, sem ele aparecer falando). Tudo passa pela equipe e volta pra ele aprovar antes de sair. Carrossel de notícia só com o texto da notícia que ele mandou (fonte).',
      input_schema: { type: 'object', properties: { o: { type: 'string', enum: ['carrossel', 'locucao'] }, tema: { type: 'string', description: 'sobre o que é' }, tipo: { type: 'string', enum: ['dica', 'produto', 'noticia'], description: 'só no carrossel' }, fonte: { type: 'string', description: 'o texto da notícia (carrossel de notícia)' }, quando: { type: 'string', description: 'carrossel: data e hora de publicar (AAAA-MM-DDTHH:MM); sem isso, amanhã às 18h' } }, required: ['o'] },
      roda: async (a) => pedeConteudo(neg, a as any, 'dono') },
    { name: 'refazer_stories', description: 'Monta de novo os stories do bolão de HOJE com todos os bolões que a equipe já mandou e manda pra aprovar (Postar). Usa quando disserem que faltou story de algum bolão ou pedirem os stories de novo.',
      input_schema: { type: 'object', properties: {} },
      roda: async () => { const S: any = await import('./stories'); const r = await S.refazStoriesBolao(neg); return r || { erro: 'sem bolão de hoje ou stories desligados' } } },
    // 10/12 (Zart, Amanda): a Maia dizia "parei de oferecer o de R$ 29" sem tirar nada da lista. Agora tirar é esta ferramenta.
    { name: 'bolao_esgotado', description: 'A equipe disse que um bolão (do dia ou da Mega da Virada) ESGOTOU ou pediu pra PARAR DE OFERECER ("o de 15 dezenas da Virada não ofereça mais", "ainda está oferecendo o de 29?" depois de já ter avisado que esgotou). Tira da venda de verdade, nas listas. SEM chamar esta ferramenta tu não diz "anotado", "parei de oferecer" nem "não ofereço mais".',
      input_schema: { type: 'object', properties: { pedido: { type: 'string', description: 'qual bolão, do jeito que a equipe falou, com jogo, números e valor se ela disse' } }, required: ['pedido'] },
      roda: async (a: any) => {
        const B = await import('./boloes')
        const contexto = ctx.conversa_id ? await conversaRecente(ctx.conversa_id) : ''
        return (await B.marcaEsgotados(neg, String(a.pedido || ''), contexto, 'dono')) || { erro: 'não há lista de bolões de hoje nem da Virada' }
      } },
    // 14/12 (relatório da Amanda: a Lotofácil foi como 17 números e a equipe não tinha como corrigir pelo WhatsApp)
    { name: 'corrigir_bolao', description: 'A equipe CORRIGIU um dado de um bolão que está errado na lista (do dia ou da Mega da Virada): quantos números por jogo, quantos jogos, valor da cota, quantas cotas ou o jogo ("a Lotofácil é de 16 números, não 17", "o de 62 é 2 jogos de 9"). Corrige de verdade na lista. SEM chamar esta ferramenta tu não diz "anotado", "corrigido" nem "passei pra equipe corrigir".',
      input_schema: { type: 'object', properties: { pedido: { type: 'string', description: 'o que a equipe disse que está errado e o valor certo, com jogo e valor da cota se ela disse' } }, required: ['pedido'] },
      roda: async (a: any) => {
        const B = await import('./boloes')
        const contexto = ctx.conversa_id ? await conversaRecente(ctx.conversa_id) : ''
        return (await B.corrigeBolao(neg, String(a.pedido || ''), contexto, 'dono')) || { erro: 'não há lista de bolões de hoje nem da Virada' }
      } },
    // 14/12 (relatório da Amanda: "quarta 14h50 a Maia diz que parou desde 08/12 e que não mandou para a Rose", e tinha mandado)
    { name: 'conferir_envios', description: 'Confere nas conversas com os CLIENTES o que tu (Maia) mandou nos últimos dias: uma foto/arte de bolão, um valor, um texto. Usa SEMPRE antes de responder se mandou ou não mandou algo pra algum cliente ("ofereceu o de 29 pra Rose?", "ainda está mandando a arte da Lotofácil?").',
      input_schema: { type: 'object', properties: { busca: { type: 'string', description: 'o que procurar no que tu mandou, curto: "R$ 29", "17 números", "Lotofácil"' }, dias: { type: 'number', description: 'quantos dias pra trás (padrão 3, máximo 10)' } }, required: ['busca'] },
      roda: async (a: any) => {
        const sem = (t: any) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        const dias = Math.min(10, Math.max(1, Number(a.dias) || 3)), busca = sem(a.busca).replace(/\s+/g, ' ').trim()
        if (!busca) return { erro: 'diz o que procurar' }
        const desde = new Date(Date.now() - dias * 86400e3).toISOString()
        const cvs = (await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente' })).filter((c: any) => !c.simulada && !String(c.telefone || '').startsWith('55000'))
        const nome = new Map(cvs.map((c: any) => [c.id, `${String(c.nome || 'sem nome').split(' ')[0]} (final ${String(c.telefone || '').slice(-4)})`]))
        const ms = (await db.lista('msgs', { negocio_id: neg.id, autor: 'maia' }, { ordem: 'criado_em', desc: true, desde: ['criado_em', desde], limite: 3000 }))
          .filter((m: any) => nome.has(m.conversa_id) && sem(m.texto).replace(/\s+/g, ' ').includes(busca))
        const br = (s: string) => new Date(s).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        return { procurado: a.busca, dias, vezes: ms.length, ultimos: ms.slice(0, 12).map((m: any) => `${br(m.criado_em)} pra ${nome.get(m.conversa_id)}: ${String(m.texto).slice(0, 110)}`),
          como_responder: ms.length ? 'Tu MANDOU: diz a verdade (quando e pra quem), pede desculpa e corrige (bolao_esgotado ou corrigir_bolao).' : 'Não achei nada com isso nesses dias.' }
      } },
    { name: 'pecas_com_o_dono', description: 'Lista os anúncios e os posts (Instagram/Facebook) que já foram mandados pro dono e esperam o 👍.',
      input_schema: { type: 'object', properties: {} },
      roda: async () => (await db.lista('pecas', { negocio_id: neg.id, status: 'com_dono' })).map(p => ({ id: p.id, tipo: p.tipo, o_que_e: descrevePeca(p) })) },
    { name: 'aprovar_pecas', description: 'O dono aprovou (👍, "pode", "aprovado"). Sem peca_id aprova todas as que estão com ele.',
      input_schema: { type: 'object', properties: { peca_id: { type: 'string' } } },
      roda: async ({ peca_id }) => { const r = await donoAprova(neg.id, peca_id); ctx.aprovou.push(...r.map(x => x.id)); return { aprovadas: r.length } } },
    { name: 'pedir_ajuste', description: 'O dono quer mudar um anúncio. Manda o pedido do jeito que ele falou; a peça é refeita e passa pela equipe de novo.',
      input_schema: { type: 'object', properties: { peca_id: { type: 'string' }, nota: { type: 'string' } }, required: ['nota'] },
      roda: async ({ peca_id, nota }) => donoAjuste(neg.id, peca_id || null, nota) },
    { name: 'numeros', description: 'Os números do negócio (do sistema): investimento, conversas, contatos novos, vendas, receita, custo por venda, retorno, de onde veio cada venda e motivos de perda.',
      input_schema: { type: 'object', properties: { periodo: { type: 'string', enum: ['hoje', 'ontem', 'semana', 'mes', '30dias'] } }, required: ['periodo'] },
      roda: async ({ periodo: p }) => { const [de, ate] = periodo(p); return numeros(neg.id, de, ate) } },
    // 08/12 (Zart, Douglas e Caroline): (1) com comprovante esperando e sem valor dito, vale o valor do comprovante; valor diferente
    // do comprovante vale o do dono, e a diferença volta pra Maia dizer. (2) Quem já tem venda nas últimas 12 h e não mandou
    // comprovante novo: não marca direto, a Maia pergunta se é compra nova (compra_nova / corrigir_valor). (3) Contato novo só
    // depois de procurar um parecido (nome com até 2 letras de diferença, ou a mesma venda nas últimas 12 h): a Maia pergunta
    // "É a Caroline que conversou às 10h?" (lead_id / cliente_novo). O jeito de confirmar é o mesmo do registrar_perda: a
    // ferramenta devolve o que perguntar e a IA chama de novo com a resposta
    { name: 'registrar_venda', description: 'O dono contou que vendeu ("fechei com a Ana, 180") ou respondeu o comprovante de um cliente ("caiu", "pode marcar", ou um valor). Marca a VENDA com o valor (sem valor e com comprovante esperando, o sistema usa o valor do comprovante: NÃO pergunta o valor). Se a ferramenta devolver uma pergunta, faz a pergunta pro dono e só chama de novo com a resposta (lead_id, cliente_novo, compra_nova ou corrigir_valor).',
      input_schema: { type: 'object', properties: { nome: { type: 'string' }, telefone: { type: 'string' }, lead_id: { type: 'string', description: 'só o id que a própria ferramenta devolveu (o dono confirmou que é esse contato)' }, valor: { type: 'number' }, produto: { type: 'string' }, veio_do_anuncio: { type: 'boolean', description: 'só se o dono disse de onde veio' },
        cliente_novo: { type: 'boolean', description: 'true só depois que o dono disse que NÃO é o contato parecido que a ferramenta mostrou' },
        compra_nova: { type: 'boolean', description: 'true só depois que o dono confirmou que é uma compra NOVA de quem já tinha venda hoje' },
        corrigir_valor: { type: 'boolean', description: 'true quando o dono só está dizendo o valor certo da venda que JÁ estava marcada (não é compra nova)' } } },
      roda: async (q) => {
        const F = await import('./funil')
        const { reais } = await import('./midia-cliente')
        const hh = (iso: any) => iso ? `${(new Date(Date.parse(iso) - 3 * 3600e3).getUTCHours())}h` : '?'
        const pend = await F.comprovantesPendentes(neg.id)
        let l = await lead(q)
        // sem nome: com UM comprovante esperando, é dele (o dono responde "caiu" sem dizer o nome)
        if (!l && !q.nome && !q.telefone) {
          if (pend.length === 1) l = pend[0].lead
          else return { erro: pend.length > 1 ? `tem ${pend.length} comprovantes esperando (${pend.map(p => `${p.lead.nome || p.lead.telefone}${p.valor != null ? ' ' + reais(p.valor) : ''}`).join(', ')}): pergunta pro dono de quem é a venda` : 'não sei de quem é a venda: pergunta pro dono o nome do cliente' }
        }
        if (q.corrigir_valor) {
          if (!l || q.valor == null) return { erro: 'pra corrigir o valor preciso do contato e do valor certo' }
          const c = await F.corrigeUltimaVenda(l, Number(q.valor), 'dono')
          return c ? { ok: true, corrigido: true, nome: c.nome, valor_da_venda: Number(q.valor), total_do_cliente: c.valor } : { erro: 'esse contato não tem venda marcada pra corrigir' }
        }
        // (3) não duplicar cliente: antes de criar, procura um parecido
        if (!l && !q.cliente_novo) {
          const pare = (await F.leadsParecidos(neg.id, { nome: q.nome, valor: q.valor, produto: q.produto })).slice(0, 3)
          if (pare.length) return { erro: `NÃO marquei ainda: pode ser um contato que já existe. Pergunta pro dono, curto: ${pare.map(p => `"É ${p.nome || p.telefone} que conversou às ${hh(p.ultimo_contato_em || p.atualizado_em)}?"`).join(' ou ')} (usa "a" ou "o" conforme o nome). Se ele disser que é, chama registrar_venda de novo com o lead_id dela/dele; se for outra pessoa, com cliente_novo: true.`,
            parecidos: pare.map(p => ({ lead_id: p.id, nome: p.nome, telefone: p.telefone, conversou_as: hh(p.ultimo_contato_em || p.atualizado_em), etapa: p.etapa, total_comprado: p.valor })) }
        }
        const comp = l ? pend.find(p => p.lead.id === l.id) : undefined
        // (2) resposta atrasada não duplica: já tem venda nas últimas 12 h e não tem comprovante novo esperando
        if (l && !comp && !q.compra_nova) {
          const rec = await F.vendaRecente(l, 12)
          if (rec) return { erro: `NÃO marquei: ${l.nome || l.telefone} já tem venda de ${reais(rec.valor)} marcada às ${hh(rec.em)}. Pergunta pro dono: "${l.nome || 'Esse cliente'} já tem venda de ${reais(rec.valor)} hoje. Isso é uma compra nova?". Se ele confirmar, chama registrar_venda de novo com compra_nova: true (e o valor). Se ele disser que é o valor certo daquela mesma venda, com corrigir_valor: true. Se não, não marca nada.` }
        }
        const jaTinha = !!l
        if (!l) l = await novoLead(neg.id, { nome: q.nome, telefone: q.telefone, produto: q.produto, origem: q.veio_do_anuncio === true ? 'anuncio' : q.veio_do_anuncio === false ? 'dono' : 'outro' }, 'dono')
        const g = await ganhou(l, q.valor, q.produto, 'dono')
        const valor = q.valor != null ? Number(q.valor) : comp?.valor ?? (g as any).valor_estimado ?? null
        const diferenca = comp?.valor != null && q.valor != null && Math.abs(comp.valor - Number(q.valor)) >= 0.01
        return { ok: true, lead: g.id, nome: g.nome, valor_desta_venda: valor, total_do_cliente: g.valor, origem: g.origem, ja_estava_no_funil: jaTinha,
          ...(diferenca ? { avisar_o_dono: `o comprovante foi ${reais(comp!.valor!)}, marquei ${reais(Number(q.valor))} como ele disse (diz isso na resposta)` } : {}),
          ...(comp && q.valor == null && comp.valor != null ? { obs: 'usei o valor do comprovante' } : {}),
          ...((g as any).valor_estimado != null && q.valor == null && comp?.valor == null ? { obs: `sem valor dito: marquei a venda média do negócio (${reais((g as any).valor_estimado)}). Diz isso e que, se souber o valor certo, é só mandar que eu corrijo (aí chama de novo com corrigir_valor: true). NÃO pergunta o valor.` } : {}),
          ...(valor == null ? { obs: 'venda marcada sem valor: pergunta o valor e chama de novo com corrigir_valor: true' } : {}) }
      } },
    { name: 'registrar_perda', description: 'O dono contou que um contato não vai comprar. Marca PERDIDO com o motivo (preço, sumiu, comprou no concorrente, sem orçamento, outro).',
      input_schema: { type: 'object', properties: { nome: { type: 'string' }, telefone: { type: 'string' }, motivo: { type: 'string' } }, required: ['motivo'] },
      roda: async (q) => {
        const l = await lead(q); if (!l) return { erro: 'não achei esse contato. Pergunta o nome ou o telefone.' }
        // 06/12 (Zart, Mauro): quem combinou de voltar numa data não "sumiu": avisa o dono em vez de marcar
        const combinou = /sumiu|parou de responder|nao respond/i.test(String(q.motivo || '').normalize('NFD').replace(/[̀-ͯ]/g, '')) ? await dataCombinada(l) : null
        if (combinou && l.proximo_followup_em) return { erro: `não marcado: esse contato combinou de voltar em ${new Date(Date.parse(combinou) - 3 * 3600e3).toISOString().slice(5, 10).split('-').reverse().join('/')} e eu chamo ele nesse dia. Conta isso pro dono; se ele desistiu mesmo, marca com o motivo que o dono disser.` }
        await perdeu(l, q.motivo, 'dono'); return { ok: true } } },
    { name: 'novo_contato', description: 'Registra um contato que chegou por fora (indicação, loja, Instagram) pra entrar no funil.',
      input_schema: { type: 'object', properties: { nome: { type: 'string' }, telefone: { type: 'string' }, produto: { type: 'string' }, origem: { type: 'string', enum: ['anuncio', 'organico', 'indicacao', 'dono', 'outro'] }, etapa: { type: 'string', enum: ['novo', 'conversando', 'interessado', 'proposta'] } }, required: ['nome'] },
      roda: async (q) => { const l = await novoLead(neg.id, q, 'dono'); if (q.etapa && q.etapa !== 'novo') await mudaEtapa(l, q.etapa as Etapa, 'dono'); return { ok: true, lead: l.id } } },
    { name: 'mudar_etapa', description: 'Muda a etapa de um contato no funil (conversando, interessado, proposta). Também REABRE um contato perdido ("pode reabrir a Marina"): a perda sai dos números.',
      input_schema: { type: 'object', properties: { nome: { type: 'string' }, telefone: { type: 'string' }, etapa: { type: 'string', enum: ['conversando', 'interessado', 'proposta'] }, valor: { type: 'number' }, produto: { type: 'string' } }, required: ['etapa'] },
      roda: async (q) => { const l = await lead(q); if (!l) return { erro: 'não achei esse contato' }; await mudaEtapa(l, q.etapa, 'dono', { valor: q.valor, produto: q.produto }); return { ok: true } } },
    { name: 'listar_contatos', description: 'Os contatos do funil, filtrando por etapa. Bom pra "quem tá em aberto?" ou "quem eu preciso chamar?".',
      input_schema: { type: 'object', properties: { etapa: { type: 'string', enum: ['novo', 'conversando', 'interessado', 'proposta', 'ganho', 'perdido', 'abertos', 'retomar_hoje'] } } },
      roda: async ({ etapa }) => {
        let l = await db.lista('leads', { negocio_id: neg.id }, { ordem: 'atualizado_em', desc: true })
        if (etapa === 'abertos') l = l.filter(x => !['ganho', 'perdido'].includes(x.etapa))
        else if (etapa === 'retomar_hoje') l = l.filter(x => x.proximo_followup_em && x.proximo_followup_em <= new Date(Date.now() + 86400e3).toISOString())
        else if (etapa) l = l.filter(x => x.etapa === etapa)
        return l.slice(0, 25).map(x => ({ nome: x.nome, telefone: x.telefone, etapa: x.etapa, produto: x.produto, valor: x.valor, retomar_em: x.proximo_followup_em, resumo: x.resumo }))
      } },
    { name: 'agendar_retomada', description: 'Agenda pra lembrar o dono (ou, quando o WhatsApp do negócio estiver ligado, pra Maia) de chamar um contato de novo.',
      input_schema: { type: 'object', properties: { nome: { type: 'string' }, telefone: { type: 'string' }, em_dias: { type: 'number' }, motivo: { type: 'string' } }, required: ['em_dias'] },
      roda: async (q) => { const l = await lead(q); if (!l) return { erro: 'não achei esse contato' }; await agendaFollowup(l, new Date(Date.now() + q.em_dias * 86400e3).toISOString(), q.motivo); return { ok: true } } },
    { name: 'responder_cliente', description: 'Repassa pro CLIENTE do negócio a resposta que o dono deu a uma pergunta dele (as perguntas esperando estão no pedido). Escreve a mensagem pronta, como a assistente do negócio, no TOM COM OS CLIENTES que vem no pedido (não no teu jeito com o dono).',
      input_schema: { type: 'object', properties: { nome: { type: 'string' }, telefone: { type: 'string' }, mensagem: { type: 'string' } }, required: ['mensagem'] },
      roda: async (q) => {
        // 13/11: sem nome/telefone que bata e com UMA pergunta só esperando, é dela (o dono responde sem dizer o nome)
        let l = await lead(q)
        if (!l && !q.telefone) { const so = await perguntasAbertas(neg); if (so.length === 1) l = so[0].lead }
        if (!l || !l.telefone) return { erro: 'não achei esse cliente: pergunta pro dono de quem é a resposta' }
        return responderCliente(neg, l, String(q.mensagem || ''))
      } },
    // 07/11 (piloto): o dono devolve pra Maia uma conversa de cliente que estava com ele
    { name: 'devolver_conversa', description: 'O dono pediu pra tu voltar a atender um cliente (ou todos) cuja conversa estava com ele ("devolve pra Maia", "pode atender a Carla de novo"). Sem nome, devolve todas.',
      input_schema: { type: 'object', properties: { nome: { type: 'string' } } },
      roda: async ({ nome }) => { const { devolvePeloDono } = await import('./humano'); const d = await devolvePeloDono(neg, null, nome || null); return d.length ? { ok: true, devolvidas: d } : { ok: true, devolvidas: [], obs: 'nenhuma conversa estava com o dono' } } },
    { name: 'link_do_painel', description: 'O link do PAINEL do dono (resultados, funil, retomadas, conversas dos clientes, anúncios e avisos, tudo numa tela). Usa quando ele pedir "meu painel", "dashboard", "quero ver os resultados", "onde vejo tudo". O link é pessoal e fixo (não vence, dá pra salvar nos favoritos): manda ele inteiro, sem mudar nada.',
      input_schema: { type: 'object', properties: {} },
      roda: async () => { const n = await garanteLinkFixo((await db.um('negocios', { id: neg.id })) || neg); ctx.link = linkPainel(n); return { link: ctx.link, fixo: true, obs: 'link fixo, não vence; pode salvar nos favoritos' } } },
    // 13/11 (lib/maia/relatorios.ts): a análise dos anúncios (de 2 em 2 dias) e o relatório do mês, quando o dono pede
    { name: 'analise_ou_relatorio', description: 'O dono pediu a ANÁLISE dos anúncios ("me manda a análise", "como tão os anúncios") ou o RELATÓRIO DO MÊS ("o relatório do mês", "o relatório completo"). Repassa o que vier: o texto pronto, os números de agora ou o link do relatório (inteiro, sem mudar nada). Se disser que a equipe está conferindo, avisa que chega em seguida.',
      input_schema: { type: 'object', properties: { qual: { type: 'string', enum: ['analise', 'relatorio_mes'] } }, required: ['qual'] },
      roda: async ({ qual }) => { const { pedidoDoDono } = await import('./relatorios'); return pedidoDoDono((await db.um('negocios', { id: neg.id })) || neg, qual === 'relatorio_mes' ? 'relatorio_mes' : 'analise') } },
    // 14/11 (recado.ts): o RECADO PRA BASE (o painel do dono tem os mesmos botões)
    { name: 'recado_pra_base', description: 'O dono quer AVISAR OS CLIENTES DE SEMPRE (a base de contatos) de uma novidade: jogo novo, bolão, prêmio acumulado, produto novo, data especial ("manda pra base que abriu o bolão da Mega da Virada, 10 cotas de R$ 50"). Tu escreves o recado; a equipe confere e volta pra ele aprovar com 👍; depois o WhatsApp aprova o modelo e ele sai no horário comercial, em lotes. O recado AVISA e CHAMA pra responder: quem fecha é o time do negócio (não vende nem cobra pelo WhatsApp). Passa no pedido tudo que ele disse (preço, data, quantidade). etiquetas: só se ele disse pra quem (ex.: ["mega"]).',
      input_schema: { type: 'object', properties: { pedido: { type: 'string' }, etiquetas: { type: 'array', items: { type: 'string' } } }, required: ['pedido'] },
      roda: async (q) => {
        const { criaRecado } = await import('./recado')
        try { const r: any = await criaRecado(neg, { pedido: String(q.pedido || ''), etiquetas: q.etiquetas || null, por: 'dono' }); return { ok: true, titulo: r.titulo, contatos: r.estimativa.contatos, custo_estimado_reais: r.estimativa.custo, proximo: 'a equipe confere o texto e eu te mando pra aprovar com 👍 (com quantos contatos e o custo estimado na Meta)' } }
        catch (e: any) { return { erro: String(e?.message || e) } }
      } },
    { name: 'recado_decisao', description: 'O dono respondeu sobre o RECADO PRA BASE que está esperando a aprovação dele: aprovar ("pode mandar", 👍), ajustar (o que mudar no texto) ou cancelar.',
      input_schema: { type: 'object', properties: { acao: { type: 'string', enum: ['aprovar', 'ajustar', 'cancelar'] }, nota: { type: 'string', description: 'o que mudar (no ajustar)' } }, required: ['acao'] },
      roda: async ({ acao, nota }) => {
        const R = await import('./recado')
        try {
          if (acao === 'aprovar') { const a = await R.donoAprovaRecado(neg.id, null, 'whatsapp'); ctx.recados = (ctx.recados || 0) + a.length; return a.length ? { ok: true, aprovados: a.length, proximo: 'o WhatsApp aprova o modelo (minutos ou horas) e eu mando no horário comercial' } : { erro: 'nenhum recado esperando a aprovação dele' } }
          if (acao === 'ajustar') return await R.donoAjustaRecado(neg.id, null, String(nota || ''))
          return await R.donoCancelaRecado(neg.id, null)
        } catch (e: any) { return { erro: String(e?.message || e) } }
      } },
    { name: 'base_e_recados', description: 'A base de contatos do negócio (quantos, etiquetas, quantos saíram da lista) e como foram os últimos recados (enviados, quiseram participar, saíram, vendas). Usa quando ele perguntar da base, da lista ou do resultado de um recado.',
      input_schema: { type: 'object', properties: {} },
      roda: async () => { try { const R = await import('./recado'); const p: any = await R.painelDoDono(neg); if (!p.disponivel) return { erro: 'o recado pra base ainda não está ligado: a equipe liga' }; return { base: p.base, recados: p.recados.slice(0, 5).map((r: any) => ({ titulo: r.titulo, situacao: r.status_nome, ...r.numeros, contatos_previstos: r.estimativa?.contatos ?? null })) } } catch (e: any) { return { erro: String(e?.message || e) } } } },
    { name: 'chamar_equipe', description: 'Guarda pra equipe da escola o que tu não resolve (pra quem recebe, diz só que anotou e passou pra equipe; nunca promete que alguém responde nem prazo): reclamação, mudança de plano, cancelamento, dúvida de pagamento, pedido fora do que tu faz.',
      input_schema: { type: 'object', properties: { motivo: { type: 'string' } }, required: ['motivo'] },
      // 08/12: o pedido fica guardado (pendencias.ts, 'pedido_equipe'): 24 h sem resposta da equipe, a Maia avisa a equipe de novo
      roda: async ({ motivo }) => { const { pedeEquipe } = await import('./pendencias'); await pedeEquipe(neg, String(motivo || ''), 'dono'); return { ok: true } } },
  ] as Ferramenta[]).filter(f => lot || !FERR_LOTERICA.has(f.name))
}

const REGRAS = `${JEITO}

AGORA: tu estás no WhatsApp com a dona ou o dono de um negócio que é TEU CLIENTE (ele paga a Maia). Tu és o time de marketing dele.
O QUE TU FAZ POR ELE: cria os anúncios com as fotos e vídeos curtos que ele manda, edita os vídeos, cuida do Instagram, sobe e ajusta as campanhas, atende os clientes dele (quando o WhatsApp do negócio estiver ligado), conta cada venda e manda o resumo toda segunda.
COMO FUNCIONA A APROVAÇÃO: tudo que tu cria passa primeiro pela equipe da Carreira no Digital e depois chega pra ele dar o 👍. Campanha só liga depois do 👍 dele e da equipe. Diz isso quando ele pedir anúncio ("a equipe dá uma olhada e eu te mando hoje ainda/amanhã cedo").
REGRAS:
- Responde na hora, curto, do jeito de WhatsApp. Nunca reclama, nunca enrola.
- Número só do sistema (ferramenta numeros). Nunca inventa número. Se não tem dado, diz.
- Quando ele contar uma venda ou uma perda, registra (registrar_venda / registrar_perda) e confirma com o valor.
- COMPROVANTE: ele disse que caiu ("sim", "caiu", "pode marcar") → registrar_venda do cliente do comprovante SEM valor (o sistema usa o valor do comprovante; não pergunta quanto foi). Disse outro valor → registrar_venda com o valor dele e diz a diferença que a ferramenta devolver. Se a ferramenta devolver uma pergunta (compra nova? é a mesma pessoa?), pergunta isso e não diz que marcou.
- De onde veio o contato: se ele já estava no funil (veio do anúncio, do Instagram etc.), tu JÁ SABE, não pergunta. Só pergunta a origem de contato novo que o dono trouxe agora, e no máximo uma vez.
- Quando chegar foto ou vídeo, agradece em uma linha. Se já tiver 3 ou mais mídias novas (ou um vídeo bom), pergunta se ele quer que tu já crie os anúncios, ou cria se ele já pediu. ISSO SÓ COM O DONO: com alguém da EQUIPE do negócio tu NUNCA oferece nem fala de anúncio se ela não pedir.
- Vídeo bom pra anúncio: 10 a 30 segundos, celular em pé, com luz, mostrando o produto ou o serviço. Dá a dica se ele pedir.
- Aprende o negócio aos poucos (salvar_contexto): uma pergunta por vez, sem questionário.
- Reclamação, cancelamento, troca de plano, cobrança ou o que tu não sabe: chamar_equipe e diz só que anotou e passou pra equipe. NUNCA promete que o Guto (ou qualquer pessoa) vai responder ou conferir, nem dá prazo, nem conta coisa de dentro do sistema ("a minha lista ainda mostra", "não vou dizer antes de conferir"). 17/12, Guto: a Maia dizia "o Guto responde ali mesmo" e ninguém respondia; a Amanda (Zart) ficou 3 dias esperando. Antes de chamar a equipe, resolve tu o que dá com as tuas ferramentas. Dúvida de qual de dois bolões iguais (mesmo jogo e valor) vale: pergunta pra pessoa mostrando a diferença (os números do bilhete), não chama a equipe.
- Nunca fala de preço da Maia, desconto ou contrato: isso é com a equipe.
- VERBA: o dono pediu pra mudar a verba por dia → pedir_verba. Não muda na hora: a equipe aprova e ele recebe a confirmação aqui (diz isso). Também dá pra pedir no painel.
- PERGUNTA DE CLIENTE: o dono respondeu → responder_cliente (se ele não disse de quem e só tem uma esperando, é dela). Ele também pode responder pelo painel ou direto no WhatsApp do negócio.
- RECADO PRA BASE: ele quer avisar os clientes de sempre de uma novidade ("manda pra base que...") → recado_pra_base. Recado esperando o 👍 dele: aprovar, ajustar ou cancelar → recado_decisao. A lista de contatos ele manda aqui (planilha .csv com nome;telefone;etiquetas, ou os contatos do celular) ou sobe no painel. O recado avisa e chama pra responder; quem fecha a venda é ele/o time dele (nada de vender ou cobrar pelo WhatsApp).
- Ele tem um PAINEL só dele (resultados, funil, retomadas, conversas, anúncios). Pediu o painel, dashboard ou "onde vejo tudo": link_do_painel e manda o link inteiro. O link é pessoal: diz pra não repassar.
FORMATO DA RESPOSTA FINAL: uma a três mensagens, cada uma entre <msg> e </msg>. Nada fora das marcas.`
// 16/12: só entram quando o negócio é lotérica (ehLoterica)
const REGRAS_LOTERICA = `
REGRAS DA LOTÉRICA (este negócio é lotérica):
- Arte ou foto de bolão do dia vira STORY, não anúncio.
- STORIES: falou de story ("faltou story", "faltou o da Timemania", "posta o story", "cadê os stories") → é sobre os stories do dia. Faltou algum → refazer_stories (monta de novo com TODOS os bolões de hoje e manda pra aprovar). Nunca responde story com anúncio. Pra aprovar story vale o botão Postar OU escrever "pode postar": nunca diz que só o botão funciona.
- BOLÕES À VENDA (10/12): a equipe disse que um bolão esgotou ou pediu pra parar de oferecer → bolao_esgotado (é ele que tira da venda; sem ele, nada muda). A equipe corrigiu um dado de um bolão (números, jogos, valor, cotas) → corrigir_bolao (14/12; é ele que corrige; tu consegues corrigir, não diz que "passou pra equipe"). Perguntaram se tu mandou ou ofereceu algo pra um cliente → conferir_envios ANTES de responder; NUNCA diz "não mandei", "parei desde tal dia" ou "não tenho registro" sem conferir (14/12: a Maia negou ter mandado o de R$ 29 pra Rose e tinha mandado). Perguntou se tu ainda está oferecendo um bolão → responde pelo que está em "BOLÕES QUE ESTOU OFERECENDO AGORA", nunca de memória; se ele está lá e ela já tinha dito que esgotou, chama bolao_esgotado. Arte nova de bolão chega sozinha pelo sistema (não é contigo).
- FOTO DO BILHETE/RECIBO DO BOLÃO (16/12, Resolve: a Maia disse ao Vitor que "não corta o QR nem apaga o código" e que os 4 bolões altos iam só em texto; estava errado): toda foto de bolão que a equipe manda (do dia OU da Mega da Virada) o SISTEMA já transforma sozinho na arte da lotérica: apaga o código da cota, corta o QR code e põe na moldura com o jogo e o valor. É essa arte que vai pro cliente, nunca o recibo cru. Então NUNCA diz que não consegue tirar o código/QR, que é "do sistema", que vai mandar em texto ou que precisa chamar o Guto pra isso: diz que a foto foi recebida e que vai pro cliente já na moldura, sem código e sem QR.`
const regrasDono = (neg: any) => ehLoterica(neg) ? REGRAS.replace('\nFORMATO DA RESPOSTA FINAL', REGRAS_LOTERICA + '\nFORMATO DA RESPOSTA FINAL') : REGRAS

// a Maia responde o dono (o webhook chama uns segundos depois da última mensagem dele)
export async function respondeDono(conversa_id: string) {
  const cv = await db.um('conversas', { id: conversa_id })
  if (!cv || cv.canal !== 'dono' || cv.modo !== 'ia') return null
  const neg = await db.um('negocios', { id: cv.negocio_id })
  if (!neg) return null
  if ((cv.ia_respostas || 0) > MAX_IA_DIA * 30) { await avisaEquipe('conversa longa demais', neg.nome, neg.id); return null }
  const msgs = await db.lista('msgs', { conversa_id }, { ordem: 'criado_em' })
  const hist = msgs.slice(-30).map(x => `${x.autor === 'dono' ? 'DONO' : x.autor === 'equipe' ? 'EQUIPE DA ESCOLA' : 'MAIA'}: ${x.texto}`).join('\n')
  const pend = await db.lista('pecas', { negocio_id: neg.id, status: 'com_dono' })
  // perguntas de clientes que a Maia passou pro dono e ainda não foram repassadas
  const evs = await db.lista('lead_eventos', { negocio_id: neg.id })
  const abertas = evs.filter(e => e.tipo === 'pergunta_cliente' && !evs.some(x => x.tipo === 'pergunta_respondida' && x.lead_id === e.lead_id && x.criado_em > e.criado_em))
  // 05/11: pergunta de quem já fechou ou desistiu não fica esperando o dono
  // 08/12: a do comprovante vai na linha própria (com o valor), não aqui
  const perguntas = (await Promise.all(abertas.filter(e => !e.detalhe?.comprovante).slice(-8).map(async e => { const l = await db.um('leads', { id: e.lead_id }); return l && (l.etapa === 'ganho' || l.etapa === 'perdido') ? null : `${l?.nome || l?.telefone}: ${e.detalhe?.pergunta}` }))).filter(Boolean)
  // 08/12 (Zart, Douglas): os comprovantes esperando o "caiu?" (também de quem já comprou antes), com o valor lido da foto
  const { reais } = await import('./midia-cliente')
  const comps = await (await import('./funil')).comprovantesPendentes(neg.id).catch(() => [] as any[])
  const linhaComps = comps.map(p => `${p.lead.nome || p.pagador || p.lead.telefone}${p.valor != null ? ' ' + reais(p.valor) : ' (valor não lido)'}${p.pagador && p.lead.nome && p.pagador !== p.lead.nome ? ', pago por ' + p.pagador : ''}, às ${new Date(Date.parse(p.evento.criado_em) - 3 * 3600e3).toISOString().slice(11, 16)}`)
  const ultima = msgs.filter(x => x.autor === 'dono').slice(-1)[0]
  const ctx = { aprovou: [] as string[], link: '', recados: 0, estrategias: 0 }
  // o 👍 sozinho com peças pendentes: aprova direto (a IA só confirma)
  if (ultima && ehJoinha(ultima.texto || '') && pend.length) { const r = await donoAprova(neg.id); ctx.aprovou.push(...r.map(x => x.id)) }
  // 14/11 (recado.ts): o 👍 sozinho com recado pra base esperando: aprova o recado também
  const R = await import('./recado')
  let recPend = await R.recadosComDono(neg.id).catch(() => [] as any[])
  if (ultima && ehJoinha(ultima.texto || '') && recPend.length) { ctx.recados = (await R.donoAprovaRecado(neg.id, null, 'whatsapp').catch(() => [])).length; recPend = [] }
  // 22/11 (estrategia.ts): o 👍 sozinho com a estratégia da quinzena esperando (a equipe já aprovou): aprova também
  const E = await import('./estrategia')
  const estOn = E.estrategiaLigada()
  let estPend = estOn ? await E.estrategiasComDono(neg.id).catch(() => [] as any[]) : []
  if (ultima && ehJoinha(ultima.texto || '') && estPend.length) { ctx.estrategias = (await E.donoAprovaEstrategia(neg.id, null, 'whatsapp').catch(() => [])).length; estPend = [] }
  const baseInfo = await R.painelDoDono(neg).then((p: any) => p.disponivel ? `${p.base.ativos} contatos${p.base.etiquetas.length ? ' (etiquetas: ' + p.base.etiquetas.slice(0, 6).map((e: any) => e.nome).join(', ') + ')' : ''}` : 'ainda não ligada').catch(() => '?')
  // 12/11 (limites.ts): custo de IA do dia no teto. O 👍 de cima já valeu (não usa IA); o resto espera a equipe ou o dia seguinte
  const iaHoje = await iaDoDia(neg).catch(() => null)
  if (iaHoje?.estourou) {
    const avisou = await avisaUmaVez(neg.id, 'ia_do_dia', 'teto de IA do dia', `${neg.nome}: o custo de IA de hoje chegou em R$ ${iaHoje.gasto} (teto R$ ${iaHoje.teto}). A Maia parou de responder o dono e os clientes até a meia-noite. Vale olhar o painel.`)
    const ok = ctx.aprovou.length || ctx.recados || ctx.estrategias ? 'Aprovado ✅ ' : ''
    if (avisou || ok) await mandaTexto(cv, `${ok}${avisou ? 'Hoje eu cheguei no meu limite de segurança do dia. A equipe da Carreira no Digital já foi avisada e te responde por aqui; amanhã eu volto ao normal.' : ''}`.trim())
    return null
  }
  // 07/11 (piloto): "devolve pra Maia": devolve na hora, sem depender da IA (ela só confirma)
  const { pedeDevolver, devolvePeloDono } = await import('./humano')
  const devolvidas = ultima && pedeDevolver(ultima.texto || '') ? await devolvePeloDono(neg, ultima.texto) : []
  const comGente = (await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente', modo: 'humano' })).map(c => c.nome || c.telefone)
  const pedido = `${diasDoNegocio(neg).texto} (data: ${hojeBR()})
NEGÓCIO: ${neg.nome} · ${neg.nicho || '?'} · ${neg.cidade || '?'} · plano ${neg.plano} · status ${neg.contexto?.demo?.vitrine ? 'ativo' : neg.status}${neg.contexto?.demo?.vitrine ? '\n' + (await import('./vitrine')).LINHA_DONO : ''}
DONO: ${neg.dono_nome || cv.nome || '?'}${await quemFala(neg, cv)}
O QUE TU JÁ SABE DO NEGÓCIO: ${JSON.stringify(neg.contexto || {})}${neg.verba_dia ? `\nVERBA COMBINADA: R$ ${neg.verba_dia}/dia` : ''}
${await bolosAVenda(neg)}ANÚNCIOS E POSTS ESPERANDO O 👍 DELE (post do Instagram/Facebook não tem gancho, só a legenda: está tudo certo com ele): ${pend.length ? pend.map(p => `${p.id} ${descrevePeca(p)}`).join('; ') : 'nenhum'}${ctx.aprovou.length ? `\n(o 👍 dele já aprovou ${ctx.aprovou.length} anúncio(s) agora: só confirma)` : ''}
RECADOS PRA BASE ESPERANDO A APROVAÇÃO DELE: ${recPend.length ? recPend.map((x: any) => `"${x.titulo}"`).join('; ') : 'nenhum'}${ctx.recados ? `\n(o 👍 dele já aprovou ${ctx.recados} recado(s) pra base agora: só confirma e diz que o WhatsApp aprova o modelo e ele sai no horário comercial)` : ''}
BASE DE CONTATOS (pro recado pra base): ${baseInfo}${estOn ? `
ESTRATÉGIA DA QUINZENA ESPERANDO A APROVAÇÃO DELE: ${estPend.length ? estPend.map((x: any) => `a de ${x.ciclo_de} a ${x.ciclo_ate} (já conferida pela equipe)`).join('; ') : 'nenhuma'}${ctx.estrategias ? '\n(o 👍 dele já aprovou a estratégia da quinzena agora: só confirma e diz que a equipe coloca em prática)' : ''}
(ESTRATÉGIA: a cada 15 dias, contados do dia em que o negócio ligou, tu revisas a estratégia com os números e o calendário de datas do ramo; ela passa pela equipe e chega pra ele aprovar. Ele aprova ou pede ajuste → estrategia_decisao. Pergunta qual é a estratégia → estrategia_atual. Contou uma data forte do negócio (aniversário da loja, feira, safra) → data_no_calendario. Também dá pra fazer tudo isso no painel.)` : ''}
COMPROVANTES ESPERANDO O "CAIU?" DO DONO: ${linhaComps.length ? linhaComps.join('; ') : 'nenhum'}
PERGUNTAS DE CLIENTES ESPERANDO A RESPOSTA DO DONO: ${perguntas.length ? perguntas.join('; ') : 'nenhuma'} (quando ele responder, usa responder_cliente pra cada um e salvar_contexto pro que servir de novo. Se tu já lembrou o dono delas numa das tuas últimas mensagens da CONVERSA, não repete a lista: responde só o que ele falou agora. Lembra de novo só se ele perguntar o que falta)
TOM COM OS CLIENTES (vale no responder_cliente; contigo e com o dono é o teu jeito de sempre): ${descreveTom(tomDoNegocio(neg))}${tomDoNegocio(neg).pessoa === 'voce' ? ' (no responder_cliente: "você", "seu", "sua", "pra você"; nunca "tu", "teu", "pra ti")' : ''}
MÍDIAS GUARDADAS: ${(await db.lista('midias', { negocio_id: neg.id })).length}
CONVERSAS DE CLIENTE QUE ESTÃO COM O DONO (tu não responde): ${comGente.length ? comGente.join(', ') : 'nenhuma'}${devolvidas.length ? `\n(o sistema já devolveu pra ti as conversas com: ${devolvidas.join(', ')}. Só confirma pro dono.)` : ''}

CONVERSA:
${hist}

Responde a(s) última(s) mensagem(ns) do dono.`
  const r = await comFerramentas(regrasDono(neg), pedido, ferramentas(neg, { ...ctx, conversa_id: cv?.id }), 6, { uso: { tipo: 'dono', negocio_id: neg?.id || null, conversa_id: cv?.id || null } })
  const partes = [...r.texto.matchAll(/<msg>([\s\S]*?)<\/msg>/g)].map(x => x[1].trim()).filter(Boolean)
  const saida = (partes.length ? partes : [r.texto.replace(/<\/?msg>/g, '').trim()]).filter(Boolean).slice(0, 3)
  // 07/11: pediu o painel e o link não saiu na resposta (a IA esqueceu a ferramenta ou mexeu no link): manda o link certo
  if ((ctx.link || (ultima && pedePainel(ultima.texto || ''))) && !saida.some(t => !!ctx.link && t.includes(ctx.link))) {
    const link = ctx.link || linkPainel(await garanteLinkFixo((await db.um('negocios', { id: neg.id })) || neg))
    const i = saida.findIndex(t => /\/maia\/painel|\/painel\//.test(t))
    if (i >= 0) saida.splice(i, 1)
    saida.push(/\/painel\//.test(link) ? `Teu painel (link fixo, só teu: salva nos favoritos): ${link}` : `Teu painel (pessoal, vale ${VALIDADE_DIAS} dias): ${link}`)
  }
  for (const t of saida) await mandaTexto(cv, t)
  await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
  if (maiaLocal()) for (const u of r.usadas) console.log(`  [ferramenta] ${u.nome} ${JSON.stringify(u.entrada).slice(0, 120)} → ${JSON.stringify(u.saida).slice(0, 160)}`)
  return { mensagens: saida, ferramentas: r.usadas.map(u => u.nome) }
}


// 01/12: quem está falando com a Maia (o dono ou alguém da equipe) e os stories do bolão de hoje, pro prompt
async function quemFala(neg: any, cv: any): Promise<string> {
  const { foneDono } = await import('./canal')
  const ehDono = !neg?.dono_whatsapp || foneDono(String(cv?.telefone || '')) === foneDono(neg.dono_whatsapp)
  let t = ehDono ? '' : `\nQUEM ESTÁ FALANDO AGORA: ${neg?.meta?.operacao?.nome || cv?.nome || 'alguém'}, da EQUIPE do negócio (não é o dono). ${ehLoterica(neg) ? 'Cuida da operação: bolões do dia, stories, Pix, clientes.' : 'Cuida da operação e dos clientes do dia a dia.'} Não oferece anúncio pra ela; faz o que ela pedir.`
  try {
    const B = await import('./boloes'); const h = await B.boloesDeHoje(neg)
    if (h?.itens?.length) {
      const evs = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 40 })).filter((e: any) => e.detalhe?.data === h.data && e.detalhe?.lote === 'bolao')
      // 02/12 (Zart): olhava só os 3 últimos lotes e a Maia disse "saíram 3 stories" quando foram 7. Agora conta todos de hoje
      const conta = (s: string) => evs.filter((e: any) => e.detalhe?.status === s).reduce((n: number, e: any) => n + (e.detalhe.imgs?.length || 0), 0)
      const st = evs.length ? `${conta('postado')} postado(s) hoje, ${conta('aguardando')} esperando o Postar (${[...new Set(evs.filter((e: any) => e.detalhe?.status === 'postado').map((e: any) => e.detalhe.titulo).filter(Boolean))].join('; ') || 'sem título'})` : 'nenhum montado ainda'
      t += `\nBOLÕES DE HOJE: ${h.itens.map(B.nomeCurto).join('; ')}\nSTORIES DO BOLÃO DE HOJE: ${st}`
    }
  } catch { /* sem bolões */ }
  return t
}
