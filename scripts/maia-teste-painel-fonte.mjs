// Maia: o teste da FONTE ÚNICA do painel do dono (08/12, Guto: "em cima mostra um número e embaixo outro"). Modo local, sem
// banco de verdade nem Meta: monta um negócio com campanha no ar, campanha pausada, prêmio da vez, venda de anúncio pelo referral,
// pelo site, de anúncio sem saber qual e sem anúncio, e confere que TODOS os blocos do painel batem entre si:
//   total do topo = anúncios no ar + campanhas encerradas + "do anúncio, sem saber qual" + sem anúncio = a lista da aba Vendas
// Uso: node scripts/maia-teste-painel-fonte.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/painel-fonte'
process.env.MAIA_LOCAL = '1'; process.env.MAIA_LOCAL_PASTA = PASTA; process.chdir(RAIZ)
process.env.MAIA_GESTORA_META_PASTA = PASTA + '/meta'
delete process.env.MAIA_META_REAL; delete process.env.MAIA_GESTORA_LER_REAL
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
fs.mkdirSync(path.join(RAIZ, PASTA, 'meta'), { recursive: true })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/painel-dono.ts'))
const FU = await jiti.import(path.join(RAIZ, 'lib/maia/funil.ts'))
let ok = 0, n = 0; const c = (x, m) => { n++; if (x) ok++; console.log((x ? '✔ ' : '✘ ') + m) }
const r2 = x => Math.round(x * 100) / 100

const agora = Date.now(), min = m => new Date(agora - m * 60e3).toISOString(), dias = d => new Date(agora - d * 86400e3).toISOString()
const diaBR = iso => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10)
const hojeDia = diaBR(new Date(agora).toISOString())
if (Date.parse(hojeDia + 'T03:00:00Z') > agora - 10 * 60e3) console.log('(aviso: rodando logo depois da meia-noite; o "hoje" pode ficar vazio)')

// ---------- o negócio ----------
const neg0 = await db.insere('negocios', { nome: 'Lotérica Fonte', dono_whatsapp: '5551900000101', dono_nome: 'Rui Teste', status: 'ativo', plano: 'completa',
  meta: { ad_account_id: '999', anuncio: { site: 'https://loterica.test/bolao/?utm_source=meta&utm_medium=pago&utm_campaign=maia' } }, gestora: { chave: 'fonte' } })
const neg = await db.um('negocios', { id: neg0.id })
const peca = (gancho, status = 'no_ar') => db.insere('pecas', { negocio_id: neg.id, tipo: 'video', status, gancho, texto: 'texto', arquivo_path: `${neg.id}/${gancho.length}.mp4` })
const P1 = await peca('Mega da Virada: R$ 1 bilhão.')
const P2 = await peca('Comprou bolão pelo WhatsApp e ficou com medo de não receber a cota? Aqui tu recebe a foto da cota na hora, com teu nome')
const P3 = await peca('Joga bolão e não mora em Estrela?')
const C1 = await db.insere('campanhas', { negocio_id: neg.id, nome: 'MAIA · Lotérica Fonte · 2026-12-04', status: 'ativa', verba_dia: 15, peca_ids: [P1.id, P2.id], meta_ad_ids: ['A1', 'A2'], publico: { site: 'https://loterica.test/bolao/' }, ativada_em: dias(4) })
await db.insere('campanhas', { negocio_id: neg.id, nome: 'MAIA · Lotérica Fonte · 2026-12-01', status: 'pausada', verba_dia: 30, peca_ids: [P3.id, P1.id], meta_ad_ids: ['B1', 'B2'], publico: { site: 'https://loterica.test/bolao/' }, ativada_em: dias(7) })
await db.insere('campanhas', { negocio_id: neg.id, nome: 'MAIA · Zart · Prêmio da vez · Mega-Sena 2950', status: 'ativa', verba_dia: 15, peca_ids: [], meta_ad_ids: ['Z1'], publico: { site: 'https://loterica.test/bolao/?premio=mega-2950', premio_da_vez: { chave: 'mega-2950', jogo: 'Mega-Sena', concurso: 2950 } } })

