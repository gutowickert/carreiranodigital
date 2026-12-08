// Maia: a análise dos anúncios que levam pro SITE (08/12, Lotérica do Zart). Modo local, sem banco, sem Meta, sem WhatsApp.
//   O caso real: os anúncios levam pra página /bolao e de lá a pessoa toca no WhatsApp; a Meta conta 0 "conversas" (ninguém
//   abriu o WhatsApp direto do anúncio) e a análise mandava pausar os anúncios que vendiam. Agora:
//   - o contato é do anúncio pelo id que veio do site (utm_content no evento 'site' do lead) ou pelo referral da Meta
//   - conversas = os contatos que a Maia viu chegar daquele anúncio; vendas e receita = eventos 'ganho' desses contatos
//   - custo por conversa e por venda saem por anúncio
//   - anúncio com venda nos últimos 7 dias nunca é mandado pausar (nem pelo ROI)
//   - anúncio de site antes de ~10 vendas: só pausa se a etapa antes da compra (a conversa) falha
// Uso: node scripts/maia-teste-trafego-site.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/trafego-site'
process.env.MAIA_LOCAL = '1'; process.env.MAIA_LOCAL_PASTA = PASTA; process.env.MAIA_GESTORA_META_PASTA = PASTA + '/meta'
process.env.MAIA_SEM_AVISO = '1'; process.chdir(RAIZ)
delete process.env.MAIA_META_REAL; delete process.env.MAIA_GESTORA_LER_REAL; delete process.env.MAIA_TESTE_LOCAL
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const R = await jiti.import(path.join(RAIZ, 'lib/maia/relatorios.ts'))
const C = await jiti.import(path.join(RAIZ, 'lib/maia/relatorios-conta.ts'))
const F = await jiti.import(path.join(RAIZ, 'lib/maia/funil-anuncio.ts'))
let ok = 0, n = 0; const c = (x, m, extra = '') => { n++; if (x) ok++; console.log((x ? '✔ ' : '✘ ') + m + (x || !extra ? '' : '  → ' + extra)) }
const D = 86400e3, agora = Date.now(), dias = k => new Date(agora - k * D).toISOString(), dia = k => dias(k).slice(0, 10)

// 1) o negócio (site do anúncio, meta de CPA baixa de propósito: R$ 10) e a campanha de site com 3 anúncios, no ar há 10 dias
const site = 'https://lotericadozart.com.br/bolao/?utm_source=meta&utm_medium=pago&utm_campaign=maia-zart&utm_content={{ad.id}}'
const neg = await db.insere('negocios', { nome: 'Lotérica Teste', dono_whatsapp: '5500077700001', status: 'ativo', plano: 'completa', verba_dia: 20,
  meta: { anuncio: { site }, ad_account_id: 'act_77' }, contexto: { trafego: { cpa_meta: 10, ciclo_venda_dias: 1 } } })
const pecas = []
for (const g of ['Bolão da Virada com a turma', 'Cota a partir de R$ 20', 'Mega acumulada']) pecas.push(await db.insere('pecas', { negocio_id: neg.id, tipo: 'anuncio_video', status: 'no_ar', titulo: g, gancho: g }))
await db.insere('campanhas', { negocio_id: neg.id, nome: 'MAIA · site', status: 'ativa', verba_dia: 20, publico: { site }, meta_campaign_id: 'C1', meta_ad_ids: ['AD1', 'AD2', 'AD3'], peca_ids: pecas.map(p => p.id), ativada_em: dias(10), criado_em: dias(10) })

