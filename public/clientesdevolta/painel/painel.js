// Painel do Clientes de Volta (13/12/2026), no jeito do painel do Recado (public/recado/painel/index.html).
// Um seletor de período no topo (Hoje, Ontem, 7 dias, 30 dias, Tudo) vale pra tela toda e fica na URL (?p=).
// O banco vem inteiro numa leitura (/api/clientesdevolta/painel?o=tudo) e as contas por período são feitas aqui;
// a Meta é lida ao vivo por período (?o=meta&de=&ate=). Pedido de teste, aluno de teste e de demonstração ficam fora de tudo.
// a senha é a mesma do painel do Recado: se o Recado já está aberto neste navegador, entra direto. Sair grava vazio (não volta a usar a do Recado).
var SENHA = ''; try { var s0 = localStorage.getItem('cdv_painel_senha'); SENHA = s0 !== null ? s0 : (localStorage.getItem('painel_senha') || '') } catch (e) {}
try { localStorage.setItem('cdv_eu', '1') } catch (e) {}   // quem abre o painel não entra nas contas do site (rastro.js)
var D = null, CP = {}, filtroPed = 'todos', carregando = false
var $ = function (i) { return document.getElementById(i) }
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
var R = function (v) { return 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }
var RV = function (v) { return '<small>R$</small>' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }
var N = function (v) { return (+v || 0).toLocaleString('pt-BR') }
var P = function (a, b) { return b ? (Math.round(a / b * 1000) / 10).toLocaleString('pt-BR') + '%' : '—' }
var X = function (v) { return (Math.round(v * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'x' }
var FUSO = { timeZone: 'America/Sao_Paulo' }
var diaBR = function (t) { return new Date(t).toLocaleDateString('sv-SE', FUSO) }
var dm = function (d) { return d.split('-').reverse().slice(0, 2).join('/') }
var hora = function (t) { return new Date(t).toLocaleTimeString('pt-BR', Object.assign({ hour: '2-digit', minute: '2-digit' }, FUSO)) }
var dataHora = function (t) { return new Date(t).toLocaleString('pt-BR', Object.assign({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }, FUSO)) }
function quando(t) { var m = (Date.now() - new Date(t)) / 60000; return m < 1 ? 'agora' : m < 60 ? 'há ' + Math.round(m) + ' min' : m < 1440 ? 'há ' + Math.round(m / 60) + ' h' : dataHora(t) }
function toast(msg, ruim) { var t = $('toast'); t.textContent = msg; t.className = ruim ? 'ruim' : ''; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true }, 3500) }