// o gasto: o total do negócio por dia (maia_metricas_dia) e por anúncio (o que a Meta dá; no modo local, o arquivo do conector)
const ontem3 = diaBR(dias(3))
await db.insere('metricas_dia', { negocio_id: neg.id, dia: hojeDia, gasto: 30, impressoes: 1000, alcance: 800, conversas_iniciadas: 0, cliques: 40 })
await db.insere('metricas_dia', { negocio_id: neg.id, dia: ontem3, gasto: 20, impressoes: 800, alcance: 600, conversas_iniciadas: 0, cliques: 30 })
fs.writeFileSync(path.join(RAIZ, PASTA, 'meta', 'fonte.json'), JSON.stringify([
  { data: hojeDia, ad_id: 'A1', ad_name: 'Maia · A1', campaign_name: C1.nome, gasto: 10, conversas: 0 },
  { data: hojeDia, ad_id: 'A2', ad_name: 'Maia · A2', campaign_name: C1.nome, gasto: 8, conversas: 0 },
  { data: hojeDia, ad_id: 'B1', ad_name: 'Maia · B1', campaign_name: 'velha', gasto: 5, conversas: 0 },
  { data: hojeDia, ad_id: 'Z1', ad_name: 'Maia · Z1', campaign_name: 'premio', gasto: 4, conversas: 0 },
  { data: ontem3, ad_id: 'A1', ad_name: 'Maia · A1', campaign_name: C1.nome, gasto: 15, conversas: 0 },
  { data: ontem3, ad_id: 'B1', ad_name: 'Maia · B1', campaign_name: 'velha', gasto: 5, conversas: 0 },
]))

// ---------- os contatos e as vendas ----------
const lead = async (tel, d) => db.insere('leads', { negocio_id: neg.id, telefone: tel, nome: d.nome, origem: d.origem, anuncio_ref: d.ref || null, etapa: d.venda ? 'ganho' : 'conversando', criado_em: d.em, atualizado_em: d.em })
const venda = async (l, valor, em) => { await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: l.id, tipo: 'ganho', autor: 'maia', valor, criado_em: em }); await db.atualiza('leads', { id: l.id }, { etapa: 'ganho', ganho_em: em }) }
const L1 = await lead('5551988880001', { nome: 'Ana', origem: 'anuncio', ref: 'A1', em: min(6), venda: true })
await venda(L1, 50, min(5)); await venda(L1, 30, min(4))                                   // a mesma cliente comprou 2 vezes
const L2 = await lead('5551988880002', { nome: 'Bia', origem: 'anuncio', em: min(6), venda: true })
await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: L2.id, tipo: 'site', autor: 'maia', detalhe: { ref: 'ZAAAA2', anuncio: true, utm_content: 'A2' }, criado_em: min(6) })
await venda(L2, 100, min(3))                                                               // veio pelo site, com o id do anúncio
const L3 = await lead('5551988880003', { nome: 'Caio', origem: 'anuncio', ref: 'B1', em: min(6), venda: true })
await venda(L3, 40, min(3))                                                                // anúncio de campanha pausada
const L4 = await lead('5551988880004', { nome: 'Davi', origem: 'anuncio', em: min(6), venda: true })
await venda(L4, 20, min(2))                                                                // do anúncio, sem saber qual
const L5 = await lead('5551988880005', { nome: 'Eva', origem: 'organico', em: min(6), venda: true })
await venda(L5, 25, min(2))                                                                // sem anúncio
await lead('5551988880006', { nome: 'Fábio', origem: 'anuncio', ref: 'premio-da-vez:mega-2950', em: min(6) })   // prêmio da vez, sem venda
await lead('5551988880007', { nome: null, origem: 'organico', em: dias(2) })
const L9 = await lead('5551988880009', { nome: 'Iris', origem: 'anuncio', ref: 'A1', em: dias(3) })
await venda(L9, 60, dias(3))
for (const [l, t] of [[L1, '5551988880001'], [L5, '5551988880005']]) await db.insere('conversas', { negocio_id: neg.id, canal: 'cliente', telefone: t, nome: l.nome, lead_id: l.id, modo: 'ia', ultima_msg: 'oi', ultima_msg_em: min(1) })