// 2) a Meta (arquivo do modo local): gasto por anúncio e "conversas" = 0 em todos (o anúncio leva pro site)
const linhas = []
for (let k = 1; k <= 9; k++) {
  linhas.push({ data: dia(k), ad_id: 'AD1', ad_name: 'MAIA · site · v1', campaign_name: 'MAIA · site', gasto: 60 / 9, conversas: 0 })
  linhas.push({ data: dia(k), ad_id: 'AD2', ad_name: 'MAIA · site · v2', campaign_name: 'MAIA · site', gasto: 70 / 9, conversas: 0 })
  linhas.push({ data: dia(k), ad_id: 'AD3', ad_name: 'MAIA · site · v3', campaign_name: 'MAIA · site', gasto: 20 / 9, conversas: 0 })
}
fs.mkdirSync(path.join(RAIZ, PASTA, 'meta'), { recursive: true })
fs.writeFileSync(path.join(RAIZ, PASTA, 'meta', '77.json'), JSON.stringify(linhas))

// 3) os contatos que vieram pelo site (o evento 'site' que a Maia grava ao ler o #Z…, com o id do anúncio no utm_content)
async function contato(nome, ad, k, extra = {}) {
  const l = await db.insere('leads', { negocio_id: neg.id, nome, telefone: '55519888' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0'), origem: 'anuncio', anuncio_ref: null, etapa: 'conversando', criado_em: dias(k), ...extra })
  await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: l.id, tipo: 'site', autor: 'maia', detalhe: { ref: 'Z' + nome.slice(0, 5).toUpperCase(), anuncio: true, utm_campaign: 'maia-zart', utm_content: ad }, criado_em: dias(k) })
  return l
}
const venda = async (l, valor, k) => { await db.atualiza('leads', { id: l.id }, { etapa: 'ganho', valor, ganho_em: dias(k) }); await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: l.id, tipo: 'ganho', autor: 'dono', valor, detalhe: { produto: 'cota' }, criado_em: dias(k) }) }
// AD1: 3 conversas e 2 vendas (R$ 50 e R$ 40), as vendas há 2 dias
const a1 = await contato('Ana', 'AD1', 3), a2 = await contato('Bia', 'AD1', 3), a3 = await contato('Caio', 'AD1', 2)
await venda(a1, 50, 2); await venda(a2, 40, 2)
// AD3: 2 conversas, nenhuma venda ainda (a conversa chega, a venda ainda não)
await contato('Duda', 'AD3', 4); await contato('Edu', 'AD3', 3)
// AD2: ninguém chegou dele (gastou R$ 70 em 9 dias)

// 4) de qual anúncio cada contato veio
const evA1 = await db.lista('lead_eventos', { lead_id: a1.id })
c(F.anuncioDoLead(a1, evA1)?.id === 'AD1' && F.anuncioDoLead(a1, evA1)?.pelo_site === true, 'o contato que veio do site é do anúncio do utm_content (AD1)')
c(F.anuncioDoLead({ id: 'x', anuncio_ref: '999', criado_em: dias(1) }, [])?.id === '999', 'quem veio direto do anúncio pro WhatsApp vale o referral da Meta')
c(F.anuncioDoLead({ id: 'y' }, [{ tipo: 'site', lead_id: 'y', detalhe: { anuncio: false, utm_content: 'AD1' } }]) === null, 'visita do site que não veio do anúncio (Instagram) não é de anúncio nenhum')