// ---- período ----
var PRESETS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'], ['30d', '30 dias'], ['tudo', 'Tudo']]
var NOME_PER = { hoje: 'Hoje', ontem: 'Ontem', '7d': 'Últimos 7 dias', '30d': 'Últimos 30 dias', tudo: 'Tudo' }
var PER = { p: 'hoje' }
;(function () { var p = new URLSearchParams(location.search).get('p'); if (p && NOME_PER[p]) PER.p = p })()
function somaDias(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
function hojeDia() { return diaBR(Date.now()) }
function zeroDia() { return D ? D.regras.zero : '2026-12-12' }
function periodo() {
  var hj = hojeDia(), z = zeroDia(), p = PER.p, de, ate = hj
  if (p === 'hoje') de = hj
  else if (p === 'ontem') de = ate = somaDias(hj, -1)
  else if (p === '7d') de = somaDias(hj, -6)
  else if (p === '30d') de = somaDias(hj, -29)
  else de = z
  if (de < z) de = z
  var vazio = de > ate
  var faixa = vazio ? 'antes de ' + dm(z) : de === ate ? dm(de) : dm(de) + ' a ' + dm(ate)
  var etiqueta = (p === 'hoje' || p === 'ontem') ? NOME_PER[p] + ', ' + faixa : p === 'tudo' ? 'Tudo, desde ' + dm(de) : NOME_PER[p] + ' · ' + faixa
  return { p: p, de: de, ate: ate, vazio: vazio, etiqueta: etiqueta, chave: de + '|' + ate }
}
function tagPer(P0) { return '<span class="tag">' + esc(P0.etiqueta) + '</span>' }
function desenhaBarra() {
  var P0 = periodo()
  $('barraPer').innerHTML = '<div class="seg" role="group" aria-label="Período">' + PRESETS.map(function (x) { return '<button type="button" data-act="per" data-v="' + x[0] + '" aria-pressed="' + (PER.p === x[0]) + '">' + x[1] + '</button>' }).join('') + '</div>'
    + '<span class="mostra">Mostrando: <b>' + esc(P0.etiqueta) + '</b></span>'
}
function mudaPer(p) {
  PER.p = p
  try { var q = new URLSearchParams(location.search); q.set('p', p); history.replaceState(null, '', location.pathname + '?' + q.toString()) } catch (e) {}
  desenhaBarra(); desenha()
  var P1 = periodo(); if (D && !P1.vazio && !CP[P1.chave]) meta(P1).then(desenha)
}

// ---- dados ----
function api(q) {
  return fetch('/api/clientesdevolta/painel' + q, { headers: { 'x-senha': SENHA }, cache: 'no-store' })
    .then(function (r) { if (r.status === 401) throw { senha: true }; return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'erro ' + r.status); return j }) })
}
function meta(P0) {
  return api('?o=meta&de=' + P0.de + '&ate=' + P0.ate).catch(function (e) { return { ok: false, erro: (e && e.message) || 'sem conexão com a Meta agora' } })
    .then(function (j) { j = j || {}; j.em = Date.now(); CP[P0.chave] = j })
}
function mostraLogin(msg) { $('app').hidden = true; $('login').hidden = false; $('lerro').textContent = msg || ''; setTimeout(function () { $('senha').focus() }, 30) }
function carrega(manual) {
  if (carregando) return; carregando = true; $('bAtualiza').classList.add('gira')
  api('?o=tudo').then(function (d) {
    var primeira = !D
    D = d; $('login').hidden = true; $('app').hidden = false
    if (primeira) desenhaBarra()
    if (manual) CP = {}
    desenha()
    var P0 = periodo()
    return P0.vazio ? null : meta(P0).then(desenha)
  }).catch(function (e) {
    if (e && e.senha) { SENHA = ''; try { localStorage.setItem('cdv_painel_senha', '') } catch (x) {} mostraLogin(manual ? 'Senha errada.' : ''); return }
    toast('Não consegui carregar: ' + (e.message || e), true)
  }).then(function () { carregando = false; $('bAtualiza').classList.remove('gira') })
}

// ---- regras ----
var noPer = function (t, de, ate) { if (!t) return false; var d = diaBR(t); return d >= de && d <= ate }
var real = function (p) { return !p.teste }
var pago = function (p) { return real(p) && p.status === 'pago' && !!p.pago_em }
var levouExtra = function (p) { return p.tipo === 'bump' || p.bump }
var STATUS = { aguardando_pagamento: ['Esperando pagamento', 'info'], pago: ['Pago', 'bom'], cancelado: ['Cancelado', ''], reembolsado: ['Reembolsado', 'ruim'] }
var FORMA = { PIX: 'Pix', CREDIT_CARD: 'Cartão', BOLETO: 'Boleto', DEBIT_CARD: 'Débito' }
// a Meta do período (ou null se não deu pra ler)
function metaDe(P0) { var c = CP[P0.chave]; return c && c.ok ? c : null }
function somaMeta(m) {
  var t = { gasto: 0, impressoes: 0, cliques: 0, cliquesLink: 0, visitas: 0, checkoutsMeta: 0, comprasMeta: 0 }
  ;(m ? m.dias : []).forEach(function (d) { for (var k in t) t[k] += +d[k] || 0 })
  return t
}
function numeros(de, ate, P0) {
  var checkouts = D.pedidos.filter(function (p) { return real(p) && p.tipo !== 'bump' && noPer(p.criado_em, de, ate) })
  var vendas = D.pedidos.filter(function (p) { return pago(p) && noPer(p.pago_em, de, ate) })
  var vendasProd = vendas.filter(function (p) { return p.tipo !== 'bump' })
  var soma = function (l, f) { return l.reduce(function (s, p) { return s + f(p) }, 0) }
  var fat = soma(vendas, function (p) { return p.preco }), taxa = soma(vendas, function (p) { return +p.taxa || 0 })
  var semTaxa = vendas.filter(function (p) { return p.taxa == null }).length
  var iaReal = 0, iaFora = 0
  D.iaDia.forEach(function (x) { if (x.dia >= de && x.dia <= ate) { if (x.fora) iaFora += x.usd; else iaReal += x.usd } })
  var m = P0 ? metaDe(P0) : null, mt = somaMeta(m)
  var reemb = D.pedidos.filter(function (p) { return real(p) && p.status === 'reembolsado' && noPer(p.pago_em || p.criado_em, de, ate) })
  return {
    checkouts: checkouts, vendas: vendas, vendasProd: vendasProd, extras: vendas.filter(levouExtra).length,
    fat: fat, taxa: taxa, semTaxa: semTaxa, imposto: fat * D.regras.impostoPct / 100,
    ia: iaReal * D.regras.dolar, iaFora: iaFora * D.regras.dolar, meta: m, mt: mt, gasto: m ? mt.gasto : null, reemb: reemb
  }
}

