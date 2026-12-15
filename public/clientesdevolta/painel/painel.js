// Painel do Clientes de Volta (13/12/2026), no jeito do painel do Recado (public/recado/painel/index.html).
// Um seletor de período no topo (Hoje, Ontem, 7 dias, 30 dias, Tudo) vale pra tela toda e fica na URL (?p=).
// O banco vem inteiro numa leitura (/api/clientesdevolta/painel?o=tudo) e as contas por período são feitas aqui;
// a Meta é lida ao vivo por período (?o=meta&de=&ate=). Pedido de teste, aluno de teste e de demonstração ficam fora de tudo.
// a senha é a mesma do painel do Recado: se o Recado já está aberto neste navegador, entra direto. Sair grava vazio (não volta a usar a do Recado).
// 14/12: testes de oferta. Um segundo seletor escolhe a oferta: "Todas (comparação)" ou uma delas (Clientes de Volta site/quiz, Raio-X,
// Mais estrelas, Datas que vendem). A escolha fica no endereço (#oferta=) e no navegador (localStorage cdv_painel_oferta).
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

// ---- oferta (14/12) ----
// a lista vem do servidor (D.regras.ofertas: id, nome, curto, preco); antes de carregar, esta serve de base
// 15/12: Clientes de Volta pelo site saiu do painel (Guto); só o quiz segue
var OFS_BASE = [{ id: 'quiz', nome: 'Clientes de Volta · quiz', curto: 'CdV · quiz', preco: 135 },
  { id: 'raiox', nome: 'Raio-X', completo: 'Raio-X do Negócio', curto: 'Raio-X', preco: 90 }, { id: 'estrelas', nome: 'Mais estrelas', completo: 'Mais estrelas no Google', curto: 'Estrelas', preco: 130 },
  { id: 'datas', nome: 'Datas que vendem', completo: 'Datas que vendem', curto: 'Datas', preco: 90 }]