// 5) a análise de verdade (dadosDaAnalise lê o banco local e a Meta do arquivo)
const d = await R.dadosDaAnalise(neg, dias(2), new Date(agora).toISOString(), new Date(agora), { semSazonal: true })
const ad = Object.fromEntries(d.anuncios.map(a => [a.id, a]))
c(ad.AD1 && ad.AD1.site === true, 'AD1 é anúncio de site')
c(ad.AD1?.conversas === 3, `AD1: 3 conversas (as da Maia, não as 0 da Meta) (deu ${ad.AD1?.conversas})`)
c(ad.AD1?.vendas === 2 && ad.AD1?.receita === 90 && ad.AD1?.vendas_7d === 2, `AD1: 2 vendas, R$ 90, as 2 nos últimos 7 dias (deu ${ad.AD1?.vendas}, ${ad.AD1?.receita}, ${ad.AD1?.vendas_7d})`)
c(ad.AD1?.custo_conversa === 20 && ad.AD1?.custo_venda === 30, `AD1: R$ 20 por conversa e R$ 30 por venda (deu ${ad.AD1?.custo_conversa}, ${ad.AD1?.custo_venda})`)
const av = Object.fromEntries((await R.avaliaAnuncios(neg, dias(30), new Date(agora).toISOString(), new Date(agora))).map(a => [a.id, a]))
c(av.AD1?.conversas === 3 && av.AD1?.vendas === 2 && av.AD1?.custo_venda === 30 && av.AD1?.nome === 'Bolão da Virada com a turma', 'avaliaAnuncios (pro painel): a mesma conta por anúncio, com o nome limpo')
const pausar = d.decisao.sugestoes.filter(s => s.tipo === 'pausar').map(s => s.anuncio)
c(!pausar.includes('AD1'), 'anúncio de site com 3 conversas e 2 vendas NÃO é marcado pra pausar (mesmo com R$ 30 por venda e a meta de R$ 10)', JSON.stringify(d.decisao.sugestoes))
c(!pausar.includes('AD3'), 'AD3 (2 conversas, sem venda ainda, menos de 10 vendas no total): não pausa, a etapa antes da compra está funcionando', JSON.stringify(d.decisao.sugestoes))
c(pausar.includes('AD2') && /nenhuma conversa chegou pelo anúncio/.test(d.decisao.sugestoes.find(s => s.anuncio === 'AD2')?.motivo || ''), 'AD2 (R$ 70 em 10 dias e nenhuma conversa): esse sim, a etapa falhou', JSON.stringify(d.decisao.sugestoes))
c(d.conversas === d.contatos && d.conversas > 0, `o total de conversas do negócio de site são os contatos do anúncio (não as 0 da Meta) (deu ${d.conversas})`)
const texto = C.textoAnalise(d)
c(!/0 conversas/.test(texto), 'o texto da análise não diz "0 conversas"', texto)

// 6) a regra pura (relatorios-conta.ts)
const sec = { nome: 'receberam proposta ou orçamento', etapa: 'proposta', padrao: true }
const base = (id, x) => ({ id, nome: id, campanha_id: 'c1', verba_dia: 20, campanha_ativa: true, inicio: dias(10), gasto: 100, conversas: 0, contatos: 0, secundaria: 0, vendas: 0, receita: 0, ...x })
let r = C.decide({ anuncios: [base('wa', { vendas: 2, receita: 60, gasto: 100, vendas_7d: 1 })], vendas_historico: 5, ciclo: 7, teto: 60, agora, secundaria: sec, cpa_meta: 20 })
c(!r.sugestoes.some(s => s.tipo === 'pausar'), 'qualquer anúncio com venda nos últimos 7 dias não é pausado pelo ROI')
r = C.decide({ anuncios: [base('wa', { vendas: 2, receita: 60, gasto: 100, vendas_7d: 0 })], vendas_historico: 5, ciclo: 7, teto: 60, agora, secundaria: sec, cpa_meta: 20 })
c(r.sugestoes.some(s => s.tipo === 'pausar'), 'sem venda nos últimos 7 dias, o ROI ruim continua sugerindo pausar (regra de antes)')
r = C.decide({ anuncios: [base('s', { site: true, sem_atribuicao: true, gasto: 300 })], vendas_historico: 0, ciclo: 1, teto: 60, agora, secundaria: sec, cpa_meta: 10 })
c(!r.sugestoes.some(s => s.tipo === 'pausar'), 'anúncio de site sem o id no link (não dá pra saber quem veio dele): nunca é pausado')
r = C.decide({ anuncios: [base('s', { site: true, conversas: 3, contatos: 3, gasto: 300 })], vendas_historico: 12, ciclo: 1, teto: 60, agora, secundaria: sec, cpa_meta: 10 })
c(r.sugestoes.some(s => s.tipo === 'pausar' && s.anuncio === 's'), 'com 10+ vendas o julgamento é pela venda: anúncio de site com conversa e sem venda, passado o ciclo, pode ser pausado')

fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
console.log(`${ok}/${n}`); process.exit(ok === n ? 0 : 1)