// ---- desenho ----
function desenha() {
  if (!D) return
  var P0 = periodo(), T = numeros(P0.de, P0.ate, P0), c = CP[P0.chave]
  $('atualizado').textContent = 'Produto de R$ ' + D.regras.preco + ' · atualizado às ' + hora(D.agora) + ' · ' + (P0.vazio ? 'período antes do lançamento' : !c ? 'lendo os anúncios...' : c.ok ? 'anúncios lidos ' + quando(c.em) : 'gasto da Meta indisponível')
  var h = avisos(P0, T)
  if (P0.vazio) h += '<p class="nota">O painel começa em <b>' + dm(zeroDia()) + '</b> (o dia em que o produto entrou no ar). O período escolhido é todo antes disso. Escolha outro período lá em cima.</p>'
  var g = T.gasto, cpa = g != null && T.vendasProd.length ? g / T.vendasProd.length : null
  var lucro = T.fat - T.taxa - T.imposto - T.ia - (g || 0)
  h += '<section class="hero"><div class="t"><b>' + esc(P0.etiqueta) + '</b><span>vendas pagas e gasto de anúncio nesse período</span></div><div class="ks">'
    + kh('Vendas', N(T.vendasProd.length), T.checkouts.length + ' checkout(s) · ' + T.extras + ' com o extra')
    + kh('Faturamento', RV(T.fat), T.vendas.length ? 'média ' + R(T.fat / T.vendas.length) + ' por venda' : 'nenhuma venda no período')
    + kh('Gasto em anúncio', g != null ? RV(g) : '—', g != null ? (g && T.fat ? 'cada R$ 1 trouxe ' + R(T.fat / g) : 'campanha do Clientes de Volta') : 'gasto indisponível agora')
    + kh('Lucro', RV(lucro), g != null ? 'depois de anúncio, taxas, imposto e IA' : 'sem o anúncio (indisponível)')
    + '</div></section>'
  h += '<div class="grid g2">' + caixaFunil(P0, T) + caixaDinheiro(P0, T, lucro, cpa) + '</div>'
  h += caixaAnuncios(P0, T)
  h += caixaAlunos(P0, T)
  h += '<div class="grid g2b">' + caixaPedidos(P0) + caixaDias(P0) + '</div>'
  $('corpo').innerHTML = h
}
function kh(r, v, s) { return '<div class="k"><span>' + r + '</span><b>' + v + '</b><em>' + esc(s) + '</em></div>' }

function avisos(P0, T) {
  var a = [], c = CP[P0.chave]
  if (c && !c.ok && !P0.vazio) a.push(['at', 'Gasto da Meta indisponível agora', String(c.erro || '').slice(0, 160) + '. O resto do painel (pedidos, vendas, alunos) está certo; só o anúncio fica de fora das contas.'])
  if (T.semTaxa) a.push(['at', T.semTaxa + ' venda(s) sem a taxa do Asaas anotada', 'A taxa entra como R$ 0 nessas vendas até o Asaas informar.'])
  if (T.reemb.length) a.push(['ruim', T.reemb.length + ' pedido(s) reembolsado(s) no período', T.reemb.map(function (p) { return p.codigo }).join(', ') + '. Ficam fora do faturamento.'])
  return a.length ? '<div class="avisos"><p class="secao">Precisa de atenção</p>' + a.map(function (x) { return '<div class="aviso ' + x[0] + '">' + esc(x[1]) + '<small>' + esc(x[2]) + '</small></div>' }).join('') + '</div>' : ''
}