// ---------- 1) a função pura, com a lista por anúncio e sem ela ----------
const leads = await db.lista('leads', { negocio_id: neg.id }), evs = await db.lista('lead_eventos', { negocio_id: neg.id }), camps = await db.lista('campanhas', { negocio_id: neg.id })
const todas = FU.vendasDe(leads, evs)
const fecha = (o, rot) => {
  const blocos = [...o.ativos, o.encerradas, o.sem_qual, o.sem_anuncio]
  const sv = blocos.reduce((s, b) => s + b.vendas, 0), sr = r2(blocos.reduce((s, b) => s + b.receita, 0)), sc = blocos.reduce((s, b) => s + b.conversas, 0)
  const av = o.ativos.reduce((s, b) => s + b.vendas, 0) + o.encerradas.vendas + o.sem_qual.vendas
  c(o.bate && sv === o.total.vendas && sr === o.total.receita && sc === o.total.conversas && av === o.anuncio.vendas,
    `${rot}: total ${o.total.vendas} vendas / R$ ${o.total.receita} / ${o.total.conversas} conversas = no ar + encerradas + sem saber qual + sem anúncio`)
}
{
  const [de, ate] = P.periodo('hoje')
  const o = P.origemDoPeriodo({ leads, evs, vendas: todas, anuncios: null, camps, gasto: 30, de, ate })
  fecha(o, 'sem a lista por anúncio')
  c(o.ativos.length === 0 && o.anuncio.vendas === 5 && o.sem_anuncio.vendas === 1 && o.anuncio.receita === 240, 'sem a lista: fica anúncio (5 vendas, R$ 240) e sem anúncio (1)')
}