function OFS() { return (D && D.regras.ofertas && D.regras.ofertas.length) ? D.regras.ofertas : OFS_BASE }
function ofDe(id) { var l = OFS(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null }
var OF = 'todas'
;(function () {
  var h = (location.hash.match(/oferta=([a-z]+)/) || [])[1], s = null
  try { s = localStorage.getItem('cdv_painel_oferta') } catch (e) {}
  var ok = function (v) { return v === 'todas' || OFS_BASE.some(function (o) { return o.id === v }) }
  OF = ok(h) ? h : ok(s) ? s : 'todas'
})()
function mudaOf(v) {
  OF = v; filtroPed = 'todos'
  try { localStorage.setItem('cdv_painel_oferta', v) } catch (e) {}
  try { history.replaceState(null, '', location.pathname + location.search + '#oferta=' + v) } catch (e) {}
  desenhaBarra(); desenha(); window.scrollTo(0, 0)
}
var COR_OF = { site: 'info', quiz: 'roxo', raiox: 'at', estrelas: 'bom', datas: '' }
function chipCam(c) { var o = ofDe(c); return o ? '<span class="chip ' + (COR_OF[c] || '') + '">' + esc(o.curto || o.nome) + '</span>' : '' }

function desenhaBarra() {
  var P0 = periodo()
  $('barraOf').innerHTML = '<div class="seg" role="group" aria-label="Oferta">' + [['todas', 'Todas (comparação)']].concat(OFS().map(function (o) { return [o.id, o.nome] })).map(function (x) { return '<button type="button" data-act="of" data-v="' + x[0] + '" aria-pressed="' + (OF === x[0]) + '">' + esc(x[1]) + '</button>' }).join('') + '</div>'
  $('barraPer').innerHTML = '<div class="seg" role="group" aria-label="Período">' + PRESETS.map(function (x) { return '<button type="button" data-act="per" data-v="' + x[0] + '" aria-pressed="' + (PER.p === x[0]) + '">' + x[1] + '</button>' }).join('') + '</div>'
    + '<span class="mostra">Mostrando: <b>' + esc(P0.etiqueta) + '</b></span>'
}
function mudaPer(p) {
  PER.p = p
  try { var q = new URLSearchParams(location.search); q.set('p', p); history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash) } catch (e) {}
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
    if (OF !== 'todas' && !ofDe(OF)) OF = 'todas'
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
// adicional: o extra comprado depois no Clientes de Volta (bump) e o upsell do Datas que vendem. Soma no faturamento, mas não é venda nova.
var adicional = function (p) { return p.tipo === 'bump' || p.tipo === 'upsell' }
var STATUS = { aguardando_pagamento: ['Esperando pagamento', 'info'], pago: ['Pago', 'bom'], cancelado: ['Cancelado', ''], reembolsado: ['Reembolsado', 'ruim'] }
var ETAPA_PED = { gerando: ['gerando', 'info'], pronto: ['entregue', 'bom'], erro: ['erro na entrega', 'ruim'] }
var FORMA = { PIX: 'Pix', CREDIT_CARD: 'Cartão', BOLETO: 'Boleto', DEBIT_CARD: 'Débito' }
var ehCdv = function (of) { return of === 'site' || of === 'quiz' }
var daOf = function (of) { return function (p) { var c = p.caminho || 'site'; return of ? c === of : c !== 'site' } }   // 15/12: o site fica fora até do total
// a Meta do período (ou null se não deu pra ler)
function metaDe(P0) { var c = CP[P0.chave]; return c && c.ok ? c : null }
var CAMPOS = ['gasto', 'impressoes', 'cliques', 'cliquesLink', 'visitas', 'checkoutsMeta', 'comprasMeta']
// soma da Meta de uma oferta (ou de todas, of = null)
function somaMeta(m, of) {
  var t = {}; CAMPOS.forEach(function (k) { t[k] = 0 })
  if (!m) return t
  if (of) { var x = (m.porOferta && m.porOferta[of]) || (m.porCaminho && m.porCaminho[of]); if (x) CAMPOS.forEach(function (k) { t[k] = +x[k] || 0 }); return t }
  ;(m.dias || []).forEach(function (d) { CAMPOS.forEach(function (k) { t[k] += +d[k] || 0 }) })
  return t
}
function gastoDia(m, dia, of) { if (!m) return null; for (var i = 0; i < m.dias.length; i++) { var d = m.dias[i]; if (d.dia === dia) return of ? (d.o && d.o[of] ? d.o[of].gasto : 0) : d.gasto } return 0 }
// pessoas diferentes (visitante) numa etapa de eventos, no período
function unicos(evs, etapa, de, ate) { var v = {}; (evs || []).forEach(function (q) { if (q[1] === etapa && q[0] >= de && q[0] <= ate) v[q[2]] = 1 }); return Object.keys(v).length }
// o produto novo ainda sem tabela no banco: devolve o motivo
function semTabela(of) { var x = D.externos && D.externos[of]; return x && !x.ok ? x.motivo || 'ainda sem dados' : null }

// os números de uma oferta (of) ou de todas (of = null) num período
function numeros(de, ate, P0, of) {
  var d0 = daOf(of)
  var checkouts = D.pedidos.filter(function (p) { return d0(p) && real(p) && !adicional(p) && noPer(p.criado_em, de, ate) })
  var vendas = D.pedidos.filter(function (p) { return d0(p) && pago(p) && noPer(p.pago_em, de, ate) })
  var vendasProd = vendas.filter(function (p) { return !adicional(p) })
  var soma = function (l, f) { return l.reduce(function (s, p) { return s + f(p) }, 0) }
  var fat = soma(vendas, function (p) { return p.preco }), taxa = soma(vendas, function (p) { return +p.taxa || 0 })
  var semTaxa = vendas.filter(function (p) { return p.taxa == null }).length
  // custo da IA (só o Clientes de Volta tem; numa oferta, conta o aluno que veio por ela)
  var iaReal = 0, iaFora = 0, alCam = {}
  D.alunos.forEach(function (a) { alCam[a.id] = a.caminho || 'site' })
  if (!of || ehCdv(of)) D.iaDia.forEach(function (x) { if (x.dia >= de && x.dia <= ate && (of ? (alCam[x.aluno_id] || 'site') === of : (alCam[x.aluno_id] || 'site') !== 'site')) { if (x.fora) iaFora += x.usd; else iaReal += x.usd } })
  var m = P0 ? metaDe(P0) : null, mt = somaMeta(m, of)
  var reemb = D.pedidos.filter(function (p) { return d0(p) && real(p) && p.status === 'reembolsado' && noPer(p.pago_em || p.criado_em, de, ate) })
  // quem abriu o pagamento no nosso contador: quiz = etapa "checkout" do quiz; produto novo = evento de checkout dele; site = não tem
  var evs = of === 'quiz' ? D.quiz : of && D.externos && D.externos[of] ? D.externos[of].eventos : null
  var icNosso = evs ? unicos(evs, 'checkout', de, ate) : null
  var previas = of && !ehCdv(of) && evs ? unicos(evs, 'previa', de, ate) : null
  return {
    checkouts: checkouts, vendas: vendas, vendasProd: vendasProd, extras: vendas.filter(levouExtra).length,
    fat: fat, taxa: taxa, semTaxa: semTaxa, imposto: fat * D.regras.impostoPct / 100,
    ia: iaReal * D.regras.dolar, iaFora: iaFora * D.regras.dolar, meta: m, mt: mt, gasto: m ? mt.gasto : null, reemb: reemb,
    icNosso: icNosso, temIcNosso: !!evs && (of === 'quiz' || icNosso > 0), previas: previas,
    upsell: vendas.filter(function (p) { return p.tipo === 'upsell' }), upsellViram: evs && of === 'datas' ? unicos(evs, 'upsell', de, ate) : null
  }
}

// ---- desenho ----
function desenha() {
  if (!D) return
  var P0 = periodo(), of = OF === 'todas' ? null : OF, T = numeros(P0.de, P0.ate, P0, of), c = CP[P0.chave], o = of ? ofDe(of) : null
  $('atualizado').textContent = (o ? (o.completo || o.nome) + ' · R$ ' + N(o.preco) : 'Testes de oferta') + ' · atualizado às ' + hora(D.agora) + ' · ' + (P0.vazio ? 'período antes do lançamento' : !c ? 'lendo os anúncios...' : c.ok ? 'anúncios lidos ' + quando(c.em) : 'gasto da Meta indisponível')
  var h = avisos(P0, T)
  if (P0.vazio) h += '<p class="nota">O painel começa em <b>' + dm(zeroDia()) + '</b> (o dia em que o produto entrou no ar). O período escolhido é todo antes disso. Escolha outro período lá em cima.</p>'
  var g = T.gasto, nv = T.vendasProd.length, cpa = g != null && nv ? g / nv : null
  var lucro = T.fat - T.taxa - T.imposto - T.ia - (g || 0)
  var comIA = !of || ehCdv(of)
  h += '<section class="hero"><div class="t"><b>' + esc(P0.etiqueta) + '</b><span>' + esc(o ? (o.completo || o.nome) : 'todas as ofertas somadas') + ': vendas pagas e gasto de anúncio</span></div><div class="ks">'
    + kh('Vendas', N(nv), T.checkouts.length + ' pedido(s) criado(s)' + (comIA ? ' · ' + T.extras + ' com o extra' : of === 'datas' ? ' · ' + T.upsell.length + ' levaram o upsell' : ''))
    + kh('Faturamento', RV(T.fat), nv ? 'ticket médio ' + R(T.fat / nv) : 'nenhuma venda no período')
    + kh('Gasto em anúncio', g != null ? RV(g) : '—', g != null ? (g && T.fat ? 'cada R$ 1 trouxe ' + R(T.fat / g) : of ? 'a campanha desta oferta' : 'as campanhas de todas as ofertas') : 'gasto indisponível agora')
    + kh('Lucro', RV(lucro), g != null ? 'depois de anúncio, taxas, imposto' + (comIA ? ' e IA' : '') : 'sem o anúncio (indisponível)')
    + '</div></section>'
  if (!of) {
    h += caixaComparacao(P0)
    h += '<div class="grid g2b">' + caixaPedidos(P0, null) + caixaDias(P0, null) + '</div>'
  } else {
    var sem = semTabela(of)
    if (sem) h += '<section class="box"><h2>' + esc(o.completo || o.nome) + '<small>R$ ' + N(o.preco) + '</small></h2><div class="vazio"><b>Ainda sem dados</b>' + esc(sem) + '. Os pedidos aparecem aqui assim que a loja estiver no ar. O gasto e os anúncios da Meta já aparecem abaixo, se a campanha estiver rodando.</div></section>'
    h += '<div class="grid g2">' + caixaFunil(P0, T, of) + caixaDinheiro(P0, T, lucro, cpa, of) + '</div>'
    if (of === 'quiz') h += caixaFunilQuiz(P0, T)
    if (of === 'datas') h += caixaUpsell(P0, T)
    h += caixaAnuncios(P0, T, of)
    if (ehCdv(of)) h += caixaAlunos(P0, T, of)
    h += '<div class="grid g2b">' + caixaPedidos(P0, of) + caixaDias(P0, of) + '</div>'
  }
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

// ---- Todas: a comparação lado a lado (14/12) ----
// a regra que já existia no teste A/B, agora pra todas: o custo por pedido só vale com 30 pedidos em CADA oferta que rodou,
// e o resultado de venda (custo por venda e retorno) com 10 vendas em CADA uma. Antes disso é "na frente", não "melhor".
var AB_MIN_PED = 30, AB_MIN_VEND = 10
function caixaComparacao(P0) {
  var h = '<section class="box"><h2>Comparação das ofertas ' + tagPer(P0) + '<small>cada oferta com a campanha dela na Meta e os pedidos dela no banco</small></h2>'
  if (P0.vazio) return h + '<div class="vazio"><b>Nada nesse período</b>O painel começa em ' + dm(zeroDia()) + '.</div></section>'
  var temMeta = !!metaDe(P0)
  var L = OFS().map(function (o) {
    var T = numeros(P0.de, P0.ate, P0, o.id), mt = T.mt, g = T.gasto, nv = T.vendasProd.length, np = T.checkouts.length
    var custo = function (n) { return g == null ? null : n ? g / n : g > 0 ? Infinity : null }
    return { o: o, T: T, mt: mt, g: g, np: np, nv: nv, fat: T.fat, ativa: (g || 0) > 0 || np > 0 || T.vendas.length > 0, sem: semTabela(o.id),
      cpc: g != null && mt.cliquesLink ? g / mt.cliquesLink : null, cpp: custo(np), cpv: custo(nv),
      roas: g ? T.fat / g : null, ticket: nv ? T.fat / nv : null }
  })
  var ativas = L.filter(function (x) { return x.ativa })
  // o melhor de cada linha, entre as ofertas que rodaram (menor custo; maior retorno). Empate = ninguém.
  var melhor = function (k, maior) {
    var b = null; ativas.forEach(function (x) { var v = x[k]; if (v == null || v === Infinity || (maior && !v)) return; if (b == null || (maior ? v > b[k] : v < b[k])) b = x })
    return b && ativas.filter(function (x) { return x[k] === b[k] }).length > 1 ? null : b
  }
  var okPed = ativas.length > 1 && ativas.every(function (x) { return x.np >= AB_MIN_PED }), okVend = ativas.length > 1 && ativas.every(function (x) { return x.nv >= AB_MIN_VEND })
  var lid = { cpc: melhor('cpc'), cpp: melhor('cpp'), cpv: melhor('cpv'), roas: melhor('roas', true) }
  var marca = function (k, x, txt, ok) { return lid[k] === x && ativas.length > 1 ? '<span class="lid">' + txt + '<em>' + (ok ? 'melhor' : 'na frente') + '</em></span>' : txt }
  var R0 = function (v) { return v == null ? '—' : v === Infinity ? '<span class="ruim-t">gastou sem nenhum</span>' : R(v) }
  var nm = function (v) { return temMeta ? N(v) : '—' }
  var lin = function (rot, sub, f, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + rot + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</td>' + L.map(function (x) { return '<td class="' + (x.ativa ? '' : 'apag') + '">' + f(x) + '</td>' }).join('') + '</tr>' }
  var gr = function (t) { return '<tr class="gr"><td colspan="' + (L.length + 1) + '">' + t + '</td></tr>' }
  h += '<p class="so-cel">Arraste a tabela pro lado pra ver todas as ofertas.</p><div class="rola"><table class="tab cmp"><thead><tr><th></th>' + L.map(function (x) { return '<th><button type="button" data-act="of" data-v="' + x.o.id + '">' + esc(x.o.nome) + '</button><small>R$ ' + N(x.o.preco) + '</small></th>' }).join('') + '</tr></thead><tbody>'
    + gr('Na Meta')
    + lin('Gasto', '', function (x) { return temMeta ? R(x.g) : '—' })
    + lin('Impressões', '', function (x) { return nm(x.mt.impressoes) })
    + lin('Cliques no link', '', function (x) { return nm(x.mt.cliquesLink) })
    + lin('Custo por clique', 'gasto ÷ cliques no link', function (x) { return marca('cpc', x, temMeta ? R0(x.cpc) : '—', false) })
    + lin('Visitas na página', 'a página carregou (Meta)', function (x) { return nm(x.mt.visitas) })
    + lin('Abriram o pagamento', 'Meta (e o nosso contador, quando há)', function (x) { return (temMeta ? N(x.mt.checkoutsMeta) : '—') + (x.T.temIcNosso ? '<small>nosso: ' + N(x.T.icNosso) + '</small>' : '') })
    + gr('No banco')
    + lin('Pedidos criados', 'foram pro Pix ou cartão', function (x) { return x.sem ? '<span class="ruim-t">ainda sem dados</span>' : N(x.np) })
    + lin('Vendas pagas', '', function (x) { return x.sem ? '—' : N(x.nv) }, 'destaque')
    + lin('Faturamento', 'com o extra ou o upsell, quando tem', function (x) { return x.sem ? '—' : R(x.fat) })
    + lin('Ticket médio', 'faturamento ÷ vendas', function (x) { return x.ticket != null ? R(x.ticket) : '—' })
    + gr('Quanto custa e quanto volta')
    + lin('Custo por pedido', 'gasto ÷ pedidos criados', function (x) { return marca('cpp', x, R0(x.cpp), okPed) })
    + lin('Custo por venda', 'gasto ÷ vendas pagas', function (x) { return marca('cpv', x, R0(x.cpv), okVend) }, 'destaque')
    + lin('Retorno', 'faturamento ÷ gasto', function (x) { return marca('roas', x, x.roas != null ? X(x.roas) : '—', okVend) }, 'destaque')
    + '</tbody></table></div>'
  // o veredito: os preços são diferentes, então quem decide é o retorno (quanto volta por real de anúncio), não o custo por venda
  var frase = []
  if (!temMeta) frase.push('Sem a leitura da Meta agora: gasto, cliques e custos aparecem quando ela estiver disponível. Pedidos e vendas já são do banco.')
  else if (!ativas.length) frase.push('Nenhuma oferta gastou ou vendeu nesse período.')
  else {
    if (lid.roas) frase.push('Quem está na frente: <b>' + esc(lid.roas.o.nome) + '</b> (' + (okVend ? 'é a melhor' : 'por enquanto') + '), com retorno de <b>' + X(lid.roas.roas) + '</b>: cada R$ 1 de anúncio trouxe ' + R(lid.roas.roas) + '.')
    else frase.push('Ainda nenhuma venda paga com gasto: não dá pra dizer quem traz mais retorno.')
    if (lid.cpv && lid.cpv !== lid.roas) frase.push('A venda mais barata é a do <b>' + esc(lid.cpv.o.nome) + '</b> (' + R(lid.cpv.cpv) + '), mas os preços são diferentes: o retorno é o que decide.')
    if (lid.cpc) frase.push('Clique mais barato: <b>' + esc(lid.cpc.o.nome) + '</b> (' + R(lid.cpc.cpc) + ').')
  }
  if (!okVend && ativas.length) h += '<div class="aviso at" style="margin-top:12px">Poucos dados, ainda não dá pra concluir<small>' + esc(ativas.filter(function (x) { return x.nv < AB_MIN_VEND }).map(function (x) { return x.o.nome + ': ' + x.nv + ' de ' + AB_MIN_VEND + ' vendas' }).join(' · ') || 'só uma oferta rodou nesse período') + '</small></div>'
  if (frase.length) h += '<p class="nota" style="margin-top:10px">' + frase.join(' ') + '</p>'
  var semDados = L.filter(function (x) { return x.sem }).map(function (x) { return x.o.nome })
  var ti = D.regras.testeInicio || '2026-12-14'
  h += '<p class="nota" style="margin-top:10px"><b>Regra:</b> o resultado de venda (custo por venda e retorno) só vale quando <b>cada oferta</b> que rodou tem pelo menos ' + AB_MIN_VEND + ' vendas, e o custo por pedido quando cada uma tem ' + AB_MIN_PED + ' pedidos. Antes disso o painel mostra quem está "na frente", mas a diferença ainda pode ser sorte. Oferta que não gastou nem vendeu no período fica apagada e fora da disputa.'
    + (semDados.length ? ' <b>Ainda sem dados no banco:</b> ' + esc(semDados.join(', ')) + '.' : '')
    + (P0.de < ti ? ' <b>Atenção:</b> os testes começaram juntos em ' + dm(ti) + '; nesse período o Clientes de Volta tem dias a mais. Pra comparar justo, olhe a partir de ' + dm(ti) + '.' : '') + ' Toque no nome de uma oferta pra ver o funil, os anúncios e os pedidos dela.</p>'
  return h + '</section>'
}

// ---- funil de uma oferta: do anúncio à venda ----
function caixaFunil(P0, T, of) {
  var m = T.meta, mt = T.mt, temMeta = !!m, temVis = temMeta && mt.visitas > 0
  var et = []
  if (temMeta) et.push(['Viram o anúncio', 'impressões na Meta', mt.impressoes, null, ''])
  if (temMeta) et.push(['Clicaram no link', 'cliques no link do anúncio', mt.cliquesLink, mt.impressoes, 'das impressões'])
  if (temVis) et.push(['Abriram a página', 'visitas contadas pela Meta', mt.visitas, mt.cliquesLink, 'dos cliques'])
  var antes = temVis ? mt.visitas : temMeta ? mt.cliquesLink : null, antesNome = temVis ? 'das visitas' : temMeta ? 'dos cliques' : ''
  // a prévia grátis do Raio-X é uma etapa do funil (eventos 'previa' da loja, pessoas diferentes)
  if (T.previas != null && (of === 'raiox' || T.previas > 0)) { et.push(['Viram a prévia grátis', 'pessoas diferentes que geraram a prévia', T.previas, antes, antesNome]); antes = T.previas; antesNome = 'das prévias' }
  // abriram o pagamento: a Meta (InitiateCheckout) e, quando há, o nosso contador; a barra usa o MAIOR dos dois (a Meta perde quem bloqueia o pixel)
  var icM = temMeta ? mt.checkoutsMeta : null, icN = T.temIcNosso ? T.icNosso : null
  if (icM != null || icN != null) {
    var ic = Math.max(icM || 0, icN || 0)
    et.push(['Abriram o pagamento', (icM != null ? 'InitiateCheckout na Meta: ' + N(icM) : '') + (icN != null ? (icM != null ? ' · ' : '') + 'nosso contador: ' + N(icN) : ''), ic, antes, antesNome])
    antes = ic; antesNome = 'de quem abriu'
  }
  et.push(['Pedidos criados', 'foram pro Pix ou cartão', T.checkouts.length, antes, antesNome])
  et.push(['Pagaram', 'vendas confirmadas', T.vendasProd.length, T.checkouts.length, 'dos pedidos'])
  if (ehCdv(of)) et.push(['Levaram o extra', cmpExtra(), T.extras, T.vendasProd.length, 'das vendas'])
  // a barra é em escala de raiz (impressões são muito maiores que vendas; assim todas as etapas aparecem)
  var topo = Math.sqrt(Math.max.apply(null, et.map(function (e) { return e[2] }).concat([1])))
  var h = '<section class="box"><h2>Caminho até a venda ' + tagPer(P0) + '<small>do anúncio ao pagamento</small></h2><div class="funil">'
  et.forEach(function (e, i) {
    h += '<div class="fe"><div class="nm">' + e[0] + '<small>' + esc(e[1]) + '</small></div><div class="tr"><i class="' + (i === et.length - 1 ? 'cl' : '') + '" style="width:' + (e[2] ? Math.max(2, Math.sqrt(e[2]) / topo * 100) : 0) + '%"></i></div>'
      + '<div class="q"><b>' + N(e[2]) + '</b><em>' + (e[3] == null ? '&nbsp;' : P(e[2], e[3]) + ' ' + e[4]) + '</em></div></div>'
  })
  h += '</div>'
  if (!temMeta) h += '<p class="nota" style="margin-top:12px">Sem a leitura da Meta agora: impressões, cliques e visitas aparecem quando o gasto estiver disponível.</p>'
  else if (!mt.impressoes) h += '<p class="nota" style="margin-top:12px">A campanha desta oferta não rodou nesse período (ou ainda não foi achada na conta de anúncios).</p>'
  else if (!temVis) h += '<p class="nota" style="margin-top:12px">A Meta não contou visitas à página nesse período, então o funil vai do clique direto pro pagamento.</p>'
  return h + '</section>'
}
function cmpExtra() { return D.regras.bump.nome + ' (R$ ' + D.regras.bump.preco + ')' }

function caixaDinheiro(P0, T, lucro, cpa, of) {
  var g = T.gasto, nv = T.vendasProd.length, linha = function (n, sub, v, menos) { return '<div class="' + (menos ? 'menos' : '') + '"><span>' + n + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><b>' + (v == null ? '—' : (menos ? '- ' : '') + R(v)) + '</b></div>' }
  var h = '<section class="box"><h2>Dinheiro ' + tagPer(P0) + '<small>do faturamento até o lucro</small></h2><div class="conta">'
    + linha('Faturamento bruto', T.vendas.length + ' pagamento(s)' + (ehCdv(of) ? ', com o extra' : of === 'datas' ? ', com o upsell (' + R(T.upsell.reduce(function (s, p) { return s + p.preco }, 0)) + ')' : ''), T.fat)
    + linha('Taxa do Asaas', 'a taxa real de cada pagamento' + (T.semTaxa ? ' (' + T.semTaxa + ' sem taxa ainda)' : ''), T.taxa, true)
    + linha('Imposto estimado', D.regras.impostoPct.toLocaleString('pt-BR') + '% do faturamento', T.imposto, true)
    + (ehCdv(of) ? linha('Custo da IA', 'conversas dos alunos desta oferta com a Maia (US$ a R$ ' + D.regras.dolar.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) + ')', T.ia, true) : '')
    + (g != null ? linha('Gasto em anúncio', 'Meta, a campanha desta oferta', g, true) : '<div><span>Gasto em anúncio<small>indisponível agora (não entra na conta)</small></span><b>—</b></div>')
    + '<div class="fim ' + (lucro > 0 ? 'bom' : lucro < 0 ? 'ruim' : '') + '"><span>Lucro</span><b>' + R(lucro) + '</b></div></div>'
  h += '<p class="sub-tit">Quanto custa cada resultado</p><div class="fila">'
    + '<div><b>' + (g != null && T.mt.cliquesLink ? R(g / T.mt.cliquesLink) : '—') + '</b><span>custo por clique</span></div>'
    + '<div><b>' + (g != null && T.checkouts.length ? R(g / T.checkouts.length) : '—') + '</b><span>custo por pedido</span></div>'
    + '<div><b>' + (cpa != null ? R(cpa) : '—') + '</b><span>custo por venda (CPA)</span></div>'
    + '<div><b>' + (g ? X(T.fat / g) : '—') + '</b><span>retorno (faturamento ÷ anúncio)</span></div>'
    + '<div><b>' + (nv ? R(T.fat / nv) : '—') + '</b><span>ticket médio</span></div>'
    + '<div><b>' + (nv ? R(lucro / nv) : '—') + '</b><span>lucro por venda</span></div></div>'
  if (T.iaFora) h += '<p class="nota" style="margin-top:12px">A IA gastou mais <b>' + R(T.iaFora) + '</b> com testes e o aluno de demonstração no período. Fica fora do lucro.</p>'
  if (!ehCdv(of)) h += '<p class="nota" style="margin-top:12px">O custo de IA deste produto ainda não é lido pelo painel; fica fora do lucro.</p>'
  return h + '</section>'
}

// ---- Datas que vendem: o upsell da tela de obrigado (liquidação de janeiro, R$ 60) ----
// "viram": quem abriu a oferta (evento upsell_visto da loja); sem esse evento, conta quem comprou o Natal (todo comprador cai na tela de obrigado).
function caixaUpsell(P0, T) {
  var h = '<section class="box"><h2>Upsell da liquidação de janeiro ' + tagPer(P0) + '<small>oferta na tela de obrigado, pra quem comprou o Natal</small></h2>'
  var natal = T.vendasProd.length, comp = T.upsell.length, rec = T.upsell.reduce(function (s, p) { return s + p.preco }, 0)
  var temEv = T.upsellViram != null && T.upsellViram > 0, viram = temEv ? T.upsellViram : natal
  h += '<div class="fila f4"><div><b>' + N(viram) + '</b><span>viram o upsell' + (temEv ? '' : ' (quem comprou o Natal)') + '</span></div>'
    + '<div class="' + (comp ? 'bom' : '') + '"><b>' + N(comp) + '</b><span>compraram</span></div>'
    + '<div><b>' + P(comp, viram) + '</b><span>taxa (compraram ÷ viram)</span></div>'
    + '<div><b>' + R(rec) + '</b><span>receita do upsell</span></div></div>'
  h += '<div class="fila" style="margin-top:8px"><div><b>' + (natal ? R(T.fat / natal) : '—') + '</b><span>ticket médio por cliente: (Natal + upsell) ÷ compradores</span></div>'
    + '<div><b>' + (natal ? R((T.fat - rec) / natal) : '—') + '</b><span>ticket só do Natal, pra comparar</span></div></div>'
  h += '<p class="nota" style="margin-top:12px">' + (temEv ? 'Quem viu vem do aviso que a tela de obrigado grava quando mostra a oferta.' : 'A loja ainda não grava quem viu a oferta (evento upsell_visto); por enquanto "viram" é o número de compradores do Natal no período.') + ' O upsell já está somado no faturamento e no lucro desta oferta, e não conta como venda nova (as vendas são os compradores do Natal).</p>'
  return h + '</section>'
}

// ---- funil do quiz: pessoas únicas (visitante) em cada etapa, no período; depois pedido criado e pago do caminho quiz ----
var NOME_ETAPA = { abriu: ['Abriu o quiz', 'entrou na página'], comecou: ['Começou', 'tocou em começar'], p1: ['Pergunta 1', ''], p2: ['Pergunta 2', ''], p3: ['Pergunta 3', ''], p4: ['Pergunta 4', ''], p5: ['Pergunta 5', ''], p6: ['Pergunta 6', ''],
  resultado: ['Viu o resultado', 'o diagnóstico do quiz'], oferta: ['Viu o preço', 'chegou na oferta'], checkout: ['Abriu o checkout', 'abriu o formulário'] }
function caixaFunilQuiz(P0, T) {
  var h = '<section class="box"><h2>Funil do quiz, pergunta por pergunta ' + tagPer(P0) + '<small>pessoas diferentes em cada etapa</small></h2>'
  if (P0.vazio) return h + '<div class="vazio"><b>Nada nesse período</b>O painel começa em ' + dm(zeroDia()) + '.</div></section>'
  var etapas = D.regras.etapasQuiz || ['abriu', 'comecou', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'resultado', 'oferta', 'checkout']
  var vis = {}; etapas.forEach(function (e) { vis[e] = {} })
  ;(D.quiz || []).forEach(function (q) { if (q[0] >= P0.de && q[0] <= P0.ate && vis[q[1]]) vis[q[1]][q[2]] = 1 })
  var et = etapas.map(function (e) { var n = NOME_ETAPA[e] || [e, '']; return [n[0], n[1], Object.keys(vis[e]).length] })
  et.push(['Pedido criado', 'foi pro Pix ou cartão', T.checkouts.length])
  et.push(['Pagou', 'venda confirmada', T.vendasProd.length])
  var ini = et[0][2], topo = Math.max.apply(null, et.map(function (e) { return e[2] }).concat([1]))
  // onde mais gente sai: a maior perda (em pessoas) de uma etapa pra próxima
  var qi = -1, perda = 0
  for (var i = 1; i < et.length; i++) { var p = et[i - 1][2] - et[i][2]; if (p > perda) { perda = p; qi = i } }
  h += '<div class="funil fq">'
  et.forEach(function (e, i) {
    var ant = i ? et[i - 1][2] : null
    h += '<div class="fe' + (i === qi ? ' queda' : '') + '"><div class="nm">' + esc(e[0]) + (e[1] ? '<small>' + esc(e[1]) + '</small>' : '') + '</div><div class="tr"><i class="' + (i >= et.length - 2 ? 'cl' : '') + '" style="width:' + (e[2] ? Math.max(2, e[2] / topo * 100) : 0) + '%"></i></div>'
      + '<div class="q"><b>' + N(e[2]) + '</b><em>' + (i ? P(e[2], ant) + ' da anterior' : '&nbsp;') + '</em><em>' + (i ? P(e[2], ini) + ' do início' : 'o início') + '</em></div></div>'
  })
  h += '</div>'
  if (!ini && !et.some(function (e) { return e[2] })) h += '<p class="nota" style="margin-top:12px">Ainda não há eventos do quiz nesse período. Os números aparecem assim que os primeiros visitantes abrirem o quiz (eventos de teste ficam de fora).</p>'
  else if (qi > 0) h += '<p class="nota" style="margin-top:12px">Onde mais gente sai: <b>de "' + esc(et[qi - 1][0]) + '" para "' + esc(et[qi][0]) + '"</b>. Saíram ' + N(perda) + ' pessoa(s), ' + P(perda, et[qi - 1][2]) + ' de quem chegou em "' + esc(et[qi - 1][0]) + '".</p>'
  h += '<p class="nota" style="margin-top:10px">Cada pessoa conta uma vez por etapa no período. Pedido criado e pago são do banco (pedidos que vieram pelo quiz), por isso podem passar do "Abriu o checkout" se algum evento não chegou.</p>'
  return h + '</section>'
}

// ---- por anúncio, de uma oferta ----
function caixaAnuncios(P0, T, of) {
  var h = '<section class="box"><h2>Por anúncio ' + tagPer(P0) + '<small>gasto e cliques da Meta; pedidos e vendas pelo link (V1, V2...)</small></h2>'
  if (P0.vazio) return h + '<div class="vazio"><b>Nada nesse período</b>O painel começa em ' + dm(zeroDia()) + '.</div></section>'
  var m = T.meta, c = CP[P0.chave]
  // uma linha por código do anúncio (V1, V2...) ou, sem código no nome, por anúncio da Meta. No Clientes de Volta, V1 a V3 sempre aparecem.
  var L = {}
  var vazio = function (k, an) { return { k: k, an: an, nomes: [], gasto: 0, impressoes: 0, cliquesLink: 0, visitas: 0, checkoutsMeta: 0, checkouts: 0, vendas: 0, fat: 0 } }
  var zera = function (k, an) { return L[k] || (L[k] = vazio(k, an)) }
  if (m) m.anuncios.forEach(function (a) { if ((a.oferta || a.caminho) !== of) return; var k = a.anuncio || ('ad:' + a.nome), x = zera(k, a.anuncio || a.nome); x.gasto += a.gasto; x.impressoes += a.impressoes; x.cliquesLink += a.cliquesLink; x.visitas += a.visitas || 0; x.checkoutsMeta += a.checkoutsMeta; if (x.nomes.indexOf(a.nome) < 0) x.nomes.push(a.nome) })
  T.checkouts.forEach(function (p) { zera(p.anuncio || 'sem', p.anuncio || 'sem').checkouts++ })
  T.vendasProd.forEach(function (p) { zera(p.anuncio || 'sem', p.anuncio || 'sem').vendas++ })
  T.vendas.forEach(function (p) { zera(p.anuncio || 'sem', p.anuncio || 'sem').fat += p.preco })
  if (ehCdv(of)) ['V1', 'V2', 'V3'].forEach(function (an) { zera(an, an) })
  var fAn = function (k) { return k === 'sem' ? 'zz' : k }
  var ordem = Object.keys(L).sort(function (a, b) { return fAn(a) < fAn(b) ? -1 : 1 })
  var cod = function (x) { return /^V\d$/.test(x.k) }
  var nome = function (x) { return x.k === 'sem' ? 'Sem anúncio identificado' : cod(x) ? 'Anúncio ' + x.k : x.an }
  var sub = function (x) { return x.k === 'sem' ? 'pedido sem o código do anúncio no link' : cod(x) ? (x.nomes.length ? x.nomes.join(' · ') : (m ? 'não rodou nesse período' : '')) : '' }
  var gs = function (x) { return m ? R(x.gasto) : '—' }, nm = function (v) { return m ? N(v) : '—' }
  var cpc = function (x) { return m && x.cliquesLink ? R(x.gasto / x.cliquesLink) : '—' }, ctr = function (x) { return m ? P(x.cliquesLink, x.impressoes) : '—' }
  var cpa = function (x) { return m && x.vendas ? R(x.gasto / x.vendas) : '—' }
  if (!ordem.length) return h + '<div class="vazio"><b>Nenhum anúncio nem pedido nesse período</b>' + (m ? 'A campanha desta oferta não apareceu na conta de anúncios.' : 'A leitura da Meta não está disponível agora.') + '</div></section>'
  var tot = ordem.reduce(function (t, k) { var x = L[k]; ['gasto', 'impressoes', 'cliquesLink', 'visitas', 'checkoutsMeta', 'checkouts', 'vendas', 'fat'].forEach(function (f) { t[f] += x[f] }); return t }, vazio('tot', ''))
  var linha = function (x, rot, s, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + esc(rot) + (s ? '<small>' + esc(s) + '</small>' : '') + '</td><td>' + gs(x) + '</td><td>' + nm(x.cliquesLink) + '</td><td>' + cpc(x) + '</td><td>' + ctr(x) + '</td><td>' + nm(x.visitas) + '</td><td>' + nm(x.checkoutsMeta) + '</td><td>' + N(x.checkouts) + '</td><td>' + N(x.vendas) + '</td><td>' + cpa(x) + '</td></tr>' }
  h += '<div class="rola so-pc"><table class="tab"><thead><tr><th>Anúncio</th><th>Gasto</th><th>Cliques</th><th>Custo do clique</th><th title="cliques no link ÷ impressões">Taxa de clique</th><th>Visitas</th><th title="InitiateCheckout contado pela Meta">Pagamento aberto</th><th>Pedidos</th><th>Vendas</th><th>Custo por venda</th></tr></thead><tbody>'
  ordem.forEach(function (k) { var x = L[k]; h += linha(x, nome(x), sub(x)) })
  h += linha(tot, 'Total', '', 'tot') + '</tbody></table></div>'
  var cartao = function (x, rot, s) { return '<div class="ad"><b>' + esc(rot) + '</b>' + (s ? '<small>' + esc(s) + '</small>' : '') + '<div class="n">'
    + '<div><span>Gasto</span><b>' + gs(x) + '</b></div><div><span>Cliques</span><b>' + nm(x.cliquesLink) + '</b></div><div><span>Custo clique</span><b>' + cpc(x) + '</b></div>'
    + '<div><span>Taxa clique</span><b>' + ctr(x) + '</b></div><div><span>Visitas</span><b>' + nm(x.visitas) + '</b></div><div><span>Pagto aberto</span><b>' + nm(x.checkoutsMeta) + '</b></div>'
    + '<div><span>Pedidos</span><b>' + N(x.checkouts) + '</b></div><div><span>Vendas</span><b>' + N(x.vendas) + '</b></div><div><span>Por venda</span><b>' + cpa(x) + '</b></div></div></div>' }
  h += '<div class="ads">' + ordem.map(function (k) { var x = L[k]; return cartao(x, nome(x), sub(x)) }).join('') + cartao(tot, 'Total', '') + '</div>'
  h += '<p class="nota" style="margin-top:12px">' + (m ? 'A venda é ligada ao anúncio pelo link que a pessoa clicou (V1, V2... no utm_content). Anúncio sem código no nome aparece pelo nome, sem pedidos ligados.' : 'Gasto e cliques aparecem quando a Meta estiver disponível' + (c && c.erro ? ' (' + esc(c.erro) + ')' : '') + '. Pedidos e vendas já são do banco.') + '</p>'
  return h + '</section>'
}

function caixaAlunos(P0, T, of) {
  var al = D.alunos.filter(function (a) { return !a.fora && (a.caminho || 'site') === of && noPer(a.criado_em, P0.de, P0.ate) })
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
  var h = '<section class="box"><h2>Alunos ' + tagPer(P0) + '<small>quem comprou por esta oferta nesse período e onde está no método</small></h2>'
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

function caixaPedidos(P0, of) {
  var d0 = daOf(of)
  var F = { todos: real, pagos: pago, esperando: function (p) { return real(p) && p.status === 'aguardando_pagamento' }, cancelados: function (p) { return real(p) && /cancelado|reembolsado/.test(p.status) }, testes: function (p) { return p.teste } }
  var doPer = D.pedidos.filter(function (p) { return d0(p) && noPer(p.criado_em, P0.de, P0.ate) }).sort(function (a, b) { return a.criado_em < b.criado_em ? 1 : -1 })
  var l = doPer.filter(F[filtroPed])
  var h = '<section class="box"><h2>Últimos pedidos ' + tagPer(P0) + '<small>' + doPer.filter(real).length + ' pedido(s) de verdade</small></h2><div class="filtros">'
    + [['todos', 'Todos'], ['pagos', 'Pagos'], ['esperando', 'Sem pagamento'], ['cancelados', 'Cancelados'], ['testes', 'Testes']].map(function (f) { return '<button type="button" data-act="fped" data-v="' + f[0] + '" aria-pressed="' + (filtroPed === f[0]) + '">' + f[1] + ' (' + doPer.filter(F[f[0]]).length + ')</button>' }).join('') + '</div>'
  var sem = of ? semTabela(of) : null
  if (!l.length) return h + '<div class="vazio"><b>' + (sem ? 'Ainda sem dados' : 'Nenhum pedido aqui nesse período') + '</b>' + (sem ? esc(sem) + '.' : 'Os pedidos aparecem assim que alguém vai pro pagamento.') + '</div></section>'
  h += '<div class="lista">' + l.slice(0, 60).map(function (p) {
    var s = STATUS[p.status] || [p.status, ''], et = p.status === 'pago' && ETAPA_PED[p.etapa]
    var de = p.anuncio ? 'anúncio ' + p.anuncio + (p.campanha ? ' · ' + p.campanha : '') : p.campanha ? p.campanha : p.fonte ? p.fonte : 'sem anúncio'
    return '<div class="lin"><div><div class="tt">' + esc(p.codigo) + ' <span class="chip ' + s[1] + '">' + esc(s[0]) + '</span>' + chipCam(p.caminho) + (et ? '<span class="chip ' + et[1] + '">' + et[0] + '</span>' : '') + (p.tipo === 'upsell' ? '<span class="chip roxo">upsell janeiro</span>' : levouExtra(p) ? '<span class="chip roxo">' + (p.tipo === 'bump' ? 'só o extra' : 'com o extra') + '</span>' : '') + (p.teste ? '<span class="chip">teste</span>' : '') + (p.dono ? '<span class="chip">navegador do dono</span>' : '') + '</div>'
      + '<div class="sub">' + esc((p.forma ? (FORMA[p.forma] || p.forma) + ' · ' : '') + de) + '</div></div><div class="dir"><b>' + R(p.preco) + '</b><small>' + dataHora(p.criado_em) + '</small></div></div>'
  }).join('') + '</div>'
  if (l.length > 60) h += '<p class="nota" style="margin-top:10px">Mostrando os 60 mais novos de ' + l.length + '. Escolha um período menor pra ver os outros.</p>'
  return h + '</section>'
}

function caixaDias(P0, of) {
  var dias = [], d = P0.de
  while (!P0.vazio && d <= P0.ate && dias.length < 400) { dias.push(d); d = somaDias(d, 1) }
  var h = '<section class="box"><h2>Dia a dia ' + tagPer(P0) + '<small>faturamento e gasto de anúncio' + (of ? '' : ', todas as ofertas') + '</small></h2>'
  if (!dias.length) return h + '<div class="vazio"><b>Nenhum dia nesse período</b></div></section>'
  var m = metaDe(P0)
  var linhas = dias.map(function (x) { var n = numeros(x, x, null, of); return { d: x, checkouts: n.checkouts.length, vendas: n.vendasProd.length, fat: n.fat, gasto: gastoDia(m, x, of) } })
  var graf = linhas.slice(-31), max = Math.max.apply(null, graf.map(function (l) { return Math.max(l.fat, l.gasto || 0) }).concat([1]))
  h += '<div class="legenda"><span><i style="background:#6d28d9"></i>Faturamento</span><span><i style="background:#c4b5fd"></i>Gasto em anúncio</span></div>'
  h += '<div class="cols">' + graf.map(function (l) { return '<div title="' + dm(l.d) + ': ' + R(l.fat) + ' / ' + (l.gasto == null ? 'sem gasto' : R(l.gasto)) + '"><div class="par"><i class="v" style="height:' + l.fat / max * 100 + '%"></i><i class="g" style="height:' + (l.gasto || 0) / max * 100 + '%"></i></div><span>' + (graf.length > 16 ? dm(l.d).slice(0, 2) : dm(l.d)) + '</span></div>' }).join('') + '</div>'
  h += '<div class="rola"><table class="tab"><thead><tr><th>Dia</th><th class="cel-fora">Pedidos</th><th>Vendas</th><th>Faturamento</th><th>Anúncio</th></tr></thead><tbody>'
    + linhas.slice().reverse().map(function (l) { return '<tr><td>' + dm(l.d) + '</td><td class="cel-fora">' + l.checkouts + '</td><td>' + l.vendas + '</td><td>' + R(l.fat) + '</td><td>' + (l.gasto == null ? '—' : R(l.gasto)) + '</td></tr>' }).join('') + '</tbody></table></div>'
  return h + '</section>'
}

document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-act]'); if (!b) return
  if (b.dataset.act === 'per') mudaPer(b.dataset.v)
  if (b.dataset.act === 'of') mudaOf(b.dataset.v)
  if (b.dataset.act === 'fped') { filtroPed = b.dataset.v; desenha() }
})
window.addEventListener('hashchange', function () { var h = (location.hash.match(/oferta=([a-z]+)/) || [])[1]; if (h && h !== OF && (h === 'todas' || ofDe(h))) mudaOf(h) })
$('bAtualiza').onclick = function () { carrega(true) }
$('bSair').onclick = function () { SENHA = ''; try { localStorage.setItem('cdv_painel_senha', '') } catch (x) {} mostraLogin('') }
$('flogin').onsubmit = function (e) { e.preventDefault(); SENHA = $('senha').value.trim(); try { localStorage.setItem('cdv_painel_senha', SENHA) } catch (x) {} carrega(true) }
if (SENHA) carrega(); else mostraLogin('')
setInterval(function () { if (!document.hidden && SENHA && D) carrega() }, 120000)