function caixaFunil(P0, T) {
  var m = T.meta, mt = T.mt, temMeta = !!m, temVis = temMeta && mt.visitas > 0
  var et = []
  if (temMeta) et.push(['Viram o anúncio', 'impressões na Meta', mt.impressoes, null, ''])
  if (temMeta) et.push(['Clicaram no link', 'cliques no link do anúncio', mt.cliquesLink, mt.impressoes, 'das impressões'])
  if (temVis) et.push(['Abriram a página', 'visitas contadas pela Meta', mt.visitas, mt.cliquesLink, 'dos cliques'])
  var antes = temVis ? mt.visitas : temMeta ? mt.cliquesLink : null
  et.push(['Foram pro checkout', 'pedidos criados (Pix ou cartão)', T.checkouts.length, antes, temVis ? 'das visitas' : temMeta ? 'dos cliques' : ''])
  et.push(['Pagaram', 'vendas confirmadas', T.vendasProd.length, T.checkouts.length, 'dos checkouts'])
  et.push(['Levaram o extra', cmpExtra(), T.extras, T.vendasProd.length, 'das vendas'])
  // a barra é em escala de raiz (impressões são muito maiores que vendas; assim todas as etapas aparecem)
  var topo = Math.sqrt(Math.max.apply(null, et.map(function (e) { return e[2] }).concat([1])))
  var h = '<section class="box"><h2>Caminho até a venda ' + tagPer(P0) + '<small>quantas pessoas chegaram em cada passo</small></h2><div class="funil">'
  et.forEach(function (e, i) {
    h += '<div class="fe"><div class="nm">' + e[0] + '<small>' + esc(e[1]) + '</small></div><div class="tr"><i class="' + (i === et.length - 1 ? 'cl' : '') + '" style="width:' + (e[2] ? Math.max(2, Math.sqrt(e[2]) / topo * 100) : 0) + '%"></i></div>'
      + '<div class="q"><b>' + N(e[2]) + '</b><em>' + (e[3] == null ? '&nbsp;' : P(e[2], e[3]) + ' ' + e[4]) + '</em></div></div>'
  })
  h += '</div>'
  if (!temMeta) h += '<p class="nota" style="margin-top:12px">Sem a leitura da Meta agora: impressões, cliques e visitas aparecem quando o gasto estiver disponível.</p>'
  else if (!temVis) h += '<p class="nota" style="margin-top:12px">A Meta não contou visitas à página nesse período, então o funil vai do clique direto pro checkout.</p>'
  return h + '</section>'
}
function cmpExtra() { return D.regras.bump.nome + ' (R$ ' + D.regras.bump.preco + ')' }

function caixaDinheiro(P0, T, lucro, cpa) {
  var g = T.gasto, linha = function (n, sub, v, menos) { return '<div class="' + (menos ? 'menos' : '') + '"><span>' + n + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><b>' + (v == null ? '—' : (menos ? '- ' : '') + R(v)) + '</b></div>' }
  var h = '<section class="box"><h2>Dinheiro ' + tagPer(P0) + '<small>do faturamento até o lucro</small></h2><div class="conta">'
    + linha('Faturamento bruto', T.vendas.length + ' venda(s) paga(s), com o extra', T.fat)
    + linha('Taxa do Asaas', 'a taxa real de cada pagamento' + (T.semTaxa ? ' (' + T.semTaxa + ' sem taxa ainda)' : ''), T.taxa, true)
    + linha('Imposto estimado', D.regras.impostoPct.toLocaleString('pt-BR') + '% do faturamento', T.imposto, true)
    + linha('Custo da IA', 'conversas dos alunos com a Maia (US$ a R$ ' + D.regras.dolar.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) + ')', T.ia, true)
    + (g != null ? linha('Gasto em anúncio', 'Meta, campanha do Clientes de Volta', g, true) : '<div><span>Gasto em anúncio<small>indisponível agora (não entra na conta)</small></span><b>—</b></div>')
    + '<div class="fim ' + (lucro > 0 ? 'bom' : lucro < 0 ? 'ruim' : '') + '"><span>Lucro</span><b>' + R(lucro) + '</b></div></div>'
  h += '<p class="sub-tit">Quanto custa cada resultado</p><div class="fila">'
    + '<div><b>' + (g != null && T.checkouts.length ? R(g / T.checkouts.length) : '—') + '</b><span>custo por checkout</span></div>'
    + '<div><b>' + (cpa != null ? R(cpa) : '—') + '</b><span>custo por venda (CPA)</span></div>'
    + '<div><b>' + (g ? X(T.fat / g) : '—') + '</b><span>ROAS (faturamento ÷ anúncio)</span></div>'
    + '<div><b>' + (T.vendasProd.length ? R(lucro / T.vendasProd.length) : '—') + '</b><span>lucro por venda</span></div></div>'
  if (T.iaFora) h += '<p class="nota" style="margin-top:12px">A IA gastou mais <b>' + R(T.iaFora) + '</b> com testes e o aluno de demonstração no período. Fica fora do lucro.</p>'
  return h + '</section>'
}

