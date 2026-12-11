// Recado Encantado (29/11, aprovado pelo Guto): lembrete por e-mail pra quem fez o pedido e não pagou.
// O Recado não tem WhatsApp: o e-mail do pedido é o único caminho de volta.
//   · 1º lembrete: 1 h depois do pedido (só se o pedido tem menos de 6 h; pedido mais velho espera o do dia seguinte)
//   · 2º lembrete: no dia seguinte (20 h depois do pedido e pelo menos 12 h depois do 1º). Antes dele o Pix ganha vencimento novo.
//   · no máximo 2 por pedido; nada depois de 3 dias; nunca pra teste, cortesia, irmão, navegador do dono ou preço 0
//   · para sozinho quando o pedido sai de "aguardando_pagamento" ou quando a mesma pessoa já pagou outro pedido
// Fica registrado em recado_pedidos.origem.lembretes (não repete) e em recado_eventos (tipo 'lembrete_pagamento').
// Quem chama: o vigia (pg_cron do Supabase a cada 10 min). Nunca derruba o vigia.
import { recadoDb as db } from '@/lib/recado/db'
import { enviaEmail, moldura, linkFamilia } from '@/lib/recado/email'
import { renovaVencimento } from '@/lib/recado/gateway'

const horas = (iso: any) => (Date.now() - Date.parse(iso)) / 3600e3
const reais = (v: number) => 'R$ ' + (+v).toFixed(2).replace('.', ',')
const FIM_PRECO = Date.parse('2026-12-16T00:00:00-03:00')   // o preço de lançamento do Noel vale até 15/12 (prorrogado em 10/12)

function texto(p: any, n: 1 | 2) {
  const nome = String(p.crianca?.apelido || p.crianca?.nome || 'a criança').trim()
  const prazo = p.personagem === 'noel' && Date.now() < FIM_PRECO ? ` O valor de ${reais(p.preco)} vale até 15/12.` : ''
  const sair = 'Se não quiser mais receber, é só responder NÃO.'
  if (n === 1) return {
    assunto: `O recado do Papai Noel pra ${nome} está esperando`,
    html: moldura('Falta só o pagamento', `O Papai Noel já tem tudo pra gravar o vídeo de ${nome}: o nome, a idade, a foto e o que deixou este ano especial. Assim que o pagamento confirmar, os duendes começam, e o vídeo aparece na página da família em até 4 horas.<br><br>Dá pra pagar por Pix ou cartão.${prazo}<br><br><span style="font-size:13px;color:#5f5578">${sair}</span>`, 'Pagar e liberar o vídeo', linkFamilia(p.codigo)),
  }
  return {
    assunto: `Ainda dá tempo: o vídeo do Papai Noel pra ${nome}`,
    html: moldura(`O pedido de ${nome} está guardado`, `Guardamos tudo o que tu contou sobre ${nome}. Pro Papai Noel gravar, falta só o pagamento, por Pix ou cartão, na página da família.${prazo}<br><br><span style="font-size:13px;color:#5f5578">Este é o último lembrete. ${sair}</span>`, 'Pagar e liberar o vídeo', linkFamilia(p.codigo)),
  }
}

export async function lembretesPagamento() {
  const enviados: string[] = []
  try {
    const desde = new Date(Date.now() - 3 * 86400e3).toISOString()
    const ps = await db.busca('pedidos', `status=eq.aguardando_pagamento&preco=gt.0&criado_em=gte.${desde}&select=id,codigo,criado_em,preco,personagem,pacote,crianca,contato,origem,gateway,gateway_id&order=criado_em.asc&limit=100`).catch(() => [])
    for (const p of ps as any[]) {
      const o = p.origem || {}, email = String(p.contato?.email || '').trim()
      if (!email || o.cortesia || o.irmao_de || o.dono || o.sem_lembrete) continue
      if (o.teste && !o.teste_lembrete) continue   // pedido de teste só recebe se pedir (teste do próprio lembrete)
      const ls: any[] = Array.isArray(o.lembretes) ? o.lembretes : [], h = horas(p.criado_em)
      let n: 1 | 2 | 0 = 0
      if (!ls.length && h >= 1 && h < 6) n = 1
      else if (ls.length < 2 && h >= 20 && (!ls.length || horas(ls[ls.length - 1].em) >= 12)) n = 2
      if (!n) continue
      // a mesma pessoa já pagou outro pedido depois deste: não cobra
      const outros = await db.busca('pedidos', `contato->>email=eq.${encodeURIComponent(email)}&criado_em=gt.${p.criado_em}&status=not.in.(aguardando_pagamento,cancelado)&select=id&limit=1`).catch(() => [])
      if (outros.length) { await db.atualiza('pedidos', `id=eq.${p.id}`, { origem: { ...o, sem_lembrete: 'pagou outro pedido' } }).catch(() => null); continue }
      let renovou = false
      if (n === 2 && p.gateway === 'asaas') renovou = await renovaVencimento(p.gateway_id).catch(() => false)
      const t = texto(p, n)
      const r = await enviaEmail(email, t.assunto, t.html)
      // marca mesmo se o envio falhar, pra não insistir a cada 10 min; o motivo fica no registro
      await db.atualiza('pedidos', `id=eq.${p.id}&status=eq.aguardando_pagamento`, { origem: { ...o, lembretes: [...ls, { n, em: new Date().toISOString(), enviado: !!r.enviado, ...(renovou ? { pix_renovado: true } : {}) }] } }).catch(() => null)
      await db.evento(p.id, 'lembrete_pagamento', { n, ...r, renovou }).catch(() => null)
      if (r.enviado) enviados.push(`${p.codigo}#${n}`)
    }
  } catch (e) { console.error('recado/lembrete', e) }
  return enviados
}
