// Mais estrelas no Google: área do aluno (13/12). Cópia adaptada de public/clientesdevolta/app.js. HTML/JS puro, celular primeiro.
// Telas pelo endereço (#perfil, #missao/ID, #ferramenta/ABA), pra o botão de voltar do celular funcionar.
// A ferramenta Pedir em levas roda 100% aqui: a lista de clientes fica no localStorage e NUNCA vai pro servidor; só os totais vão (POST resultado).
(function () {
  'use strict'
  var $ = function (id) { return document.getElementById(id) }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  var mostra = function (el, sim) { (typeof el === 'string' ? $(el) : el).classList.toggle('oculto', !sim) }
  var msg = function (id, tipo, texto) { $(id).innerHTML = texto ? '<div class="' + tipo + '">' + esc(texto) + '</div>' : '' }
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch (e) { return null } }
  // dia do celular (não o UTC do toISOString: depois das 21h viraria amanhã e a leva de 40 por dia contaria errado)
  var hojeLocal = function (quando) { var d = quando ? new Date(quando) : new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
  var num = function (n) { return (+n || 0).toLocaleString('pt-BR') }
  var notaTx = function (n) { return n ? String(n).replace('.', ',') : '-' }

  // ---------- acesso ----------
  var q = new URLSearchParams(location.search)
  var T = q.get('t') || ls('est_t') || ''
  if (q.get('t')) { ls('est_t', q.get('t')); history.replaceState(null, '', location.pathname + location.hash) }   // tira o token do endereço (não fica no histórico)
  var A = null, ONDA = 40

  function api(caminho, corpo) {
    var o = corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ t: T }, corpo)) } : { cache: 'no-store' }
    return fetch('/api/estrelas/' + caminho, o).then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { if (!r.ok) { var e = new Error(j.erro || 'erro ' + r.status); e.status = r.status; throw e } return j }) })
  }

  var TELAS = ['t-entrar', 't-perfil', 't-inicio', 't-missao', 't-ferramenta']
  function tela(id) { mostra('carregando', false); TELAS.forEach(function (t) { mostra(t, t === id) }); mostra('bt-voltar', id === 't-missao' || id === 't-ferramenta' || (id === 't-perfil' && A && A.perfil && A.perfil.atualizado_em)); window.scrollTo(0, 0) }

  function entrar(texto) { tela('t-entrar'); if (texto) $('entrar-texto').textContent = texto }
  $('bt-reenviar').addEventListener('click', function () {
    var email = $('entrar-email').value.trim(), bt = this
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return msg('entrar-msg', 'erro', 'Confere o e-mail.')
    bt.disabled = true
    fetch('/api/estrelas/reenvia-acesso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) })
      .then(function (r) { return r.json() }).then(function (j) { msg('entrar-msg', j.ok ? 'ok' : 'erro', j.mensagem || j.erro || 'Tenta de novo.') })
      .catch(function () { msg('entrar-msg', 'erro', 'Sem conexão. Tenta de novo.') }).then(function () { bt.disabled = false })
  })

  function carrega() {
    if (!T) return entrar()
    return api('aluno?t=' + encodeURIComponent(T)).then(function (d) {
      A = d; ONDA = d.onda_por_dia || 40
      $('topo-sub').textContent = d.nome ? 'Olá, ' + primeiroNome(d.nome) : 'com a Maia'
      rota()
    }).catch(function (e) {
      if (e.status === 404) { ls('est_t', null); T = ''; entrar('Esse link de acesso não vale mais. Escreve o e-mail da compra que a gente manda o link certo.') }
      else { $('carregando').textContent = 'Não deu pra abrir agora. Confere a internet e recarrega a página.' }
    })
  }

  // ---------- rotas ----------
  function rota() {
    if (!A) return
    var h = location.hash.replace(/^#/, '').split('/')
    if (h[0] === 'perfil') return telaPerfil()
    // o perfil pode ter vindo da prévia grátis (negócio, cidade, ramo): mesmo assim a pessoa confere uma vez
    if (!A.perfil || !A.perfil.ramo || !A.perfil.atualizado_em) return telaPerfil()
    if (h[0] === 'missao' && h[1]) return telaMissao(h[1])
    if (h[0] === 'ferramenta') return telaFerramenta(h[1] || 'lista')
    telaInicio()
  }
  window.addEventListener('hashchange', rota)
  $('bt-voltar').addEventListener('click', function () { if (history.length > 1 && location.hash) history.back(); else location.hash = '' })

  // ---------- perfil ----------
  var PERFIL = { negocio: 'p-negocio', ramo: 'p-ramo', cidade: 'p-cidade', atende: 'p-atende', contatos_onde: 'p-contatos' }
  function telaPerfil() {
    tela('t-perfil')
    Object.keys(PERFIL).forEach(function (k) { var el = $(PERFIL[k]), v = (A.perfil || {})[k] || ''; if (el.tagName === 'SELECT' && v && ![].some.call(el.options, function (o) { return o.text === v })) { var o = document.createElement('option'); o.text = v; el.add(o) } el.value = v })
  }
  $('bt-perfil').addEventListener('click', function () {
    var p = {}, bt = this
    Object.keys(PERFIL).forEach(function (k) { p[k] = $(PERFIL[k]).value.trim() })
    if (!p.ramo) return msg('perfil-msg', 'erro', 'Conta pelo menos o ramo do teu negócio.')
    if (!p.negocio || !p.cidade) return msg('perfil-msg', 'erro', 'Escreve o nome do negócio e a cidade: é com eles que eu acho a tua ficha no Google.')
    bt.disabled = true
    api('perfil', { perfil: p }).then(function (j) {
      A.perfil = j.perfil; msg('perfil-msg', '', ''); location.hash = ''; rota()
      // primeira vez: se o painel ainda não tem o "no começo", lê o Google sozinho (em silêncio; se não achar, a pessoa anota à mão)
      if (!A.resultado || A.resultado.inicio_total == null) api('resultado', { google: true }).then(function (r) { A.resultado = r.resultado; if (!location.hash) telaInicio() }).catch(function () {})
    }).catch(function (e) { msg('perfil-msg', 'erro', e.message) }).then(function () { bt.disabled = false })
  })

  // ---------- painel Estrelas ----------
  function placar() {
    var r = A.resultado || {}, t = totaisFila()
    var novas = r.inicio_total != null && r.agora_total != null ? Math.max(0, r.agora_total - r.inicio_total) : null
    return { r: r, novas: novas, pedidos: (+r.pedidos || 0) + Math.max(t.enviados, +r.fila_enviados || 0), avaliaram: Math.max(t.avaliaram, +r.avaliaram || 0) }
  }
  function painel(id, idMeta) {
    var p = placar(), r = p.r, meta = (A.meta && A.meta.avaliacoes) || 30, dias = (A.meta && A.meta.dias) || 30
    $(id).innerHTML = '<div class="grande"><small>Avaliações novas desde o começo</small><b>' + (p.novas == null ? '-' : num(p.novas)) + '</b></div>' +
      '<div><small>No começo</small><b>' + (r.inicio_total == null ? '-' : num(r.inicio_total)) + '</b><span class="mudo pequeno">nota ' + notaTx(r.inicio_nota) + '</span></div>' +
      '<div><small>Agora</small><b>' + (r.agora_total == null ? '-' : num(r.agora_total)) + '</b><span class="mudo pequeno">nota ' + notaTx(r.agora_nota) + '</span></div>' +
      '<div><small>Pedidos enviados</small><b>' + num(p.pedidos) + '</b></div>'
    if (!idMeta) return
    var feito = Math.min(100, Math.round((p.novas || 0) * 100 / meta))
    var dia = r.inicio_em ? Math.max(1, Math.ceil((Date.now() - Date.parse(r.inicio_em)) / 864e5)) : null
    $(idMeta).innerHTML = '<div class="linha entre"><span>Meta: ' + meta + ' novas em ' + dias + ' dias</span><span>' + (p.novas || 0) + ' de ' + meta + '</span></div><div class="barra"><i style="width:' + feito + '%"></i></div>' +
      '<p class="mudo">' + (r.inicio_total == null ? 'Abre a aba Estrelas da ferramenta e toca em "Ler do Google agora" pra marcar o começo.' : (dia ? 'Dia ' + dia + ' desde o começo. ' : '') + (r.google_nome ? 'Ficha lida: ' + esc(r.google_nome) + '. ' : '') + 'É meta, não promessa: depende de quantos clientes tu atende e pede.') + '</p>'
  }

  // ---------- início ----------
  function telaInicio() {
    tela('t-inicio')
    $('ola').textContent = A.nome ? 'Olá, ' + primeiroNome(A.nome) : 'Olá'
    painel('painel-inicio', 'meta-inicio')
    var feitas = A.missoes.filter(function (m) { return A.progresso[m.id] }).length
    $('prog-txt').textContent = feitas + ' de ' + A.missoes.length + ' missões'
    $('prog-barra').style.width = Math.round(feitas * 100 / Math.max(1, A.missoes.length)) + '%'
    var proxima = A.missoes.find(function (m) { return !A.progresso[m.id] })
    $('lista-missoes').innerHTML = A.missoes.map(function (m) {
      var feita = !!A.progresso[m.id]
      var st = feita ? '<span class="st verde">Concluída</span>' : (proxima && proxima.id === m.id ? '<span class="st roxo">Agora</span>' : '')
      return '<button type="button" class="missao' + (feita ? ' feita' : '') + '" data-m="' + esc(m.id) + '"><span class="n">' + (feita ? 'ok' : m.numero) + '</span><span style="flex:1;min-width:0"><b>' + esc(m.titulo) + '</b><span>' + esc(m.resumo) + '</span></span>' + st + '</button>'
    }).join('')
    var resta = A.limite_mensagens - A.mensagens_usadas
    $('aviso-limite').innerHTML = A.mensagens_usadas >= A.aviso_mensagens ? '<div class="aviso">Tu ainda tem ' + Math.max(0, resta) + ' mensagens com a Maia. As missões, as entregas e a ferramenta continuam abertas sempre.</div>' : ''
  }
  $('lista-missoes').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (b) location.hash = 'missao/' + b.getAttribute('data-m') })
  $('bt-abre-ferramenta').addEventListener('click', function () { location.hash = 'ferramenta/lista' })
  $('bt-editar-perfil').addEventListener('click', function () { location.hash = 'perfil' })

  // ---------- missão ----------
  var M = null, enviando = false
  var fotoMaia = '<span class="quem"><img src="/estrelas/maia.jpg" alt="">Maia</span>'
  var NOME_ABA = { lista: 'Abrir a ferramenta: a lista', mensagem: 'Abrir a mensagem e o cartão com QR', fila: 'Abrir a fila de pedidos', estrelas: 'Abrir o painel Estrelas' }
  // a ajuda certa aparece onde a dúvida surge (uma fonte só, em app.html #ajudas)
  function ajudaNaMissao(id) {
    var caixa = $('m-ajuda'), fonte = document.querySelector('#ajudas [data-ajuda="' + id + '"]')
    caixa.innerHTML = ''
    if (!fonte) return
    var d = document.createElement('details'); d.className = 'ajuda'
    var s = document.createElement('summary'); s.textContent = fonte.getAttribute('data-titulo')
    var c = document.createElement('div'); c.className = 'ajuda-corpo'; c.innerHTML = fonte.innerHTML
    d.appendChild(s); d.appendChild(c); caixa.appendChild(d)
  }
  function telaMissao(id) {
    M = A.missoes.find(function (m) { return m.id === id })
    if (!M) { location.hash = ''; return }
    tela('t-missao')
    $('m-num').textContent = 'Missão ' + M.numero
    $('m-titulo').textContent = M.titulo
    $('m-objetivo').textContent = M.objetivo
    $('m-entrega-desc').textContent = M.entrega
    mostra('m-link', M.id === 'ficha')
    if (M.id === 'ficha') { $('m-link-in').value = (A.perfil || {}).link_avaliacao || ''; atualizaTeste(); msg('m-link-msg', '', '') }
    var marcados = lista().check[M.id] || {}
    $('m-checklist').innerHTML = M.checklist.map(function (c, i) { return '<label class="check"><input type="checkbox" data-i="' + i + '"' + (marcados[i] ? ' checked' : '') + '><span>' + esc(c) + '</span></label>' }).join('')
    mostra('bt-m-ferramenta', !!M.ferramenta_aba)
    if (M.ferramenta_aba) $('bt-m-ferramenta').textContent = NOME_ABA[M.ferramenta_aba] || 'Abrir a ferramenta'
    ajudaNaMissao(M.id)
    $('m-entrega').value = A.entregas[M.id] || ''
    msg('m-entrega-msg', '', '')
    botaoConcluir()
    avisoChat()
    $('chat').innerHTML = '<div class="msg maia">' + fotoMaia + esc(M.abertura) + '</div><div class="msg maia digitando">Carregando a conversa...</div>'
    var mid = M.id
    api('aluno?t=' + encodeURIComponent(T) + '&missao=' + encodeURIComponent(mid)).then(function (d) {
      if (!M || M.id !== mid) return
      $('chat').innerHTML = '<div class="msg maia">' + fotoMaia + esc(M.abertura) + '</div>'
      ;(d.mensagens || []).forEach(function (m) { bolha(m.papel === 'assistant' ? 'maia' : 'eu', m.texto) })
    }).catch(function () { $('chat').lastChild.textContent = 'Não deu pra carregar a conversa. Recarrega a página.' })
  }
  // o link de avaliação (missão 1): salva no perfil e dá pra testar
  function linkNormal(v) { v = String(v || '').replace(/\s+/g, ''); if (!v) return ''; return /^https?:\/\//i.test(v) ? v : 'https://' + v }
  function atualizaTeste() { var l = linkNormal($('m-link-in').value); $('bt-link-testar').href = l || '#'; $('bt-link-testar').classList.toggle('oculto', !l) }
  $('m-link-in').addEventListener('input', atualizaTeste)
  $('bt-link-salvar').addEventListener('click', function () {
    var l = linkNormal($('m-link-in').value), bt = this
    if (!l) return msg('m-link-msg', 'erro', 'Cola o link que o Google mostra em "Pedir avaliações".')
    bt.disabled = true
    api('perfil', { perfil: { link_avaliacao: l } }).then(function (j) {
      A.perfil = j.perfil; $('m-link-in').value = j.perfil.link_avaliacao; atualizaTeste()
      msg('m-link-msg', /g\.page\/r\/|google\.com|goo\.gl|maps\.app/i.test(l) ? 'ok' : 'aviso', /g\.page\/r\/|google\.com|goo\.gl|maps\.app/i.test(l) ? 'Link salvo. Ele já entra nas mensagens e no cartão com QR.' : 'Link salvo, mas ele não parece um link do Google. Toca em "Testar o link" pra conferir.')
    }).catch(function (e) { msg('m-link-msg', 'erro', e.message) }).then(function () { bt.disabled = false })
  })
  function bolha(quem, texto) {
    var d = document.createElement('div')
    d.className = 'msg ' + quem
    if (quem === 'maia') { d.innerHTML = fotoMaia + '<span class="corpo"></span><div class="acoes"><button type="button" data-salvar>Salvar como minha entrega</button></div>'; d.querySelector('.corpo').textContent = texto }
    else d.textContent = texto
    $('chat').appendChild(d)
    return d
  }
  function avisoChat() {
    var resta = A.limite_mensagens - A.mensagens_usadas
    $('chat-aviso').innerHTML = resta <= 0 ? '<div class="aviso">Tu usou as ' + A.limite_mensagens + ' mensagens com a Maia. O passo a passo, as entregas e a ferramenta continuam abertos.</div>'
      : A.mensagens_usadas >= A.aviso_mensagens ? '<div class="aviso">Restam ' + resta + ' mensagens com a Maia. Aproveita pra pedir os textos prontos.</div>' : ''
  }
  $('m-checklist').addEventListener('change', function (e) {
    var i = e.target.getAttribute('data-i'); if (i == null) return
    var L = lista(); L.check[M.id] = L.check[M.id] || {}; L.check[M.id][i] = e.target.checked; salva(L)
  })
  $('bt-m-ferramenta').addEventListener('click', function () { location.hash = 'ferramenta/' + (M.ferramenta_aba || 'lista') })
  $('chat').addEventListener('click', function (e) {
    var b = e.target.closest('[data-salvar]'); if (!b) return
    var texto = b.closest('.msg').querySelector('.corpo').textContent
    $('m-entrega').value = texto
    salvaEntrega(texto, b)
  })
  function salvaEntrega(texto, bt) {
    return api('entrega', { missao: M.id, texto: texto }).then(function (j) {
      A.entregas = j.entregas; msg('m-entrega-msg', 'ok', 'Entrega salva.')
      // a mensagem da missão 3 alimenta a ferramenta (se ainda não foi mexida à mão)
      if (M.id === 'mensagem') { var L = lista(); if (!L.msg_mexida) { L.msg = null; L.lembrete = null; salva(L) } }
      // a entrega da missão 1 com um link do Google dentro: salva o link no perfil também
      if (M.id === 'ficha' && !(A.perfil || {}).link_avaliacao) { var m = String(texto).match(/(?:https?:\/\/)?g\.page\/r\/\S+/i); if (m) api('perfil', { perfil: { link_avaliacao: m[0].replace(/[.,;)]+$/, '') } }).then(function (j) { A.perfil = j.perfil; $('m-link-in').value = j.perfil.link_avaliacao; atualizaTeste() }).catch(function () {}) }
      if (bt) { bt.textContent = 'Salvo como entrega'; setTimeout(function () { bt.textContent = 'Salvar como minha entrega' }, 3000) }
    }).catch(function (e) { msg('m-entrega-msg', 'erro', e.message) })
  }
  $('bt-salvar-entrega').addEventListener('click', function () { salvaEntrega($('m-entrega').value) })
  function botaoConcluir() { var f = !!A.progresso[M.id]; $('bt-concluir').textContent = f ? 'Missão concluída (tocar pra reabrir)' : 'Concluir missão'; $('bt-concluir').className = 'bt ' + (f ? 'sec' : 'verde') }
  $('bt-concluir').addEventListener('click', function () {
    var bt = this, concluir = !A.progresso[M.id]
    bt.disabled = true
    api('entrega', { missao: M.id, concluida: concluir }).then(function (j) {
      A.progresso = j.progresso; botaoConcluir()
      if (concluir) { var prox = A.missoes.find(function (m) { return !A.progresso[m.id] }); location.hash = prox ? 'missao/' + prox.id : '' }
    }).catch(function (e) { alert(e.message) }).then(function () { bt.disabled = false })
  })

  // chat em streaming: a resposta aparece enquanto a Maia escreve
  function enviaChat() {
    var t = $('chat-texto').value.trim()
    if (!t || enviando || !M) return
    if (A.mensagens_usadas >= A.limite_mensagens) return avisoChat()
    enviando = true; $('bt-enviar').disabled = true
    $('chat-texto').value = ''; ajustaAltura()
    bolha('eu', t)
    var b = bolha('maia', ''), corpo = b.querySelector('.corpo'), acoes = b.querySelector('.acoes')
    acoes.classList.add('oculto'); corpo.innerHTML = '<span class="digitando">Maia está escrevendo...</span>'
    b.scrollIntoView({ behavior: 'smooth', block: 'end' })
    var texto = '', mid = M.id
    fetch('/api/estrelas/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: T, missao: mid, texto: t }) })
      .then(function (r) {
        if (!r.ok) return r.json().catch(function () { return {} }).then(function (j) { if (j.limite) A.mensagens_usadas = A.limite_mensagens; throw new Error(j.erro || 'A Maia não conseguiu responder agora.') })
        var resta = +r.headers.get('X-Restantes'); if (!isNaN(resta)) A.mensagens_usadas = A.limite_mensagens - resta
        if (!r.body || !r.body.getReader) return r.text().then(function (x) { texto = x; corpo.textContent = x })
        var leitor = r.body.getReader(), dec = new TextDecoder()
        var passo = function () {
          return leitor.read().then(function (p) {
            if (p.done) return
            texto += dec.decode(p.value, { stream: true }); corpo.textContent = texto
            if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 220) b.scrollIntoView({ block: 'end' })
            return passo()
          })
        }
        return passo()
      })
      .then(function () { if (texto.trim()) acoes.classList.remove('oculto'); else corpo.textContent = 'A Maia não conseguiu responder agora. Tenta de novo.' })
      .catch(function (e) { corpo.textContent = e.message })
      .then(function () { enviando = false; $('bt-enviar').disabled = false; avisoChat() })
  }
  $('bt-enviar').addEventListener('click', enviaChat)
  function ajustaAltura() { var el = $('chat-texto'); el.style.height = 'auto'; el.style.height = Math.min(160, el.scrollHeight + 2) + 'px' }
  $('chat-texto').addEventListener('input', ajustaAltura)

  // =====================================================================
  // FERRAMENTA PEDIR EM LEVAS (só no navegador)
  // =====================================================================
  var CHAVE = 'est_lista_' + (T || 'x').slice(0, 10)
  var LISTA = null
  function lista() {
    if (LISTA) return LISTA
    try { LISTA = JSON.parse(ls(CHAVE) || 'null') } catch (e) { LISTA = null }
    LISTA = LISTA || {}
    LISTA.contatos = LISTA.contatos || []; LISTA.check = LISTA.check || {}
    return LISTA
  }
  function salva(L) { LISTA = L; ls(CHAVE, JSON.stringify(L)); agendaResultado() }

  // ---- celular brasileiro: DDD, 9º dígito, 55 ----
  var DDDS = '11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' ')
  function normaliza(bruto, dddPadrao) {
    var d = String(bruto || '').replace(/\D/g, '')
    if (!d) return null
    d = d.replace(/^00/, '')
    if (/^55\d{10,11}$/.test(d)) d = d.slice(2)
    if (d.charAt(0) === '0') { d = d.replace(/^0+/, ''); if (d.length === 12 || d.length === 13) d = d.slice(2) }   // 0 + operadora (ex.: 0 15 51 9...)
    if (d.length === 8 || d.length === 9) { if (!dddPadrao) return null; d = dddPadrao + d }
    if (d.length === 10) {
      var c = d.charAt(2)
      if (c >= '6') d = d.slice(0, 2) + '9' + d.slice(2)   // celular antigo, sem o 9 da frente
      else return null                                      // telefone fixo: não tem WhatsApp na maioria
    }
    if (d.length !== 11 || d.charAt(2) !== '9' || DDDS.indexOf(d.slice(0, 2)) < 0) return null
    return '55' + d
  }
  function formata(f) { var d = String(f).slice(2); return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7) }
  function limpaNome(n) { return String(n || '').replace(/[^\p{L}\p{N} .'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) }
  function primeiroNome(n) {
    var p = limpaNome(n).split(' ').filter(function (x) { return /\p{L}{2,}/u.test(x) })[0] || ''
    return p ? p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1).toLocaleLowerCase('pt-BR') : ''
  }

  // ---- leitura: texto colado, CSV e VCF ----
  var FONE_RE = /(\+?\d[\d\s().-]{6,}\d)/
  function deTexto(txt) {
    return String(txt).split(/\r?\n/).map(function (l) {
      var m = l.match(FONE_RE); if (!m) return null
      return { nome: l.replace(m[0], ' ').replace(/[-:;,|\t]+/g, ' '), fone: m[0] }
    }).filter(Boolean)
  }
  function linhasCsv(txt) {
    var prim = String(txt).split(/\r?\n/)[0] || ''
    var sep = [';', ',', '\t'].sort(function (a, b) { return prim.split(b).length - prim.split(a).length })[0]
    var linhas = [], campo = '', linha = [], aspas = false
    for (var i = 0; i < txt.length; i++) {
      var ch = txt[i]
      if (aspas) { if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i++ } else aspas = false } else campo += ch; continue }
      if (ch === '"') aspas = true
      else if (ch === sep) { linha.push(campo); campo = '' }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; linha.push(campo); linhas.push(linha); linha = []; campo = '' }
      else campo += ch
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha) }
    return linhas.filter(function (l) { return l.some(function (c) { return c.trim() }) })
  }
  function deCsv(txt) {
    var L = linhasCsv(txt); if (!L.length) return []
    var cab = L[0].map(function (c) { return c.trim().toLowerCase() })
    var iF = cab.findIndex(function (c) { return /(celular|whats|telefone|fone|phone|mobile|cel\b|contato)/.test(c) })
    var iN = cab.findIndex(function (c) { return /^(nome|name|cliente|first name|given name|nome completo)/.test(c) })
    var comCab = iF >= 0
    var corpo = comCab ? L.slice(1) : L
    if (!comCab) {
      // sem cabeçalho: a coluna com mais números é o celular; a primeira coluna com letras é o nome
      var n = Math.max.apply(null, corpo.map(function (l) { return l.length }))
      var pont = []; for (var j = 0; j < n; j++) pont.push(corpo.filter(function (l) { return (String(l[j] || '').replace(/\D/g, '').length >= 8) }).length)
      iF = pont.indexOf(Math.max.apply(null, pont))
      for (var k = 0; k < n; k++) if (k !== iF && corpo.some(function (l) { return /\p{L}{2,}/u.test(l[k] || '') })) { iN = k; break }
    }
    // planilhas do Google Contatos: "Phone 1 - Value"; se a coluna do nome não existir, tenta "First Name" + "Last Name"
    var iSob = cab.findIndex(function (c) { return /^(sobrenome|last name|family name)/.test(c) })
    return corpo.map(function (l) { return { nome: (iN >= 0 ? l[iN] : '') + (iSob >= 0 && l[iSob] ? ' ' + l[iSob] : ''), fone: iF >= 0 ? l[iF] : '' } })
  }
  function qp(s) {   // QUOTED-PRINTABLE (contatos exportados de alguns Android)
    try { var b = s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)) }); return decodeURIComponent(escape(b)) } catch (e) { return s }
  }
  function deVcf(txt) {
    var out = []
    String(txt).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1).forEach(function (bloco) {
      var nome = '', n = '', fones = []
      bloco.split(/\r?\n/).forEach(function (linha) {
        var i = linha.indexOf(':'); if (i < 0) return
        var chave = linha.slice(0, i).replace(/^item\d+\./i, ''), valor = linha.slice(i + 1).trim()
        var tipo = chave.split(';')[0].toUpperCase()
        if (/QUOTED-PRINTABLE/i.test(chave)) valor = qp(valor)
        if (tipo === 'FN') nome = valor
        else if (tipo === 'N') n = valor.split(';').slice(0, 2).reverse().join(' ')
        else if (tipo === 'TEL') fones.push({ v: valor, cel: /CELL|MOBILE|WHATSAPP/i.test(chave) })
      })
      fones.sort(function (a, b) { return (b.cel ? 1 : 0) - (a.cel ? 1 : 0) })
      if (fones.length) out.push({ nome: nome || n, fone: fones[0].v, outros: fones.slice(1).map(function (f) { return f.v }) })
    })
    return out
  }

  function importa(itens) {
    var L = lista(), ddd = $('f-ddd').value.replace(/\D/g, ''), porFone = {}, novos = 0, repetidos = 0, invalidos = 0
    L.contatos.forEach(function (c) { porFone[c.fone] = c })
    itens.forEach(function (it) {
      var f = normaliza(it.fone, ddd)
      if (!f && it.outros) for (var i = 0; i < it.outros.length && !f; i++) f = normaliza(it.outros[i], ddd)
      if (!f) { invalidos++; return }
      var nome = limpaNome(it.nome)
      if (porFone[f]) { repetidos++; if (!porFone[f].nome && nome) porFone[f].nome = nome; return }
      var c = { id: f, nome: nome, fone: f, grupo: null, enviado_em: null, respondeu: false, comprou: false, valor: 0 }
      porFone[f] = c; L.contatos.push(c); novos++
    })
    if (ddd) ls('est_ddd', ddd)
    salva(L)
    msg('f-msg', novos ? 'ok' : 'aviso', novos + ' contato' + (novos === 1 ? '' : 's') + ' novo' + (novos === 1 ? '' : 's') + ' na lista. ' + (repetidos ? repetidos + ' repetido' + (repetidos === 1 ? '' : 's') + ' (já estava' + (repetidos === 1 ? '' : 'm') + ' na lista). ' : '') + (invalidos ? invalidos + ' sem celular válido (fixo, sem DDD ou incompleto).' : ''))
    desenhaLista()
  }
  $('bt-colar').addEventListener('click', function () { var t = $('f-colar').value; if (!t.trim()) return; importa(deTexto(t)); $('f-colar').value = '' })
  $('f-arquivo').addEventListener('change', function () {
    var arq = this.files && this.files[0]; if (!arq) return
    var r = new FileReader()
    r.onload = function () {
      var txt = String(r.result || '')
      if (/BEGIN:VCARD/i.test(txt)) importa(deVcf(txt))
      else if (/\.csv$/i.test(arq.name) || /[;,\t]/.test(txt.split(/\r?\n/)[0] || '')) importa(deCsv(txt))
      else importa(deTexto(txt))
      $('f-arquivo').value = ''
    }
    r.onerror = function () { msg('f-msg', 'erro', 'Não deu pra ler o arquivo.') }
    r.readAsText(arq, 'utf-8')
  })
  $('bt-apagar-lista').addEventListener('click', function () {
    if (!confirm('Apagar toda a lista deste celular? Os números do painel também zeram.')) return
    var L = lista(); L.contatos = []; salva(L); desenhaLista(); msg('f-msg', 'ok', 'Lista apagada.')
  })
  $('f-busca').addEventListener('input', function () { desenhaLista() })
  $('f-contatos').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tira]'); if (!b) return
    var L = lista(); L.contatos = L.contatos.filter(function (c) { return c.id !== b.getAttribute('data-tira') }); salva(L); desenhaLista()
  })
  function filtro(c, termo) { if (!termo) return true; termo = termo.toLowerCase(); return (c.nome || '').toLowerCase().indexOf(termo) >= 0 || c.fone.indexOf(termo.replace(/\D/g, '') || '@') >= 0 }
  function desenhaLista() {
    var L = lista(), termo = $('f-busca').value.trim(), vis = L.contatos.filter(function (c) { return filtro(c, termo) })
    $('f-total').textContent = L.contatos.length + ' contato' + (L.contatos.length === 1 ? '' : 's')
    $('f-contatos').innerHTML = vis.slice(0, 300).map(function (c) {
      return '<div class="contato"><div class="quem"><b>' + esc(c.nome || 'Sem nome') + '</b><span>' + formata(c.fone) + '</span></div><button class="bt link" type="button" data-tira="' + c.id + '">Tirar</button></div>'
    }).join('') + (vis.length > 300 ? '<p class="mudo pequeno">Mostrando 300 de ' + vis.length + '. Use a busca pra achar os outros.</p>' : '') + (!L.contatos.length ? '<p class="mudo pequeno">A lista está vazia. Cola os contatos ou sobe o arquivo acima.</p>' : '')
  }

  // ---- a mensagem e o lembrete (começam com a entrega da missão 3) ----
  // padrão honesto: pede a opinião sincera, sem nada em troca, sem pedir nota (regras do Google)
  var MSG_PADRAO = 'Oi, {nome}, tudo bem? Obrigado por ter vindo aqui. Se puder, conta no Google como foi o teu atendimento: tua opinião sincera ajuda outras pessoas da cidade a nos encontrar. Leva um minuto: {link}'
  var LEMB_PADRAO = 'Oi, {nome}, só pra não passar: se tiver um minutinho, tua avaliação no Google ajuda muito. {link} Obrigado!'
  // as peças da missão 3 vêm com o título numa linha e o texto entre aspas: a 1ª é o WhatsApp, a 2ª o lembrete
  function daMissao() {
    var em = (A.entregas && A.entregas.mensagem) || '', out = [], re = /["“]([^"”]{30,})["”]/g, m
    while ((m = re.exec(em))) out.push(m[1].trim())
    return { msg: out[0] || '', lembrete: out[1] || '' }
  }
  function textos() {
    var L = lista(), d = daMissao()
    return { msg: L.msg || d.msg || MSG_PADRAO, lembrete: L.lembrete || d.lembrete || LEMB_PADRAO }
  }
  function link() { return (A.perfil || {}).link_avaliacao || '' }
  function monta(t, c) {
    var p = primeiroNome(c && c.nome), l = link()
    t = p ? t.replace(/\{nome\}/gi, p) : t.replace(/,?\s*\{nome\}/gi, '')
    return t.replace(/\{link\}/gi, l || '[teu link de avaliação]')
  }
  // aviso se a mensagem quebra uma regra do Google (troca, nota, filtro)
  function regraQuebrada(t) {
    t = String(t || '').toLowerCase()
    if (/brinde|desconto|cupom|sorteio|ganh[ae]|grátis|gratis|presente|em troca/.test(t)) return 'A mensagem fala em brinde, desconto ou algo em troca. O Google proíbe oferecer qualquer coisa por avaliação: tira essa parte.'
    if (/5 estrelas|cinco estrelas|nota (máxima|maxima|10)|nota alta/.test(t)) return 'A mensagem pede uma nota. O Google proíbe sugerir a nota: pede a opinião sincera.'
    if (/se (você |tu )?gostou|se não gostou|se nao gostou|se ficou satisfeit/.test(t)) return 'A mensagem pede só pra quem gostou. O Google proíbe filtrar quem avalia: pede pra todo mundo, a opinião sincera.'
    if (!/\{link\}/i.test(t)) return 'Falta o {link} na mensagem: sem ele, o cliente tem que procurar a tua ficha sozinho e quase sempre desiste.'
    return ''
  }
  function desenhaMensagem() {
    var tx = textos()
    $('ms-msg').value = tx.msg; $('ms-lembrete').value = tx.lembrete
    previaMsg(); desenhaCartao()
  }
  function previaMsg() {
    var ex = lista().contatos.find(function (c) { return primeiroNome(c.nome) }) || { nome: 'Maria' }
    $('ms-previa').textContent = monta($('ms-msg').value || MSG_PADRAO, ex)
    var r = regraQuebrada($('ms-msg').value) || (!link() ? 'Ainda falta o teu link de avaliação: salva ele na missão 1.' : '')
    $('ms-aviso').innerHTML = r ? '<div class="aviso">' + esc(r) + '</div>' : ''
  }
  var tempoMsg = null
  ;['ms-msg', 'ms-lembrete'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      var L = lista(); L.msg = $('ms-msg').value.slice(0, 1500); L.lembrete = $('ms-lembrete').value.slice(0, 800); L.msg_mexida = true; salva(L)
      clearTimeout(tempoMsg); tempoMsg = setTimeout(previaMsg, 250)
    })
  })
  function copia(texto, bt) {
    var feito = function () { var t = bt.textContent; bt.textContent = 'Copiada'; setTimeout(function () { bt.textContent = t }, 2500) }
    var reserva = function () { var ta = document.createElement('textarea'); ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); feito() } catch (e) { alert('Não deu pra copiar. Toca e segura no texto da mensagem pra copiar.') } document.body.removeChild(ta) }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(feito, reserva); else reserva()
  }
  $('bt-ms-copiar').addEventListener('click', function () { copia(String($('ms-msg').value || MSG_PADRAO).replace(/\{link\}/gi, link() || '{link}'), this) })
  $('bt-ms-puxar').addEventListener('click', function () {
    var d = daMissao()
    if (!d.msg) return alert('Ainda não tem mensagem salva na missão 3. Faz a missão com a Maia e toca em "Salvar como minha entrega".')
    var L = lista(); L.msg = null; L.lembrete = null; L.msg_mexida = false; salva(L); desenhaMensagem()
  })
  // o cartão com código QR (o QR é gerado a partir do link público de avaliação)
  function desenhaCartao() {
    var l = link(), neg = (A.perfil || {}).negocio || ''
    if (!l) { $('ms-cartao').innerHTML = '<div class="aviso">Salva o teu link de avaliação na missão 1 que o cartão aparece aqui.</div>'; mostra('bt-imprimir', false); return }
    mostra('bt-imprimir', true)
    $('ms-cartao').innerHTML = '<div class="cartao-qr"><p class="cq-tit">Como foi o teu atendimento?</p><p class="cq-sub">Conta no Google, com a tua opinião sincera. Aponta a câmera do celular pro código.</p>' +
      '<img alt="Código QR do link de avaliação" src="https://api.qrserver.com/v1/create-qr-code/?size=400x400&margin=8&data=' + encodeURIComponent(l) + '">' +
      '<div class="cq-est"><i class="estrela"></i><i class="estrela"></i><i class="estrela"></i><i class="estrela"></i><i class="estrela"></i></div>' +
      (neg ? '<p class="cq-neg">' + esc(neg) + '</p>' : '') + '<p class="cq-link">' + esc(l.replace(/^https?:\/\//, '')) + '</p></div>'
  }
  $('bt-imprimir').addEventListener('click', function () { window.print() })

  // ---- a fila de pedidos em levas ----
  function enviadosHoje() { var h = hojeLocal(); return lista().contatos.filter(function (c) { return c.enviado_em && hojeLocal(c.enviado_em) === h }).length }
  function linkWa(c, lembrete) { var tx = textos(); return 'https://wa.me/' + c.fone + '?text=' + encodeURIComponent(monta(lembrete ? tx.lembrete : tx.msg, c)) }
  function desenhaFila() {
    var L = lista(), feitos = enviadosHoje(), falta = Math.max(0, ONDA - feitos)
    var pendentes = L.contatos.filter(function (c) { return !c.enviado_em })
    $('q-hoje').textContent = 'Hoje: ' + feitos + ' de ' + ONDA + ' pedidos'
    $('q-falta').textContent = pendentes.length + ' na fila'
    var leva = pendentes.slice(0, falta)
    var semLink = !link() ? '<div class="aviso">Falta o teu link de avaliação: salva ele na missão 1 antes de pedir.</div>' : ''
    $('q-fila').innerHTML = semLink + (!L.contatos.length ? '<div class="cartao liso mudo">Primeiro junta os contatos na aba 1.</div>'
      : !pendentes.length ? '<div class="ok">Toda a lista já recebeu o pedido. Daqui pra frente, pede depois de cada atendimento.</div>'
      : !falta ? '<div class="aviso">Pronto por hoje: ' + ONDA + ' pedidos enviados. Amanhã a fila libera mais ' + ONDA + '.</div>'
      : leva.map(function (c) {
        return '<div class="fila-item"><div><b>' + esc(c.nome || 'Sem nome') + '</b><div class="mudo pequeno">' + formata(c.fone) + '</div></div>' +
          '<div class="previa" style="margin-top:8px">' + esc(monta(textos().msg, c)) + '</div>' +
          '<a class="bt verde" style="margin-top:10px" href="' + esc(linkWa(c)) + '" target="_blank" rel="noopener" data-envia="' + c.id + '">Abrir no WhatsApp</a>' +
          '<button class="bt link" type="button" data-pula="' + c.id + '">Pular este contato</button></div>'
      }).join(''))
    desenhaEnviados()
  }
  var TRES_DIAS = 3 * 864e5
  function desenhaEnviados() {
    var termo = $('q-busca').value.trim()
    var env = lista().contatos.filter(function (c) { return c.enviado_em && filtro(c, termo) }).sort(function (a, b) { return a.enviado_em < b.enviado_em ? 1 : -1 })
    $('q-enviados').innerHTML = env.slice(0, 150).map(function (c) {
      var podeLembrar = !c.avaliou && !c.lembrete_em && Date.now() - Date.parse(c.enviado_em) >= TRES_DIAS
      return '<div class="fila-item" data-c="' + c.id + '"><div class="linha entre"><div><b>' + esc(c.nome || 'Sem nome') + '</b><div class="mudo pequeno">' + formata(c.fone) + ' · pedido em ' + new Date(c.enviado_em).toLocaleDateString('pt-BR') + (c.lembrete_em ? ' · lembrete em ' + new Date(c.lembrete_em).toLocaleDateString('pt-BR') : '') + '</div></div>' + (c.avaliou ? '<span class="etiqueta verde">Avaliou</span>' : '') + '</div>' +
        '<div class="marcas"><button type="button" data-marca="avaliou" class="' + (c.avaliou ? 'on' : '') + '">Avaliou</button><button type="button" data-marca="desfaz">Não enviei</button></div>' +
        (podeLembrar ? '<a class="bt peq sec" style="margin-top:8px" href="' + esc(linkWa(c, true)) + '" target="_blank" rel="noopener" data-lembra="' + c.id + '">Mandar o lembrete (uma vez só)</a>' : '') + '</div>'
    }).join('') || '<p class="mudo pequeno">Ninguém recebeu ainda.</p>'
  }
  $('q-fila').addEventListener('click', function (e) {
    var a = e.target.closest('[data-envia]'), p = e.target.closest('[data-pula]')
    var L = lista()
    if (a) { var c = L.contatos.find(function (x) { return x.id === a.getAttribute('data-envia') }); if (c) { c.enviado_em = new Date().toISOString(); salva(L); setTimeout(desenhaFila, 400) } }
    if (p) { var i = L.contatos.findIndex(function (x) { return x.id === p.getAttribute('data-pula') }); if (i >= 0) { L.contatos.push(L.contatos.splice(i, 1)[0]); salva(L); desenhaFila() } }
  })
  $('q-enviados').addEventListener('click', function (e) {
    var lb = e.target.closest('[data-lembra]'), L = lista()
    if (lb) { var cl = L.contatos.find(function (x) { return x.id === lb.getAttribute('data-lembra') }); if (cl) { cl.lembrete_em = new Date().toISOString(); salva(L); setTimeout(desenhaEnviados, 400) } return }
    var b = e.target.closest('[data-marca]'); if (!b) return
    var c = L.contatos.find(function (x) { return x.id === b.closest('[data-c]').getAttribute('data-c') }); if (!c) return
    var k = b.getAttribute('data-marca')
    if (k === 'desfaz') { c.enviado_em = null; c.avaliou = false; c.lembrete_em = null; salva(L); desenhaFila(); return }
    c.avaliou = !c.avaliou; salva(L); desenhaEnviados()
  })
  $('q-busca').addEventListener('input', desenhaEnviados)

  // ---- painel Estrelas ----
  function totaisFila() {
    var cs = lista().contatos.filter(function (c) { return c.enviado_em })
    return { enviados: cs.length, avaliaram: cs.filter(function (c) { return c.avaliou }).length }
  }
  function desenhaEstrelas() {
    painel('painel-ferramenta', 'meta-ferramenta')
    var r = A.resultado || {}, pf = A.perfil || {}
    $('g-texto').textContent = pf.negocio && pf.cidade ? 'A Maia lê a nota e o total de avaliações da ficha "' + pf.negocio + '" em ' + pf.cidade + ', no Google. Se não for a tua ficha, confere o nome no perfil.' : 'Preenche o nome do negócio e a cidade no perfil pra Maia achar a tua ficha no Google.'
    msg('g-msg', '', r.google_em ? '' : '')
    if (r.google_em) $('g-msg').innerHTML = '<p class="mudo pequeno">Última leitura: ' + new Date(r.google_em).toLocaleString('pt-BR') + (r.google_nome ? ' · ' + esc(r.google_nome) + (r.google_endereco ? ', ' + esc(String(r.google_endereco).split(',').slice(0, 2).join(',')) : '') : '') + '</p>'
    $('e-ini').value = r.inicio_total != null ? r.inicio_total : ''; $('e-ini-nota').value = r.inicio_nota ? String(r.inicio_nota).replace('.', ',') : ''
    $('e-agora').value = r.agora_total != null ? r.agora_total : ''; $('e-agora-nota').value = r.agora_nota ? String(r.agora_nota).replace('.', ',') : ''
    $('e-pedidos').value = +r.pedidos || ''
    msg('e-msg', '', '')
    $('pn-sinc').textContent = 'Os números vão pro teu painel. A lista de clientes continua só neste celular.'
  }
  $('bt-google').addEventListener('click', function () {
    var bt = this; bt.disabled = true; bt.textContent = 'Lendo o Google...'
    api('resultado', { google: true }).then(function (j) { A.resultado = j.resultado; desenhaEstrelas(); if (j.aviso) msg('g-msg', 'aviso', j.aviso); else if (j.ficha) $('g-msg').innerHTML = '<div class="ok">Achei: ' + esc(j.ficha.nome) + ', ' + num(j.ficha.total) + ' avaliações, nota ' + notaTx(j.ficha.nota) + '.</div>' })
      .catch(function (e) { msg('g-msg', 'erro', e.message) }).then(function () { bt.disabled = false; bt.textContent = 'Ler do Google agora' })
  })
  $('bt-e-salvar').addEventListener('click', function () {
    var bt = this, v = function (id) { return $(id).value.trim() }
    var corpo = { inicio_total: v('e-ini'), inicio_nota: v('e-ini-nota'), agora_total: v('e-agora'), agora_nota: v('e-agora-nota'), pedidos: v('e-pedidos') || 0 }
    bt.disabled = true
    api('resultado', corpo).then(function (j) { A.resultado = j.resultado; desenhaEstrelas(); msg('e-msg', 'ok', 'Números salvos.') })
      .catch(function (e) { msg('e-msg', 'erro', e.message) }).then(function () { bt.disabled = false })
  })
  // os pedidos da fila vão pro servidor como total (o "pedidos" do servidor é o que a pessoa anota fora da fila; o painel soma os dois)
  var tempoRes = null, ultimoEnvio = ''
  function agendaResultado() {
    clearTimeout(tempoRes)
    tempoRes = setTimeout(function () {
      if (!T || !A) return
      var t = totaisFila(), chave = JSON.stringify(t)
      if (chave === ultimoEnvio || !t.enviados) return
      ultimoEnvio = chave
      api('resultado', { fila_enviados: t.enviados, avaliaram: t.avaliaram }).then(function (j) { A.resultado = j.resultado }).catch(function () { ultimoEnvio = '' })
    }, 1500)
  }

  // ---- abas ----
  var ABAS = { lista: desenhaLista, mensagem: desenhaMensagem, fila: desenhaFila, estrelas: desenhaEstrelas }
  function telaFerramenta(aba) {
    if (!ABAS[aba]) aba = 'lista'
    tela('t-ferramenta')
    if (!$('f-ddd').value) $('f-ddd').value = ls('est_ddd') || String(A.whatsapp || '').replace(/^55/, '').slice(0, 2)
    ;[].forEach.call(document.querySelectorAll('#abas button'), function (b) { b.classList.toggle('ativa', b.getAttribute('data-aba') === aba) })
    Object.keys(ABAS).forEach(function (k) { mostra('aba-' + k, k === aba) })
    ABAS[aba]()
  }
  $('abas').addEventListener('click', function (e) { var b = e.target.closest('[data-aba]'); if (b) history.replaceState(null, '', '#ferramenta/' + b.getAttribute('data-aba')), rota() })
  // voltou do WhatsApp: redesenha a fila
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && /^#ferramenta\/fila/.test(location.hash)) desenhaFila() })

  window.estLista = { normaliza: normaliza, deTexto: deTexto, deCsv: deCsv, deVcf: deVcf, primeiroNome: primeiroNome, regraQuebrada: regraQuebrada }

  carrega()
})()