function caixaAnuncios(P0, T) {
  var h = '<section class="box"><h2>Por anúncio ' + tagPer(P0) + '<small>V1, V2 e V3 da campanha do Clientes de Volta</small></h2>'
  if (P0.vazio) return h + '<div class="vazio"><b>Nada nesse período</b>O painel começa em ' + dm(zeroDia()) + '.</div></section>'
  var m = T.meta, c = CP[P0.chave]
  // linhas: V1, V2, V3 sempre; mais o que aparecer na Meta ou nos pedidos
  var rot = { V1: 1, V2: 1, V3: 1 }, L = {}
  var zera = function (k) { return L[k] || (L[k] = { k: k, nomes: [], gasto: 0, impressoes: 0, cliquesLink: 0, checkoutsMeta: 0, checkouts: 0, vendas: 0, fat: 0 }) }
  if (m) m.anuncios.forEach(function (a) { var x = zera(a.anuncio || 'outro'); x.gasto += a.gasto; x.impressoes += a.impressoes; x.cliquesLink += a.cliquesLink; x.checkoutsMeta += a.checkoutsMeta; if (x.nomes.indexOf(a.nome) < 0) x.nomes.push(a.nome) })
  T.checkouts.forEach(function (p) { zera(p.anuncio || 'sem').checkouts++ })
  T.vendasProd.forEach(function (p) { var x = zera(p.anuncio || 'sem'); x.vendas++ })
  T.vendas.forEach(function (p) { zera(p.anuncio || 'sem').fat += p.preco })
  Object.keys(rot).forEach(zera)
  var ordem = Object.keys(L).sort(function (a, b) { var f = function (k) { return k === 'sem' ? 'zz' : k === 'outro' ? 'zy' : k }; return f(a) < f(b) ? -1 : 1 })
  var nome = function (x) { return x.k === 'sem' ? 'Sem anúncio identificado' : x.k === 'outro' ? 'Outros anúncios' : 'Anúncio ' + x.k }
  var sub = function (x) { return x.k === 'sem' ? 'pedido sem o código do anúncio no link' : x.nomes.length ? x.nomes.join(' · ') : (m ? 'não rodou nesse período' : '') }
  var gs = function (x) { return m ? R(x.gasto) : '—' }, cpa = function (x) { return m && x.vendas ? R(x.gasto / x.vendas) : '—' }
  var tot = ordem.reduce(function (t, k) { var x = L[k]; t.gasto += x.gasto; t.impressoes += x.impressoes; t.cliquesLink += x.cliquesLink; t.checkoutsMeta += x.checkoutsMeta; t.checkouts += x.checkouts; t.vendas += x.vendas; t.fat += x.fat; return t }, { k: 'tot', nomes: [], gasto: 0, impressoes: 0, cliquesLink: 0, checkoutsMeta: 0, checkouts: 0, vendas: 0, fat: 0 })
  h += '<div class="rola so-pc"><table class="tab"><thead><tr><th>Anúncio</th><th>Gasto</th><th>Impressões</th><th>Cliques no link</th><th title="InitiateCheckout contado pela Meta">Compra iniciada (Meta)</th><th>Checkouts</th><th>Vendas</th><th>Custo por venda</th></tr></thead><tbody>'
  ordem.forEach(function (k) { var x = L[k]; h += '<tr><td>' + nome(x) + '<small>' + esc(sub(x)) + '</small></td><td>' + gs(x) + '</td><td>' + (m ? N(x.impressoes) : '—') + '</td><td>' + (m ? N(x.cliquesLink) : '—') + '</td><td>' + (m ? N(x.checkoutsMeta) : '—') + '</td><td>' + N(x.checkouts) + '</td><td>' + N(x.vendas) + '</td><td>' + cpa(x) + '</td></tr>' })
  h += '<tr class="tot"><td>Total</td><td>' + gs(tot) + '</td><td>' + (m ? N(tot.impressoes) : '—') + '</td><td>' + (m ? N(tot.cliquesLink) : '—') + '</td><td>' + (m ? N(tot.checkoutsMeta) : '—') + '</td><td>' + N(tot.checkouts) + '</td><td>' + N(tot.vendas) + '</td><td>' + cpa(tot) + '</td></tr></tbody></table></div>'
  h += '<div class="ads">' + ordem.concat(['tot']).map(function (k) { var x = k === 'tot' ? tot : L[k]; return '<div class="ad"><b>' + (k === 'tot' ? 'Total' : nome(x)) + '</b>' + (k === 'tot' ? '' : '<small>' + esc(sub(x)) + '</small>') + '<div class="n">'
    + '<div><span>Gasto</span><b>' + gs(x) + '</b></div><div><span>Cliques</span><b>' + (m ? N(x.cliquesLink) : '—') + '</b></div><div><span>Checkouts</span><b>' + N(x.checkouts) + '</b></div>'
    + '<div><span>Vendas</span><b>' + N(x.vendas) + '</b></div><div><span>Por venda</span><b>' + cpa(x) + '</b></div><div><span>Faturou</span><b>' + R(x.fat) + '</b></div></div></div>' }).join('') + '</div>'
  h += '<p class="nota" style="margin-top:12px">' + (m ? 'A venda é ligada ao anúncio pelo link que a pessoa clicou (V1, V2 ou V3 no utm_content).' : 'Gasto, impressões e cliques aparecem quando a Meta estiver disponível' + (c && c.erro ? ' (' + esc(c.erro) + ')' : '') + '. Checkouts e vendas já são do banco.') + '</p>'
  return h + '</section>'
}

