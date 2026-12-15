// Maia: menu de boas-vindas com a opção de falar com gente (09/12, Lotérica do Zart: "quer oferecer pras pessoas atendimento
// humano de primeiro"). Liga por negócio em meta.atendimento.menu_inicial = { ligado: true, boas_vindas?, abre? }.
//   - 1ª mensagem do cliente que não diz o que quer ("oi", "bom dia"): sai o menu (1 = comprar bolões, 2 = falar com atendente)
//   - 1ª mensagem que já pede bolão (anúncio, código do prêmio, nome do jogo): a Maia responde direto e, no fim, lembra do 2
//   - "1": a Maia manda as opções e explica como funciona (Pix, comprovante, foto/vídeo da cota que fica no cofre)
//   - "2": a conversa vai pra equipe (modo humano, aviso no WhatsApp da operação) e o cliente pode digitar 3 pra voltar pra compra
//   - "3" (com a conversa na equipe pelo menu e ninguém da equipe tendo respondido ainda): volta pra Maia e ela manda os bolões
// Só no horário da loja (abre): fora dele a Maia atende direto. Se o "2" cair depois de fechar, não promete fila rápida.
import { maiaDb as db } from './db'
import { horaLocal, fusoDo } from './horario'

const semAc = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const H = 3600e3

export const menuLigado = (neg: any) => !!neg?.meta?.atendimento?.menu_inicial?.ligado
const cfg = (neg: any) => neg?.meta?.atendimento?.menu_inicial || {}

// a escolha do cliente: o número sozinho ("1", "1.", "opção 1", "1️⃣") ou a palavra
export function escolhaDoMenu(t: string): '1' | '2' | '3' | null {
  const s = semAc(t).replace(/[⃣️]/g, '').replace(/[.!,;:\s]+/g, ' ').trim()
  const m = s.match(/^(?:(?:a )?op(?:cao|c)? ?|numero )?([123])$/)
  if (m) return m[1] as any
  if (/^(atendente|atendimento|humano|humana|pessoa|falar com (uma )?(atendente|pessoa))$/.test(s)) return '2'
  if (/^(comprar|bolao|boloes|comprar (o |os )?bol(ao|oes)|ver (os )?bol(ao|oes))$/.test(s)) return '1'
  return null
}

// a 1ª mensagem já diz o que quer de bolão? (aí não faz sentido responder com menu)
export const jaPedeBolao = (t: string) => /\b(bol(ao|oes)|cota|mega|virada|lotofacil|quina|lotomania|dupla ?sena|timemania|dia de sorte|super ?sete|milionaria|premio|#premio|anuncio|aposta|jogo)\b/.test(semAc(t))

// a loja está aberta agora? (abre: { "1": [8.75, 18], ..., "6": [8.75, 12] }, hora decimal; sem config: seg-sex 9-18, sáb 9-12)
const ABRE_PADRAO: Record<string, [number, number]> = { 1: [9, 18], 2: [9, 18], 3: [9, 18], 4: [9, 18], 5: [9, 18], 6: [9, 12] }
export function lojaAberta(neg: any, agora = new Date()) {
  const h = horaLocal(agora, fusoDo(neg)), abre = cfg(neg).abre || ABRE_PADRAO
  const f = abre[String(h.diaSemana)]
  const x = h.hora + h.minuto / 60
  return !!f && x >= f[0] && x < f[1]
}
// quando a equipe volta ("hoje às 8h45", "amanhã às 8h45", "segunda às 8h45")
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const fmt = (x: number) => { const hh = Math.floor(x), mm = Math.round((x - hh) * 60); return mm ? `${hh}h${String(mm).padStart(2, '0')}` : `${hh}h` }
export function quandoVolta(neg: any, agora = new Date()) {
  const abre = cfg(neg).abre || ABRE_PADRAO
  const h = horaLocal(agora, fusoDo(neg)), x = h.hora + h.minuto / 60
  for (let d = 0; d < 8; d++) {
    const dia = (h.diaSemana + d) % 7, f = abre[String(dia)]
    if (!f || (d === 0 && x >= f[0])) continue
    return `${d === 0 ? 'hoje' : d === 1 ? 'amanhã' : SEMANA[dia]} a partir das ${fmt(f[0])}`
  }
  return 'no próximo horário de atendimento'
}

export function textoMenu(neg: any) {
  const bv = String(cfg(neg).boas_vindas || '').trim() || `Oi! Seja bem-vindo à ${neg?.nome || 'lotérica'}.`
  return `${bv}\n\nDigite *1* para comprar bolões\nDigite *2* para falar com uma de nossas atendentes`
}
export const RODAPE = 'Se preferir falar com uma de nossas atendentes, é só digitar *2*.'
export function textoAtendente(neg: any, agora = new Date()) {
  return lojaAberta(neg, agora)
    ? 'Ok, já estamos te transferindo! Favor aguardar um momentinho: estamos com fila de espera rápida e já vamos te atender.\n\nOu digite *3* para avançar para a compra de bolões.'
    : `Ok, já passei tua mensagem pras nossas atendentes. Agora a loja está fechada: elas te respondem ${quandoVolta(neg, agora)}.\n\nSe quiser já garantir teu bolão agora, digite *3*.`
}
export const DICA_BOLOES = 'O CLIENTE ESCOLHEU NO MENU: comprar bolões. Começa com "Ok, vou te enviar as nossas opções!" e manda AGORA as opções que estão à venda, uma por linha, cada uma com o jogo, quantos jogos e números e o preço da cota (não pergunta de novo o que ele quer e não deixa pra depois). Depois explica em poucas linhas como funciona: ele escolhe, paga pelo Pix, manda o comprovante aqui, e a equipe manda a foto ou o vídeo da cota impressa, que fica guardada no cofre da lotérica.'

// a nossa última mensagem ofereceu o menu (ou o 2 no rodapé, ou o 3 depois da passagem) nas últimas 24 h?
export function ofereceu(msgs: any[], numero: '1' | '2' | '3') {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]
    if (m.autor === 'cliente') continue
    if (m.autor !== 'maia') return false
    if (Date.now() - Date.parse(m.criado_em) > 24 * H) return false
    if (new RegExp(`digit(e|ar) \\*?${numero}\\*?`).test(semAc(m.texto))) return true
    if (/^\(imagem\)/.test(String(m.texto || ''))) continue
    return false
  }
  return false
}

