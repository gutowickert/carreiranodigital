// Recado Encantado: dados e ações do painel do negócio. Protegido pela senha RECADO_PAINEL_SENHA (cabeçalho x-senha).
// 28/11/2026 (painel zerado pro teste novo de anúncios): o painel mostra só o vídeo do Papai Noel (noel/encanto), a partir do
// ponto zero (PAINEL_ZERO em lib/recado/meta-gasto.ts). Os testes de antes foram apagados do banco (backup na pasta do cliente).
// GET ?o=tudo          -> pedidos do vídeo, passos do site (funil), gasto de anúncio gravado, máquina e preço atual
// GET ?o=pedido&id=    -> um pedido com eventos, caminho no site e links do vídeo
// GET ?o=conversa&id=  -> suporte: as mensagens de uma conversa
// GET ?o=organico_seco -> o agendador do orgânico em modo seco
// POST {acao, ...}     -> ações (o trabalhador e o vigia também usam: avisa_dono, suporte_auto)
// O gasto da Meta se atualiza sozinho: cron + toda vez que o painel abre e a última leitura tem mais de 2 h.
import { NextRequest, NextResponse, after } from 'next/server'
import { recadoDb as db } from '@/lib/recado/db'
import { PRECO_NATAL, VIRADA_NATAL, precoNatal } from '@/lib/recado/config'
import { economia } from '@/lib/recado/economia'
import { sincronizaGastos, PAINEL_ZERO, PRODUTO_PAINEL } from '@/lib/recado/meta-gasto'
import { acaoOrganico, rodaAgendador } from '@/lib/recado/organico'