function caixaAlunos(P0, T) {
  var al = D.alunos.filter(function (a) { return !a.fora && noPer(a.criado_em, P0.de, P0.ate) })
  var ms = D.missoes.filter(function (m) { return !m.extra }), extra = D.missoes.filter(function (m) { return m.extra })[0]
  var entrou = function (a) { return a.mensagens > 0 || a.feitas.length > 0 || !!a.ramo }
  var entraram = al.filter(entrou)
  var concluiu = function (a) { return ms.every(function (m) { return a.feitas.indexOf(m.id) >= 0 }) }
  var passo = {}; ms.forEach(function (m) { passo[m.id] = 0 })
  var feitos = 0
  entraram.forEach(function (a) { if (concluiu(a)) { feitos++; return } for (var i = 0; i < ms.length; i++) if (a.feitas.indexOf(ms[i].id) < 0) { passo[ms[i].id]++; return } })
  var comExtra = al.filter(function (a) { return a.bump }), extraFeito = extra ? comExtra.filter(function (a) { return a.feitas.indexOf(extra.id) >= 0 }).length : 0
  // custo da IA de cada aluno desse grupo (a vida toda, não só no período)
  var ids = {}; al.forEach(function (a) { ids[a.id] = 1 })
  var usd = 0, usaram = {}; D.iaDia.forEach(function (x) { if (ids[x.aluno_id]) { usd += x.usd; usaram[x.aluno_id] = 1 } })
  var nUsaram = Object.keys(usaram).length, iaMedio = nUsaram ? usd * D.regras.dolar / nUsaram : null
  var rs = al.reduce(function (t, a) { t.enviados += a.resultado.enviados; t.responderam += a.resultado.responderam; t.vendas += a.resultado.vendas; t.valor += a.resultado.valor; if (a.resultado.enviados || a.resultado.vendas) t.anotaram++; return t }, { enviados: 0, responderam: 0, vendas: 0, valor: 0, anotaram: 0 })
  var h = '<section class="box"><h2>Alunos ' + tagPer(P0) + '<small>quem comprou nesse período e onde está no método</small></h2>'
  h += '<div class="fila f4"><div><b>' + N(T.vendasProd.length) + '</b><span>compraram</span></div><div><b>' + N(entraram.length) + '</b><span>entraram na área' + (al.length ? ' (' + P(entraram.length, al.length) + ')' : '') + '</span></div>'
    + '<div class="' + (feitos ? 'bom' : '') + '"><b>' + N(feitos) + '</b><span>concluíram os 6 passos</span></div><div><b>' + (iaMedio != null ? R(iaMedio) : '—') + '</b><span>custo médio de IA por aluno</span></div></div>'
  var topo = Math.max.apply(null, ms.map(function (m) { return passo[m.id] }).concat([feitos, comExtra.length, 1]))
  h += '<div class="grid g2" style="margin-top:4px"><div><p class="sub-tit">Em que passo cada um está</p><div class="funil">'
  ms.forEach(function (m) { h += barra('Passo ' + m.numero, m.titulo, passo[m.id], topo, 'estão aqui') })
  h += barra('Concluíram', 'fizeram os 6 passos', feitos, topo, '')
  if (extra) h += barra('Extra', extra.titulo, extraFeito, topo, 'de ' + comExtra.length + ' com o extra', true)
  h += '</div>'
  if (al.length > entraram.length) h += '<p class="nota" style="margin-top:12px">' + (al.length - entraram.length) + ' aluno(s) receberam o acesso mas ainda não entraram na área.</p>'
  h += '</div><div><p class="sub-tit">Quanto voltou (o que os alunos anotaram)</p><div class="fila">'
    + '<div><b>' + N(rs.enviados) + '</b><span>mensagens enviadas</span></div><div><b>' + N(rs.responderam) + '</b><span>clientes responderam' + (rs.enviados ? ' (' + P(rs.responderam, rs.enviados) + ')' : '') + '</span></div>'
    + '<div><b>' + N(rs.vendas) + '</b><span>vendas que voltaram</span></div><div class="' + (rs.valor ? 'bom' : '') + '"><b>' + R(rs.valor) + '</b><span>valor que voltou</span></div></div>'
    + '<p class="nota" style="margin-top:12px">' + (rs.anotaram ? N(rs.anotaram) + ' aluno(s) anotaram números em "Quanto voltou". ' + (rs.valor && T.fat ? 'Cada R$ 1 pago no produto já trouxe ' + R(rs.valor / Math.max(1, T.fat)) + ' de volta pros alunos.' : '') : 'Nenhum aluno anotou números ainda em "Quanto voltou".') + '</p></div></div>'
  return h + '</section>'
}
function barra(nm, sub, v, topo, fim, clara) {
  return '<div class="fe"><div class="nm">' + esc(nm) + '<small>' + esc(sub) + '</small></div><div class="tr"><i class="' + (clara ? 'cl' : '') + '" style="width:' + (v ? Math.max(2, v / topo * 100) : 0) + '%"></i></div><div class="q"><b>' + N(v) + '</b><em>' + esc(fim || ' ') + '</em></div></div>'
}