// ---------- 2) o painel inteiro, como o dono vê ----------
const d = await P.dadosDoPainel(neg)
const numeros = {}
for (const p of ['hoje', 'semana', 'mes']) numeros[p] = await FU.numeros(neg.id, d.periodos[p].de, d.periodos[p].ate)
for (const p of ['hoje', 'semana', 'mes']) {
  const per = d.periodos[p], o = per.origem, nn = numeros[p]
  fecha(o, p)
  const lista = d.vendas.filter(v => v.ganho_em >= per.de && v.ganho_em <= per.ate)
  c(lista.length === o.total.vendas && r2(lista.reduce((s, v) => s + v.valor, 0)) === o.total.receita, `${p}: a aba Vendas lista ${lista.length} vendas, o mesmo do topo`)
  c(o.total.vendas === nn.ganhos && o.total.receita === nn.receita && o.anuncio.gasto === nn.gasto && o.total.conversas === nn.leads_novos, `${p}: bate com os números da equipe (numeros): ${nn.ganhos} vendas, R$ ${nn.receita}, R$ ${nn.gasto} investidos, ${nn.leads_novos} contatos`)
  c(o.anuncio.retorno === (o.anuncio.gasto ? r2(o.anuncio.receita / o.anuncio.gasto) : null), `${p}: retorno do anúncio = vendas do anúncio ÷ investimento (${o.anuncio.retorno})`)
  c(o.ativos.every(a => !/^an[uú]ncio\s/i.test(a.nome) && !/\d{6,}/.test(a.nome) && !/MAIA ·/.test(a.nome) && a.nome.length <= 70), `${p}: nomes curtos e legíveis (${o.ativos.map(a => a.nome).join(' | ')})`)
  const ord = o.ativos.every((a, i, xs) => !i || xs[i - 1].vendas > a.vendas || (xs[i - 1].vendas === a.vendas && xs[i - 1].conversas >= a.conversas))
  c(ord, `${p}: ordem por vendas e depois conversas`)
}
const h = d.periodos.hoje.origem
const porId = id => h.ativos.find(a => a.ids.includes(id))
c(!h.ativos.some(a => a.ids.includes('B1') || a.ids.includes('B2')), 'hoje: o anúncio da campanha pausada não aparece na lista')
c(h.encerradas.vendas === 1 && h.encerradas.receita === 40 && h.encerradas.gasto === 8, `hoje: a campanha pausada fica na linha "já encerradas" (1 venda, R$ 40, gasto R$ ${h.encerradas.gasto} = 30 − 22 dos anúncios no ar)`)
c(porId('A1')?.vendas === 2 && porId('A1')?.receita === 80 && porId('A1')?.gasto === 10 && porId('A1')?.custo_venda === 5, 'hoje: o anúncio A1 tem 2 vendas (a mesma cliente 2 vezes), R$ 80, gasto R$ 10, R$ 5 por venda')
c(porId('A2')?.vendas === 1 && porId('A2')?.receita === 100 && porId('A2')?.conversas === 1, 'hoje: a venda que veio pelo site cai no anúncio dele (A2)')
const pz = h.ativos.find(a => a.ids.includes('Z1'))
c(!!pz && pz.nome === 'Prêmio da vez: Mega-Sena 2950' && pz.conversas === 1 && pz.gasto === 4, `hoje: o prêmio da vez é uma linha só, com o contato do código do prêmio (${pz?.nome})`)
c(h.sem_qual.vendas === 1 && h.sem_qual.receita === 20 && h.sem_anuncio.vendas === 1 && h.sem_anuncio.receita === 25, 'hoje: "do anúncio, sem saber qual" (R$ 20) e "sem anúncio" (R$ 25) separados')
c(h.anuncio.receita === 240 && h.anuncio.gasto === 30 && h.anuncio.retorno === 8 && h.total.receita === 265, 'hoje: retorno R$ 240 ÷ R$ 30 = 8 (as vendas sem anúncio, R$ 25, ficam fora); total R$ 265')
c(h.ativos[0].ids.includes('A1') && h.ativos[1].ids.includes('A2'), 'hoje: A1 (2 vendas) vem antes de A2 (1 venda)')
c(d.periodos.semana.origem.ativos.find(a => a.ids.includes('A1'))?.vendas === 3, '7 dias: a venda de 3 dias atrás entra no A1')
c(Date.parse(d.periodos.semana.ate) - Date.parse(d.periodos.semana.de) < 7 * 86400e3, '"7 dias" são 7 dias (hoje e os 6 antes), não 8')
c(d.anuncios.some(a => a.id === P1.id) && d.anuncios.some(a => a.id === P2.id) && !d.anuncios.some(a => a.id === P3.id), 'vídeos no ar: só as peças das campanhas no ar (a da pausada sai)')
c(!('campanhas' in d), 'a lista técnica de campanhas saiu do painel')
const semFone = JSON.stringify({ c: d.conversas, v: d.vendas, e: d.esperando, r: d.retomadas, o: d.periodos })
c(!/5551988880/.test(semFone), 'conversas, vendas, retomadas e números não levam telefone de cliente')
c(d.serie.receita_anuncio.reduce((s, x) => s + x, 0) === 300 && d.serie.receita.reduce((s, x) => s + x, 0) === 325, 'o gráfico do retorno usa só a receita do anúncio (R$ 300 em 30 dias; total R$ 325)')
// a página usa os campos novos (e não os antigos que davam números diferentes)
const pag = fs.readFileSync(path.join(RAIZ, 'public/maia/painel/index.html'), 'utf8')
c(/p\.origem/.test(pag) && !/d\.campanhas/.test(pag) && !/fone\(/.test(pag) && /Campanhas já encerradas/.test(pag), 'a página lê a origem do período, sem a lista de campanhas e sem mostrar telefone')

console.log(`\n${ok} de ${n} conferências passaram.`)
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
process.exit(ok === n ? 0 : 1)