export const maxDuration = 60   // o atendente automático chama o Claude (11/10)
const autorizado = (req: NextRequest) => !!process.env.RECADO_PAINEL_SENHA && req.headers.get('x-senha') === process.env.RECADO_PAINEL_SENHA
const sem = { headers: { 'Cache-Control': 'no-store' } }
const U = () => process.env.NEXT_PUBLIC_SUPABASE_URL as string, K = () => process.env.SUPABASE_SERVICE_ROLE_KEY as string
const CAMPOS_PEDIDO = 'id,codigo,criado_em,personagem,pacote,preco,status,nome:crianca->>nome,responsavel:contato->>responsavel,pago_em,produzindo_em,entregue_em,forma_pagamento,taxa_gateway,custo,erro,tentativas,origem'

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: 'senha' }, { status: 401 })
  try {
    const q = req.nextUrl.searchParams
    if (q.get('o') === 'pedido') {
      const id = String(q.get('id') || '').replace(/[^a-f0-9-]/g, '')
      const [p] = await db.busca('pedidos', `id=eq.${id}&select=*`)
      if (!p) return NextResponse.json({ erro: 'não achei' }, { status: 404 })
      const eventos = await db.busca('eventos', `pedido_id=eq.${id}&order=quando.asc&select=quando,tipo`)
      const caminho = p.visitante ? await db.busca('site_eventos', `visitante=eq.${encodeURIComponent(p.visitante)}&order=quando.asc&limit=60&select=quando,evento,pagina,utm_campaign`) : []
      const links: any = {}
      for (const k of ['foto_path', 'video_path']) if (p[k]) links[k] = await db.linkAssinado(p[k], 3600).catch(() => null)
      return NextResponse.json({ pedido: p, eventos, caminho, links }, sem)
    }
    if (q.get('o') === 'organico_seco') return NextResponse.json(await rodaAgendador({ seco: true }), sem)
    if (q.get('o') === 'conversa') {
      const id = String(q.get('id') || '').replace(/[^a-f0-9-]/g, '')
      const [s] = await db.busca('suporte', `id=eq.${id}&select=*`)
      const msgs = await db.busca('suporte_msgs', `suporte_id=eq.${id}&order=quando.asc&select=quando,direcao,de,texto`)
      return NextResponse.json({ conversa: s || null, msgs }, sem)
    }
    const [per, pac] = PRODUTO_PAINEL.split('/')
    const [pedidos, maquina, gastos, ultMeta] = await Promise.all([
      db.busca('pedidos', `criado_em=gte.${PAINEL_ZERO}&personagem=eq.${per}&pacote=eq.${pac}&order=criado_em.desc&limit=2000&select=${CAMPOS_PEDIDO}`),
      db.busca('maquina', 'id=eq.1'),
      // gasto gravado: o da Meta só do vídeo do Noel; lançamento à mão (outro canal) entra sempre
      db.busca('gastos', `dia=gte.${PAINEL_ZERO.slice(0, 10)}&or=(produto.eq.${PRODUTO_PAINEL},canal.neq.meta_api)&order=dia.desc&limit=2000&select=dia,canal,campanha,produto,valor,impressoes,cliques`),
      db.busca('gastos', 'canal=eq.meta_api&order=criado_em.desc&limit=1&select=criado_em').catch(() => []),
    ])
    // os passos do site (visita, começou o formulário, enviou, clicou em pagar), desde o ponto zero
    const ev: any[] = []
    try {
      for (let o = 0; o < 60000; o += 1000) {
        const l = await db.busca('site_eventos', `quando=gte.${PAINEL_ZERO}&select=quando,visitante,evento,pagina,fonte:utm_source,campanha:utm_campaign,anuncio:utm_content&order=quando.asc&offset=${o}&limit=1000`)
        ev.push(...l); if (l.length < 1000) break
      }
    } catch (e) { console.error('recado/painel eventos', e) }
    // o gasto da Meta se atualiza sozinho: se a última leitura passou de 2 h, lê de novo depois de responder
    const ultimo = ultMeta[0]?.criado_em || null, velho = !ultimo || Date.now() - Date.parse(ultimo) > 2 * 3600e3
    const ligadoMeta = !!process.env.RECADO_META_CONTA
    if (velho && ligadoMeta) after(() => sincronizaGastos(3).catch(e => console.error('recado/painel meta', e)))
    return NextResponse.json({
      pedidos, maquina: maquina[0] || null, ev, gastos,
      preco: { agora: precoNatal(), ate: PRECO_NATAL.ate, depois: PRECO_NATAL.depois, virada: VIRADA_NATAL },
      regras: { trafegoMax: economia.trafegoMax },
      zero: PAINEL_ZERO, meta: { conta: ligadoMeta, ultima: ultimo },
      agora: new Date().toISOString(),
    }, sem)
  } catch (e: any) {
    console.error('recado/painel', e)
    return NextResponse.json({ erro: String(e.message || e).slice(0, 200) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: 'senha' }, { status: 401 })
  const b: any = await req.json()
  const num = (v: any) => { const n = +String(v ?? '').replace(',', '.'); return Number.isFinite(n) ? n : null }
  const dia = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null
  const txt = (v: any, n = 120) => String(v || '').replace(/[<>]/g, '').trim().slice(0, n)
  try {
    // o trabalhador (no computador) avisa o dono no celular quando um pedido falha (12/10)
    if (b.acao === 'avisa_dono') {
      const { avisaDono } = await import('@/lib/recado/avisa-dono')
      await avisaDono(txt(b.titulo, 80) || 'Recado Encantado', String(b.texto || '').replace(/[<>]/g, '').slice(0, 600), 'warning')
      return NextResponse.json({ ok: true })
    }
    // caixa do contato@ dentro do painel (11/10): lê o Titan, responde pelo mesmo fio, marca como lida
    if (b.acao === 'suporte_sync') {
      const { sincroniza, caixaLigada } = await import('@/lib/recado/suporte-email')
      if (!caixaLigada()) return NextResponse.json({ ok: false, semCaixa: true })
      try { return NextResponse.json({ ok: true, ...(await sincroniza()) }) } catch (e: any) { return NextResponse.json({ ok: false, erro: 'Não consegui ler a caixa: ' + String(e.message || e).slice(0, 160) }) }
    }
    // o vigia (no computador, a cada 2 min) e o painel aberto chamam isto: lê a caixa e o atendente automático responde
    if (b.acao === 'suporte_auto') {
      const { sincroniza, caixaLigada } = await import('@/lib/recado/suporte-email'), { atendeSozinho } = await import('@/lib/recado/suporte-ia')
      const lida = caixaLigada() ? await sincroniza().catch((e: any) => ({ novas: 0, erro: String(e.message || e).slice(0, 160) })) : { novas: 0, erro: 'sem caixa' }
      const ia = await atendeSozinho(3).catch((e: any) => ({ feitas: [], erro: String(e.message || e).slice(0, 160) }))
      return NextResponse.json({ ok: true, ...lida, respondidas: ia.feitas.length, erroIa: (ia as any).erro || null })
    }
    if (b.acao === 'suporte_responde') {
      const texto = String(b.texto || '').trim().slice(0, 8000), id = String(b.id || '').replace(/[^a-f0-9-]/g, '')
      if (texto.length < 2) return NextResponse.json({ erro: 'Escreve a resposta.' }, { status: 400 })
      const { responde } = await import('@/lib/recado/suporte-email')
      try { return NextResponse.json(await responde(id, texto)) } catch (e: any) { return NextResponse.json({ erro: String(e.message || e).slice(0, 200) }, { status: 500 }) }
    }
    if (b.acao === 'suporte_lido') { await db.atualiza('suporte', `id=eq.${String(b.id || '').replace(/[^a-f0-9-]/g, '')}`, { nao_lidas: 0 }); return NextResponse.json({ ok: true }) }
    if (b.acao === 'suporte_status') {
      const st = b.status === 'resolvido' ? 'resolvido' : 'aberto', id = String(b.id || '').replace(/[^a-f0-9-]/g, '')
      await db.atualiza('suporte', `id=eq.${id}`, { status: st, resolvido_em: st === 'resolvido' ? new Date().toISOString() : null })
      return NextResponse.json({ ok: true })
    }
    if (b.acao === 'gasto_add') {
      const valor = num(b.valor); if (!dia(b.dia) || valor == null) return NextResponse.json({ erro: 'dia e valor' }, { status: 400 })
      await db.insere('gastos', { dia: b.dia, canal: txt(b.canal, 30) || 'meta', campanha: txt(b.campanha), produto: txt(b.produto, 40) || null, valor, impressoes: num(b.impressoes), cliques: num(b.cliques), obs: txt(b.obs, 200) || null })
      return NextResponse.json({ ok: true })
    }
    if (b.acao === 'gasto_del') { await fetch(`${U()}/rest/v1/recado_gastos?id=eq.${+b.id}`, { method: 'DELETE', headers: { apikey: K(), Authorization: 'Bearer ' + K() } }); return NextResponse.json({ ok: true }) }
    if (b.acao === 'fixo_add') {
      const valor = num(b.valor); if (!txt(b.nome) || valor == null) return NextResponse.json({ erro: 'nome e valor' }, { status: 400 })
      await db.insere('custos_fixos', { nome: txt(b.nome), valor_mensal: valor, inicio: dia(b.inicio) || new Date().toISOString().slice(0, 10), obs: txt(b.obs, 200) || null })
      return NextResponse.json({ ok: true })
    }
    // cupons (Guto 10/10): grátis vira cortesia e entra direto na produção; pct dá desconto
    if (b.acao === 'cupom_add') {
      const codigo = txt(b.codigo, 30).toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (codigo.length < 3) return NextResponse.json({ erro: 'código com pelo menos 3 letras' }, { status: 400 })
      const tipo = b.tipo === 'pct' ? 'pct' : 'gratis', valor = tipo === 'pct' ? num(b.valor) : null
      if (tipo === 'pct' && !(valor! > 0 && valor! < 100)) return NextResponse.json({ erro: 'desconto entre 1 e 99%' }, { status: 400 })
      await db.insere('cupons', { codigo, tipo, valor, usos_max: Math.max(1, Math.min(1000, num(b.usos_max) || 1)), validade: dia(b.validade), produto: txt(b.produto, 40) || null, obs: txt(b.obs, 200) || null })
      return NextResponse.json({ ok: true })
    }
    if (b.acao === 'cupom_fim') { await db.atualiza('cupons', `codigo=eq.${encodeURIComponent(txt(b.codigo, 30))}`, { ativo: false }); return NextResponse.json({ ok: true }) }
    if (b.acao === 'fixo_fim') { await db.atualiza('custos_fixos', `id=eq.${+b.id}`, { fim: new Date().toISOString().slice(0, 10) }); return NextResponse.json({ ok: true }) }
    if (b.acao === 'meta_set') {
      const mes = dia(b.mes); if (!mes) return NextResponse.json({ erro: 'mês' }, { status: 400 })
      const linha = { mes: mes.slice(0, 8) + '01', faturamento: num(b.faturamento), pedidos: num(b.pedidos), margem_pct: num(b.margem_pct), trafego_pct: num(b.trafego_pct), obs: txt(b.obs, 200) || null }
      await fetch(`${U()}/rest/v1/recado_metas`, { method: 'POST', headers: { apikey: K(), Authorization: 'Bearer ' + K(), 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(linha) })
      return NextResponse.json({ ok: true })
    }
    // orgânico (27/10): já postei na mão / voltar a agendar / tentar de novo
    if (/^organico_/.test(b.acao)) { await acaoOrganico(b.acao, String(b.id || '').replace(/[^A-Z0-9]/g, '')); return NextResponse.json({ ok: true }) }
    const id = String(b.id || '').replace(/[^a-f0-9-]/g, '')
    const muda: any = ({ refazer: { status: 'pago', erro: null }, liberar: { status: 'entregue', entregue_em: new Date().toISOString(), erro: null }, reenviar: { status: 'revisao' }, cancelar: { status: 'cancelado' }, marcar_reembolsado: { status: 'reembolsado' } } as any)[b.acao]
    if (!muda || !id) return NextResponse.json({ erro: 'ação inválida' }, { status: 400 })
    await db.atualiza('pedidos', `id=eq.${id}`, muda)
    await db.evento(id, 'painel_' + b.acao, {})
    return NextResponse.json({ ok: true })
  } catch (e: any) { return NextResponse.json({ erro: String(e.message || e).slice(0, 200) }, { status: 500 }) }
}