function caixaPedidos(P0) {
  var F = { todos: real, pagos: pago, esperando: function (p) { return real(p) && p.status === 'aguardando_pagamento' }, cancelados: function (p) { return real(p) && /cancelado|reembolsado/.test(p.status) }, testes: function (p) { return p.teste } }
  var doPer = D.pedidos.filter(function (p) { return noPer(p.criado_em, P0.de, P0.ate) })
  var l = doPer.filter(F[filtroPed])
  var h = '<section class="box"><h2>Últimos pedidos ' + tagPer(P0) + '<small>' + doPer.filter(real).length + ' pedido(s) de verdade</small></h2><div class="filtros">'
    + [['todos', 'Todos'], ['pagos', 'Pagos'], ['esperando', 'Sem pagamento'], ['cancelados', 'Cancelados'], ['testes', 'Testes']].map(function (f) { return '<button type="button" data-act="fped" data-v="' + f[0] + '" aria-pressed="' + (filtroPed === f[0]) + '">' + f[1] + ' (' + doPer.filter(F[f[0]]).length + ')</button>' }).join('') + '</div>'
  if (!l.length) return h + '<div class="vazio"><b>Nenhum pedido aqui nesse período</b>Os pedidos aparecem assim que alguém vai pro checkout.</div></section>'
  h += '<div class="lista">' + l.slice(0, 60).map(function (p) {
    var s = STATUS[p.status] || [p.status, '']
    var de = p.anuncio ? 'anúncio ' + p.anuncio + (p.campanha ? ' · ' + p.campanha : '') : p.campanha ? p.campanha : p.fonte ? p.fonte : 'sem anúncio'
    return '<div class="lin"><div><div class="tt">' + esc(p.codigo) + ' <span class="chip ' + s[1] + '">' + s[0] + '</span>' + (levouExtra(p) ? '<span class="chip roxo">' + (p.tipo === 'bump' ? 'só o extra' : 'com o extra') + '</span>' : '') + (p.teste ? '<span class="chip">teste</span>' : '') + (p.dono ? '<span class="chip">navegador do dono</span>' : '') + '</div>'
      + '<div class="sub">' + esc((p.forma ? (FORMA[p.forma] || p.forma) + ' · ' : '') + de) + '</div></div><div class="dir"><b>' + R(p.preco) + '</b><small>' + dataHora(p.criado_em) + '</small></div></div>'
  }).join('') + '</div>'
  if (l.length > 60) h += '<p class="nota" style="margin-top:10px">Mostrando os 60 mais novos de ' + l.length + '. Escolha um período menor pra ver os outros.</p>'
  return h + '</section>'
}