// a conversa foi pra equipe pelo "2" do menu e ninguém da equipe respondeu ainda? (aí o "3" devolve pra Maia)
export async function passouPeloMenu(cv: any) {
  const ev = (await db.lista('eventos', { negocio_id: cv.negocio_id, tipo: 'modo_humano' }, { ordem: 'criado_em', desc: true, limite: 30 })).find((e: any) => e.detalhe?.conversa_id === cv.id)
  if (!ev || !/^menu:/.test(String(ev.detalhe?.motivo || ''))) return false
  const msgs = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em', desc: true, limite: 30 })
  return !msgs.some((m: any) => (m.autor === 'dono' || m.autor === 'equipe') && m.criado_em > ev.criado_em)
}

// 15/12 (Guto: "se o cliente escolher falar com o time e a Amanda não responder em 5 minutos, a Maia volta e oferece os bolões"):
// roda a cada minuto (app/api/maia/espera-atendente, cron da Vercel). Pega as conversas que foram pra equipe pelo "2" do menu há
// 5 min ou mais (até 3 h), ainda em modo humano, sem nenhuma mensagem da equipe depois da passagem e que ainda não voltaram:
// volta a conversa pra Maia, manda as opções de bolões e avisa a operação que não precisa mais atender esse.
export const ESPERA_ATENDENTE_MIN = 5
export const TEXTO_VOLTA = 'Nossas atendentes estão ocupadas neste momento. Pra tu não ficar esperando, vou te enviar nossas opções de bolões:'
export async function esperaAtendente(agora = new Date(), opc: { seco?: boolean } = {}) {
  const negs = (await db.lista('negocios')).filter((n: any) => menuLigado(n) && !['cancelado', 'pausado'].includes(n.status))
  const feitos: any[] = []
  const desde = new Date(agora.getTime() - 3 * H).toISOString(), ate = new Date(agora.getTime() - ESPERA_ATENDENTE_MIN * 60e3).toISOString()
  for (const neg of negs) {
    const evs = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'modo_humano' }, { ordem: 'criado_em', desc: true, limite: 40 }))
      .filter((e: any) => /^menu:/.test(String(e.detalhe?.motivo || '')) && e.criado_em >= desde && e.criado_em <= ate)
    const vistas = new Set<string>()
    for (const ev of evs) {
      const cid = ev.detalhe?.conversa_id; if (!cid || vistas.has(cid)) continue; vistas.add(cid)
      try {
        const cv = await db.um('conversas', { id: cid })
        if (!cv || cv.modo !== 'humano') continue
        const ms = await db.lista('msgs', { conversa_id: cid }, { ordem: 'criado_em' })
        if (ms.some((m: any) => (m.autor === 'dono' || m.autor === 'equipe') && m.criado_em > ev.criado_em)) continue   // a equipe já respondeu
        const devolvida = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'conversa_devolvida' }, { ordem: 'criado_em', desc: true, limite: 30 }))
          .some((e: any) => e.detalhe?.conversa_id === cid && e.criado_em > ev.criado_em)
        if (devolvida) continue
        const textoCliente = ms.filter((m: any) => m.autor === 'cliente').slice(-4).map((m: any) => String(m.texto || '')).join(' ')
        if (opc.seco) { feitos.push({ negocio: neg.nome, conversa: cid, seco: true }); continue }
        const { mandaTexto, conversaDaOperacao } = await import('./canal')
        await db.atualiza('conversas', { id: cid }, { modo: 'ia' })
        await db.evento('conversa_devolvida', neg.id, { conversa_id: cid, motivo: `menu: ${ESPERA_ATENDENTE_MIN} min sem resposta da equipe`, por: 'sistema' })
        await mandaTexto(cv, TEXTO_VOLTA)
        const { mandaFotosDosBoloes } = await import('./boloes')
        const fotos = await mandaFotosDosBoloes(neg, { ...cv, modo: 'ia' }, TEXTO_VOLTA, textoCliente).catch(() => 0)
        if (!fotos) await mandaTexto(cv, 'Me conta qual jogo tu procuras que eu já te passo as cotas que temos.')
        const lead = cv.lead_id ? await db.um('leads', { id: cv.lead_id }).catch(() => null) : null
        const fone = String(lead?.telefone || cv.telefone || '').replace(/\D/g, '')
        await mandaTexto(await conversaDaOperacao(neg), `${lead?.nome || 'O cliente'} (${fone.length >= 4 ? 'final ' + fone.slice(-4) : 'sem número'}) pediu atendente e ninguém respondeu em ${ESPERA_ATENDENTE_MIN} min: voltei a atender e mandei os bolões. Se quiserem assumir, é só responder ele.`).catch(() => null)
        feitos.push({ negocio: neg.nome, conversa: cid, fotos })
      } catch (e: any) { feitos.push({ negocio: neg.nome, conversa: cid, erro: String(e?.message || e).slice(0, 200) }) }
    }
  }
  return feitos
}