function caixaDias(P0) {
  var dias = [], d = P0.de
  while (!P0.vazio && d <= P0.ate && dias.length < 400) { dias.push(d); d = somaDias(d, 1) }
  var h = '<section class="box"><h2>Dia a dia ' + tagPer(P0) + '<small>faturamento e gasto de anúncio</small></h2>'
  if (!dias.length) return h + '<div class="vazio"><b>Nenhum dia nesse período</b></div></section>'
  var m = metaDe(P0), gm = {}; if (m) m.dias.forEach(function (x) { gm[x.dia] = x.gasto })
  var linhas = dias.map(function (x) { var n = numeros(x, x, null); return { d: x, checkouts: n.checkouts.length, vendas: n.vendasProd.length, fat: n.fat, gasto: m ? (gm[x] || 0) : null, ia: n.ia } })
  var graf = linhas.slice(-31), max = Math.max.apply(null, graf.map(function (l) { return Math.max(l.fat, l.gasto || 0) }).concat([1]))
  h += '<div class="legenda"><span><i style="background:#6d28d9"></i>Faturamento</span><span><i style="background:#c4b5fd"></i>Gasto em anúncio</span></div>'
  h += '<div class="cols">' + graf.map(function (l) { return '<div title="' + dm(l.d) + ': ' + R(l.fat) + ' / ' + (l.gasto == null ? 'sem gasto' : R(l.gasto)) + '"><div class="par"><i class="v" style="height:' + l.fat / max * 100 + '%"></i><i class="g" style="height:' + (l.gasto || 0) / max * 100 + '%"></i></div><span>' + (graf.length > 16 ? dm(l.d).slice(0, 2) : dm(l.d)) + '</span></div>' }).join('') + '</div>'
  h += '<div class="rola"><table class="tab"><thead><tr><th>Dia</th><th class="cel-fora">Checkouts</th><th>Vendas</th><th>Faturamento</th><th>Anúncio</th></tr></thead><tbody>'
    + linhas.slice().reverse().map(function (l) { return '<tr><td>' + dm(l.d) + '</td><td class="cel-fora">' + l.checkouts + '</td><td>' + l.vendas + '</td><td>' + R(l.fat) + '</td><td>' + (l.gasto == null ? '—' : R(l.gasto)) + '</td></tr>' }).join('') + '</tbody></table></div>'
  return h + '</section>'
}

document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-act]'); if (!b) return
  if (b.dataset.act === 'per') mudaPer(b.dataset.v)
  if (b.dataset.act === 'fped') { filtroPed = b.dataset.v; desenha() }
})
$('bAtualiza').onclick = function () { carrega(true) }
$('bSair').onclick = function () { SENHA = ''; try { localStorage.setItem('cdv_painel_senha', '') } catch (x) {} mostraLogin('') }
$('flogin').onsubmit = function (e) { e.preventDefault(); SENHA = $('senha').value.trim(); try { localStorage.setItem('cdv_painel_senha', SENHA) } catch (x) {} carrega(true) }
if (SENHA) carrega(); else mostraLogin('')
setInterval(function () { if (!document.hidden && SENHA && D) carrega() }, 120000)
