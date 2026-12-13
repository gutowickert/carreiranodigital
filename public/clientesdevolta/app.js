// Clientes de Volta: área do aluno (12/12). HTML/JS puro, celular primeiro.
// Telas pelo endereço (#perfil, #missao/ID, #ferramenta/ABA), pra o botão de voltar do celular funcionar.
// A ferramenta Lista e envio roda 100% aqui: a lista de clientes fica no localStorage e NUNCA vai pro servidor; só os totais vão (POST resultado).
(function () {
  'use strict'
  var $ = function (id) { return document.getElementById(id) }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  var reais = function (v) { return 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }
  var mostra = function (el, sim) { (typeof el === 'string' ? $(el) : el).classList.toggle('oculto', !sim) }
  var msg = function (id, tipo, texto) { $(id).innerHTML = texto ? '<div class="' + tipo + '">' + esc(texto) + '</div>' : '' }
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch (e) { return null } }
  // dia do celular (não o UTC do toISOString: depois das 21h viraria amanhã e a onda de 40 por dia contaria errado)
  var hojeLocal = function (quando) { var d = quando ? new Date(quando) : new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

  // ---------- acesso ----------
  var q = new URLSearchParams(location.search)
  var T = q.get('t') || ls('cdv_t') || ''
  if (q.get('t')) { ls('cdv_t', q.get('t')); history.replaceState(null, '', location.pathname + location.hash) }   // tira o token do endereço (não fica no histórico)
  var A = null, ONDA = 40

  function api(caminho, corpo) {
    var o = corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ t: T }, corpo)) } : { cache: 'no-store' }
    return fetch('/api/clientesdevolta/' + caminho, o).then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { if (!r.ok) { var e = new Error(j.erro || 'erro ' + r.status); e.status = r.status; throw e } return j }) })
  }

  var TELAS = ['t-entrar', 't-perfil', 't-inicio', 't-missao', 't-ferramenta']
  function tela(id) { mostra('carregando', false); TELAS.forEach(function (t) { mostra(t, t === id) }); mostra('bt-voltar', id === 't-missao' || id === 't-ferramenta' || (id === 't-perfil' && A && A.perfil && A.perfil.ramo)); window.scrollTo(0, 0) }

  function entrar(texto) {
    tela('t-entrar')
    if (texto) $('entrar-texto').textContent = texto
  }
  $('bt-reenviar').addEventListener('click', function () {
    var email = $('entrar-email').value.trim(), bt = this
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return msg('entrar-msg', 'erro', 'Confira o e-mail.')
    bt.disabled = true
    fetch('/api/clientesdevolta/reenvia-acesso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) })
      .then(function (r) { return r.json() }).then(function (j) { msg('entrar-msg', j.ok ? 'ok' : 'erro', j.mensagem || j.erro || 'Tente de novo.') })
      .catch(function () { msg('entrar-msg', 'erro', 'Sem conexão. Tente de novo.') }).then(function () { bt.disabled = false })
  })

  function carrega() {
    if (!T) return entrar()
    return api('aluno?t=' + encodeURIComponent(T)).then(function (d) {
      A = d; ONDA = d.onda_por_dia || 40
      $('topo-sub').textContent = d.nome ? 'Olá, ' + primeiroNome(d.nome) : 'com a Maia'
      rota()
    }).catch(function (e) {
      if (e.status === 404) { ls('cdv_t', null); T = ''; entrar('Esse link de acesso não vale mais. Escreva o e-mail da compra que a gente manda o link certo.') }
      else { $('carregando').textContent = 'Não deu pra abrir agora. Confira a internet e recarregue a página.' }
    })
  }

  // ---------- rotas ----------
  function rota() {
    if (!A) return
    var h = location.hash.replace(/^#/, '').split('/')
    if (h[0] === 'perfil') return telaPerfil()
    if (!A.perfil || !A.perfil.ramo) return telaPerfil()
    if (h[0] === 'missao' && h[1]) return telaMissao(h[1])
    if (h[0] === 'ferramenta') return telaFerramenta(h[1] || 'lista')
    telaInicio()
  }
  window.addEventListener('hashchange', rota)
  $('bt-voltar').addEventListener('click', function () { if (history.length > 1 && location.hash) history.back(); else location.hash = '' })

  // ---------- perfil ----------
  var PERFIL = { ramo: 'p-ramo', cidade: 'p-cidade', vende: 'p-vende', ticket: 'p-ticket', contatos_onde: 'p-contatos', clientes_qtd: 'p-qtd' }
  function telaPerfil() {
    tela('t-perfil')
    Object.keys(PERFIL).forEach(function (k) { var el = $(PERFIL[k]), v = (A.perfil || {})[k] || ''; if (el.tagName === 'SELECT' && v && ![].some.call(el.options, function (o) { return o.text === v })) { var o = document.createElement('option'); o.text = v; el.add(o) } el.value = v })
  }
  $('bt-perfil').addEventListener('click', function () {
    var p = {}, bt = this
    Object.keys(PERFIL).forEach(function (k) { p[k] = $(PERFIL[k]).value.trim() })
    if (!p.ramo) return msg('perfil-msg', 'erro', 'Conte pelo menos o ramo do seu negócio.')
    bt.disabled = true
    api('perfil', { perfil: p }).then(function (j) { A.perfil = j.perfil; msg('perfil-msg', '', ''); location.hash = '' ; rota() })
      .catch(function (e) { msg('perfil-msg', 'erro', e.message) }).then(function () { bt.disabled = false })
  })

  // ---------- início ----------
  function telaInicio() {
    tela('t-inicio')
    $('ola').textContent = A.nome ? 'Olá, ' + primeiroNome(A.nome) : 'Olá'
    painel('painel-inicio')
    var conta = A.missoes.filter(function (m) { return !m.bump || A.bump }), feitas = conta.filter(function (m) { return A.progresso[m.id] }).length
    $('prog-txt').textContent = feitas + ' de ' + conta.length + ' missões'
    $('prog-barra').style.width = Math.round(feitas * 100 / Math.max(1, conta.length)) + '%'
    var proxima = conta.find(function (m) { return !A.progresso[m.id] })
    $('lista-missoes').innerHTML = A.missoes.map(function (m) {
      var trancada = m.bump && !A.bump, feita = !!A.progresso[m.id]
      var st = trancada ? '<span class="st cinza">Extra</span>' : feita ? '<span class="st verde">Concluída</span>' : (proxima && proxima.id === m.id ? '<span class="st roxo">Agora</span>' : '')
      return '<button type="button" class="missao' + (feita ? ' feita' : '') + (trancada ? ' trancada' : '') + '" data-m="' + esc(m.id) + '"><span class="n">' + (feita ? 'ok' : m.numero) + '</span><span style="flex:1;min-width:0"><b>' + esc(m.titulo) + '</b><span>' + esc(m.resumo) + '</span></span>' + st + '</button>'
    }).join('')
    var resta = A.limite_mensagens - A.mensagens_usadas
    $('aviso-limite').innerHTML = A.mensagens_usadas >= A.aviso_mensagens ? '<div class="aviso">Você ainda tem ' + Math.max(0, resta) + ' mensagens com a Maia. As missões, as entregas e a ferramenta continuam abertas sempre.</div>' : ''
  }
  $('lista-missoes').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (b) location.hash = 'missao/' + b.getAttribute('data-m') })
  $('bt-abre-ferramenta').addEventListener('click', function () { location.hash = 'ferramenta/lista' })
  // manual de contatos (13/12): abre a ferramenta já com a ajuda aberta e rola até ela
  $('bt-abre-manual').addEventListener('click', function () {
    location.hash = 'ferramenta/lista'
    setTimeout(function () { var a = $('ajuda-contatos'); if (a) { a.open = true; a.scrollIntoView({ behavior: 'smooth', block: 'start' }) } }, 150)
  })
  $('bt-editar-perfil').addEventListener('click', function () { location.hash = 'perfil' })

  // ---------- missão ----------
  var M = null, enviando = false
  var fotoMaia = '<span class="quem"><img src="/clientesdevolta/img/maia.jpg" alt="">Maia</span>'
  // 13/12 (Guto): o passo a passo aparece onde a dúvida surge. Passo 1: como tirar os contatos. Passo 4: como mandar pelo WhatsApp.
  // O conteúdo é o mesmo da ajuda da ferramenta (uma fonte só, em app.html #ajuda-contatos).
  function ajudaNaMissao(id) {
    var caixa = $('m-ajuda'), corpo = document.querySelector('#ajuda-contatos .ajuda-corpo')
    caixa.innerHTML = ''
    if (!corpo || (id !== 'lista' && id !== 'envio')) return
    var d = document.createElement('details'); d.className = 'ajuda'
    var s = document.createElement('summary')
    var c = corpo.cloneNode(true)
    if (id === 'lista') {
      s.textContent = 'Não sei como tirar meus contatos'
      var ult = c.querySelector('p.mudo:last-child')
      if (ult) ult.textContent = 'Se exportar a agenda: abre a ferramenta Lista e envio e, na aba 1, toca em "Escolher arquivo". O arquivo termina em .vcf e costuma estar em Downloads ou Meus arquivos. Travou? Conta pra Maia aqui embaixo qual é o teu celular.'
    } else {
      s.textContent = 'Como mandar pelo WhatsApp, um por um'
      var tira = false
      Array.prototype.slice.call(c.children).forEach(function (el) { if (el.classList.contains('aviso')) tira = true; if (tira) el.remove() })
    }
    d.appendChild(s); d.appendChild(c); caixa.appendChild(d)
  }
  function telaMissao(id) {
    M = A.missoes.find(function (m) { return m.id === id })
    if (!M) { location.hash = ''; return }
    tela('t-missao')
    $('m-num').textContent = M.bump ? 'Missão extra' : 'Missão ' + M.numero
    $('m-titulo').textContent = M.titulo
    var trancada = M.bump && !A.bump
    mostra('m-trancada', trancada); mostra('m-aberta', !trancada); mostra('m-rodape', !trancada)
    if (trancada) {
      $('m-trancada-texto').textContent = M.objetivo + ' Ela não veio na sua compra, mas dá pra liberar agora.'
      $('bt-bump').textContent = 'Liberar esta missão por ' + reais(A.bump_info.preco)
      return
    }
    $('m-objetivo').textContent = M.objetivo
    $('m-entrega-desc').textContent = M.entrega
    var marcados = lista().check[M.id] || {}
    $('m-checklist').innerHTML = M.checklist.map(function (c, i) { return '<label class="check"><input type="checkbox" data-i="' + i + '"' + (marcados[i] ? ' checked' : '') + '><span>' + esc(c) + '</span></label>' }).join('')
    mostra('bt-m-ferramenta', !!M.usa_ferramenta)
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
    }).catch(function () { $('chat').lastChild.textContent = 'Não deu pra carregar a conversa. Recarregue a página.' })
  }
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
    $('chat-aviso').innerHTML = resta <= 0 ? '<div class="aviso">Você usou as ' + A.limite_mensagens + ' mensagens com a Maia. O passo a passo, as entregas e a ferramenta continuam abertos.</div>'
      : A.mensagens_usadas >= A.aviso_mensagens ? '<div class="aviso">Restam ' + resta + ' mensagens com a Maia. Aproveite pra pedir os textos prontos.</div>' : ''
  }
  $('m-checklist').addEventListener('change', function (e) {
    var i = e.target.getAttribute('data-i'); if (i == null) return
    var L = lista(); L.check[M.id] = L.check[M.id] || {}; L.check[M.id][i] = e.target.checked; salva(L)
  })
  $('bt-m-ferramenta').addEventListener('click', function () { location.hash = 'ferramenta/lista' })
  $('chat').addEventListener('click', function (e) {
    var b = e.target.closest('[data-salvar]'); if (!b) return
    var texto = b.closest('.msg').querySelector('.corpo').textContent
    $('m-entrega').value = texto
    salvaEntrega(texto, b)
  })
  function salvaEntrega(texto, bt) {
    return api('entrega', { missao: M.id, texto: texto }).then(function (j) {
      A.entregas = j.entregas; msg('m-entrega-msg', 'ok', 'Entrega salva.')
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
      if (concluir) { var prox = A.missoes.find(function (m) { return (!m.bump || A.bump) && !A.progresso[m.id] }); location.hash = prox ? 'missao/' + prox.id : '' }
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
    fetch('/api/clientesdevolta/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: T, missao: mid, texto: t }) })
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
      .then(function () { if (texto.trim()) acoes.classList.remove('oculto'); else corpo.textContent = 'A Maia não conseguiu responder agora. Tente de novo.' })
      .catch(function (e) { corpo.textContent = e.message })
      .then(function () { enviando = false; $('bt-enviar').disabled = false; avisoChat() })
  }
  $('bt-enviar').addEventListener('click', enviaChat)
  function ajustaAltura() { var el = $('chat-texto'); el.style.height = 'auto'; el.style.height = Math.min(160, el.scrollHeight + 2) + 'px' }
  $('chat-texto').addEventListener('input', ajustaAltura)

  // compra só do bump, de dentro da área
  $('bt-bump').addEventListener('click', function () {
    var bt = this, cpf = $('m-cpf').value.replace(/\D/g, '')
    if (cpf && cpf.length !== 11) return msg('m-bump-msg', 'erro', 'O CPF tem 11 números. Ou deixe em branco pra pagar no cartão.')
    bt.disabled = true
    var origem = {}; try { origem = window.cdvRastro ? cdvRastro() : {} } catch (e) {}
    api('pedido', { so_bump: true, cpf: cpf, origem: origem }).then(function (j) { location.href = '/clientesdevolta/obrigado.html?c=' + encodeURIComponent(j.codigo) })
      .catch(function (e) { msg('m-bump-msg', 'erro', e.message); bt.disabled = false })
  })

  // =====================================================================
  // FERRAMENTA LISTA E ENVIO (só no navegador)
  // =====================================================================
  var CHAVE = 'cdv_lista_' + (T || 'x').slice(0, 10)
  var LISTA = null
  function lista() {
    if (LISTA) return LISTA
    try { LISTA = JSON.parse(ls(CHAVE) || 'null') } catch (e) { LISTA = null }
    LISTA = LISTA || {}
    LISTA.contatos = LISTA.contatos || []; LISTA.check = LISTA.check || {}; LISTA.grupos = LISTA.grupos || null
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
    if (ddd) ls('cdv_ddd', ddd)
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
    }).join('') + (vis.length > 300 ? '<p class="mudo pequeno">Mostrando 300 de ' + vis.length + '. Use a busca pra achar os outros.</p>' : '') + (!L.contatos.length ? '<p class="mudo pequeno">A lista está vazia. Cole os contatos ou suba o arquivo acima.</p>' : '')
  }

  // ---- grupos e mensagens (começam com as entregas das missões) ----
  var MSG_PADRAO = 'Oi {nome}, tudo bem? Faz um tempo que você não aparece por aqui e lembrei de você. Separei uma novidade pra quem já é cliente. Posso te contar? Se preferir não receber esse tipo de aviso, é só me dizer.'
  var GRUPOS_PADRAO = ['Hora de voltar', 'Sumidos', 'Quase compraram']
  function gruposDasEntregas() {
    var eg = (A.entregas && (A.entregas.lista || A.entregas.grupos || '')) || '', em = (A.entregas && (A.entregas.mensagens || A.entregas.mensagem || '')) || ''
    var nomes = eg.split(/\r?\n/).map(function (l) { var m = l.match(/^\s*(?:[-*•]|\d+[.)]|grupo\s*\d+\s*[:.-])\s*(.+)$/i); return m ? m[1].replace(/[:.].*$/, '').replace(/\*\*/g, '').trim().slice(0, 40) : '' }).filter(Boolean).slice(0, 4)
    if (nomes.length < 2) nomes = GRUPOS_PADRAO.slice()
    // mensagens: os textos entre aspas na entrega da missão da mensagem; sem aspas, a entrega inteira vai pra todos
    var msgs = [], re = /["“]([^"”]{30,})["”]/g, m
    while ((m = re.exec(em))) msgs.push(m[1].trim())
    if (!msgs.length && em.trim()) msgs = [em.trim()]
    return nomes.map(function (n, i) { return { id: 'g' + (i + 1), nome: n, msg: msgs[i] || msgs[0] || MSG_PADRAO } })
  }
  function grupos() { var L = lista(); if (!L.grupos || !L.grupos.length) { L.grupos = gruposDasEntregas(); salva(L) } return L.grupos }
  function grupoDe(c) { var gs = grupos(); return gs.find(function (g) { return g.id === c.grupo }) || gs[0] }
  function mensagemPara(c) {
    var g = grupoDe(c), p = primeiroNome(c.nome)
    var t = g.msg || MSG_PADRAO
    return p ? t.replace(/\{nome\}/gi, p) : t.replace(/\s*\{nome\}/gi, '')
  }
  function desenhaGrupos() {
    var gs = grupos(), L = lista()
    $('g-grupos').innerHTML = gs.map(function (g, i) {
      var qtd = L.contatos.filter(function (c) { return grupoDe(c).id === g.id }).length
      var ex = L.contatos.find(function (c) { return grupoDe(c).id === g.id && primeiroNome(c.nome) })
      return '<div class="cartao" data-g="' + g.id + '"><div class="linha entre"><span class="rot">Grupo ' + (i + 1) + ' · ' + qtd + ' contato' + (qtd === 1 ? '' : 's') + '</span>' + (gs.length > 1 ? '<button class="bt link" type="button" data-apaga-g>Apagar grupo</button>' : '') + '</div>' +
        '<label>Nome do grupo</label><input type="text" data-campo="nome" value="' + esc(g.nome) + '">' +
        '<label>Mensagem</label><textarea data-campo="msg">' + esc(g.msg) + '</textarea>' +
        '<div class="rot" style="margin-top:10px">Como chega' + (ex ? ' (pra ' + esc(primeiroNome(ex.nome)) + ')' : '') + '</div><div class="previa">' + esc(mensagemPara(ex || { nome: 'Maria', grupo: g.id })) + '</div>' +
        '<button class="bt peq sec copiar" type="button" data-copia>Copiar mensagem</button><div class="dica">Pra mandar direto no WhatsApp: cola na conversa e troca {nome} pelo nome da pessoa.</div></div>'
    }).join('')
    $('g-todos').innerHTML = gs.map(function (g) { return '<option value="' + g.id + '">' + esc(g.nome) + '</option>' }).join('')
    var opts = function (sel) { return gs.map(function (g) { return '<option value="' + g.id + '"' + (sel === g.id ? ' selected' : '') + '>' + esc(g.nome) + '</option>' }).join('') }
    $('g-contatos').innerHTML = L.contatos.slice(0, 400).map(function (c) {
      return '<div class="contato"><div class="quem"><b>' + esc(c.nome || 'Sem nome') + '</b><span>' + formata(c.fone) + (c.grupo ? '' : ' · sem grupo') + '</span></div><select data-c="' + c.id + '">' + opts(c.grupo || '') + (c.grupo ? '' : '<option value="" selected>Sem grupo</option>') + '</select></div>'
    }).join('') + (!L.contatos.length ? '<p class="mudo pequeno">Primeiro junte os contatos na aba 1.</p>' : '') + (L.contatos.length > 400 ? '<p class="mudo pequeno">Mostrando 400. Use "Colocar quem está sem grupo" pros outros.</p>' : '')
  }
  var tempoGrupo = null
  $('g-grupos').addEventListener('input', function (e) {
    var card = e.target.closest('[data-g]'), campo = e.target.getAttribute('data-campo'); if (!card || !campo) return
    var gs = grupos(), g = gs.find(function (x) { return x.id === card.getAttribute('data-g') }); g[campo] = e.target.value.slice(0, campo === 'nome' ? 40 : 1500)
    salva(lista())
    clearTimeout(tempoGrupo)
    tempoGrupo = setTimeout(function () { var ex = lista().contatos.find(function (c) { return grupoDe(c).id === g.id && primeiroNome(c.nome) }); card.querySelector('.previa').textContent = mensagemPara(ex || { nome: 'Maria', grupo: g.id }) }, 250)
  })
  $('g-grupos').addEventListener('change', function (e) { if (e.target.getAttribute('data-campo') === 'nome') desenhaGrupos() })
  // copia a mensagem do grupo (pra quem manda direto no WhatsApp, sem a fila)
  function copia(texto, bt) {
    var feito = function () { var t = bt.textContent; bt.textContent = 'Copiada'; setTimeout(function () { bt.textContent = t }, 2500) }
    var reserva = function () { var ta = document.createElement('textarea'); ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); feito() } catch (e) { alert('Não deu pra copiar. Toque e segure no texto da mensagem pra copiar.') } document.body.removeChild(ta) }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(feito, reserva); else reserva()
  }
  $('g-grupos').addEventListener('click', function (e) {
    var bc = e.target.closest('[data-copia]')
    if (bc) { var gc = grupos().find(function (x) { return x.id === bc.closest('[data-g]').getAttribute('data-g') }); if (gc) copia(gc.msg || MSG_PADRAO, bc); return }
    if (!e.target.closest('[data-apaga-g]')) return
    var id = e.target.closest('[data-g]').getAttribute('data-g'), L = lista()
    if (!confirm('Apagar este grupo? Quem estava nele fica sem grupo.')) return
    L.grupos = L.grupos.filter(function (g) { return g.id !== id }); L.contatos.forEach(function (c) { if (c.grupo === id) c.grupo = null }); salva(L); desenhaGrupos()
  })
  $('bt-novo-grupo').addEventListener('click', function () {
    var L = lista(), gs = grupos(), n = 1; while (gs.some(function (g) { return g.id === 'g' + n })) n++
    gs.push({ id: 'g' + n, nome: 'Grupo ' + (gs.length + 1), msg: MSG_PADRAO }); salva(L); desenhaGrupos()
  })
  $('bt-puxar').addEventListener('click', function () {
    if (!confirm('Trocar os grupos e as mensagens pelo que está nas suas entregas? Quem já estava num grupo continua nele se o grupo existir.')) return
    var L = lista(); L.grupos = gruposDasEntregas(); salva(L); desenhaGrupos()
  })
  $('g-contatos').addEventListener('change', function (e) {
    var id = e.target.getAttribute('data-c'); if (!id) return
    var L = lista(), c = L.contatos.find(function (x) { return x.id === id }); if (c) { c.grupo = e.target.value || null; salva(L) }
  })
  $('bt-g-todos').addEventListener('click', function () {
    var L = lista(), g = $('g-todos').value, n = 0
    L.contatos.forEach(function (c) { if (!c.grupo) { c.grupo = g; n++ } }); salva(L); desenhaGrupos()
  })

  // ---- fila de envio em ondas ----
  function enviadosHoje() { var h = hojeLocal(); return lista().contatos.filter(function (c) { return c.enviado_em && hojeLocal(c.enviado_em) === h }).length }
  function linkWa(c) { return 'https://wa.me/' + c.fone + '?text=' + encodeURIComponent(mensagemPara(c)) }
  function desenhaFila() {
    var L = lista(), feitos = enviadosHoje(), falta = Math.max(0, ONDA - feitos)
    var pendentes = L.contatos.filter(function (c) { return !c.enviado_em })
    $('q-hoje').textContent = 'Hoje: ' + feitos + ' de ' + ONDA + ' enviados'
    $('q-falta').textContent = pendentes.length + ' na fila'
    var onda = pendentes.slice(0, falta)
    $('q-fila').innerHTML = !L.contatos.length ? '<div class="cartao liso mudo">Primeiro junte os contatos na aba 1.</div>'
      : !pendentes.length ? '<div class="ok">Toda a lista já recebeu a mensagem. Agora é responder quem respondeu.</div>'
      : !falta ? '<div class="aviso">Pronto por hoje: ' + ONDA + ' mensagens enviadas. Amanhã a fila libera mais ' + ONDA + '.</div>'
      : onda.map(function (c) {
        return '<div class="fila-item"><div class="linha entre"><div><b>' + esc(c.nome || 'Sem nome') + '</b><div class="mudo pequeno">' + formata(c.fone) + '</div></div><span class="etiqueta">' + esc(grupoDe(c).nome) + '</span></div>' +
          '<div class="previa" style="margin-top:8px">' + esc(mensagemPara(c)) + '</div>' +
          '<a class="bt verde" style="margin-top:10px" href="' + esc(linkWa(c)) + '" target="_blank" rel="noopener" data-envia="' + c.id + '">Abrir no WhatsApp</a>' +
          '<button class="bt link" type="button" data-pula="' + c.id + '">Pular este contato</button></div>'
      }).join('')
    desenhaEnviados()
  }
  function desenhaEnviados() {
    var termo = $('q-busca').value.trim()
    var env = lista().contatos.filter(function (c) { return c.enviado_em && filtro(c, termo) }).sort(function (a, b) { return a.enviado_em < b.enviado_em ? 1 : -1 })
    $('q-enviados').innerHTML = env.slice(0, 150).map(function (c) {
      return '<div class="fila-item" data-c="' + c.id + '"><div class="linha entre"><div><b>' + esc(c.nome || 'Sem nome') + '</b><div class="mudo pequeno">' + formata(c.fone) + ' · enviado em ' + new Date(c.enviado_em).toLocaleDateString('pt-BR') + '</div></div>' + (c.comprou ? '<span class="etiqueta verde">' + reais(c.valor) + '</span>' : c.respondeu ? '<span class="etiqueta azul">Respondeu</span>' : '') + '</div>' +
        '<div class="marcas"><button type="button" data-marca="respondeu" class="' + (c.respondeu ? 'on' : '') + '">Respondeu</button><button type="button" data-marca="comprou" class="' + (c.comprou ? 'on' : '') + '">Comprou</button><button type="button" data-marca="desfaz">Não enviei</button></div>' +
        (c.comprou ? '<label>Valor da compra (R$)</label><input type="text" inputmode="decimal" data-valor value="' + (c.valor ? String(c.valor).replace('.', ',') : '') + '" placeholder="0,00">' : '') + '</div>'
    }).join('') || '<p class="mudo pequeno">Ninguém recebeu ainda.</p>'
  }
  $('q-fila').addEventListener('click', function (e) {
    var a = e.target.closest('[data-envia]'), p = e.target.closest('[data-pula]')
    var L = lista()
    if (a) { var c = L.contatos.find(function (x) { return x.id === a.getAttribute('data-envia') }); if (c) { c.enviado_em = new Date().toISOString(); salva(L); setTimeout(desenhaFila, 400) } }
    if (p) { var i = L.contatos.findIndex(function (x) { return x.id === p.getAttribute('data-pula') }); if (i >= 0) { L.contatos.push(L.contatos.splice(i, 1)[0]); salva(L); desenhaFila() } }
  })
  $('q-enviados').addEventListener('click', function (e) {
    var b = e.target.closest('[data-marca]'); if (!b) return
    var L = lista(), c = L.contatos.find(function (x) { return x.id === b.closest('[data-c]').getAttribute('data-c') }); if (!c) return
    var k = b.getAttribute('data-marca')
    if (k === 'desfaz') { c.enviado_em = null; c.respondeu = false; c.comprou = false; c.valor = 0; salva(L); desenhaFila(); return }
    c[k] = !c[k]; if (k === 'comprou' && c.comprou) c.respondeu = true; if (k === 'comprou' && !c.comprou) c.valor = 0
    salva(L); desenhaEnviados()
    if (k === 'comprou' && c.comprou) { var inp = document.querySelector('[data-c="' + c.id + '"] [data-valor]'); if (inp) inp.focus() }
  })
  $('q-enviados').addEventListener('change', function (e) {
    if (!e.target.hasAttribute('data-valor')) return
    var L = lista(), c = L.contatos.find(function (x) { return x.id === e.target.closest('[data-c]').getAttribute('data-c') })
    // aceita "180,90", "1.234,56" e "180.90"
    var v = String(e.target.value).replace(/[^\d.,]/g, ''); if (v.indexOf(',') >= 0) v = v.replace(/\./g, '').replace(',', '.')
    if (c) { c.valor = Math.max(0, Math.round((parseFloat(v) || 0) * 100) / 100); salva(L); desenhaEnviados() }
  })
  $('q-busca').addEventListener('input', desenhaEnviados)

  // ---- quanto voltou ----
  // "Anotar à mão": pra quem manda direto pelo WhatsApp, sem a fila. Fica neste celular e soma com a fila.
  var CHAVE_MAO = 'cdv_mao_' + (T || 'x').slice(0, 10)
  function mao() { try { return JSON.parse(ls(CHAVE_MAO) || 'null') } catch (e) { return null } }
  function totaisFila() {
    var cs = lista().contatos.filter(function (c) { return c.enviado_em })
    return { enviados: cs.length, responderam: cs.filter(function (c) { return c.respondeu }).length, vendas: cs.filter(function (c) { return c.comprou }).length, valor: cs.reduce(function (s, c) { return s + (c.comprou ? +c.valor || 0 : 0) }, 0) }
  }
  function totais() {
    var t = totaisFila(), m = mao()
    if (m) { t.enviados += +m.enviados || 0; t.responderam += +m.responderam || 0; t.vendas += +m.vendas || 0; t.valor = Math.round((t.valor + (+m.valor || 0)) * 100) / 100 }
    return t
  }
  function painel(id) {
    var t = totais()
    // sem lista e sem anotação neste celular (trocou de aparelho): mostra o que já foi salvo no servidor
    if (!lista().contatos.length && !mao() && A.resultado && A.resultado.enviados) t = A.resultado
    $(id).innerHTML = '<div class="grande"><small>Voltou pro caixa</small><b>' + reais(t.valor) + '</b></div><div><small>Vendas</small><b>' + (t.vendas || 0) + '</b></div><div><small>Responderam</small><b>' + (t.responderam || 0) + '</b></div><div><small>Mensagens enviadas</small><b>' + (t.enviados || 0) + '</b></div>'
  }
  function desenhaPainel() {
    painel('painel-ferramenta')
    var L = lista()
    $('pn-grupos').innerHTML = grupos().map(function (g) {
      var cs = L.contatos.filter(function (c) { return c.enviado_em && grupoDe(c).id === g.id })
      var v = cs.filter(function (c) { return c.comprou }), soma = v.reduce(function (s, c) { return s + (+c.valor || 0) }, 0)
      return '<div class="contato"><div class="quem"><b>' + esc(g.nome) + '</b><span>' + cs.length + ' enviadas · ' + cs.filter(function (c) { return c.respondeu }).length + ' responderam · ' + v.length + ' vendas</span></div><b class="num">' + reais(soma) + '</b></div>'
    }).join('')
    $('pn-sinc').textContent = 'Os totais vão pro seu painel sozinhos. A lista de clientes continua só neste celular.'
    // preenche a anotação à mão: o que está neste celular, ou (celular novo, sem fila) o que já está salvo no servidor
    var m = mao(), r = A.resultado || {}
    if (!m && !L.contatos.length && +r.enviados) m = { enviados: r.enviados, responderam: r.responderam, vendas: r.vendas, valor: r.valor }
    m = m || {}
    $('mao-enviados').value = +m.enviados || ''; $('mao-responderam').value = +m.responderam || ''; $('mao-vendas').value = +m.vendas || ''
    $('mao-valor').value = +m.valor ? String(m.valor).replace('.', ',') : ''
    msg('mao-msg', '', '')
  }
  $('bt-mao').addEventListener('click', function () {
    var n = function (id) { return Math.max(0, Math.floor(+$(id).value || 0)) }
    var v = String($('mao-valor').value).replace(/[^\d.,]/g, ''); if (v.indexOf(',') >= 0) v = v.replace(/\./g, '').replace(',', '.')
    var m = { enviados: n('mao-enviados'), responderam: n('mao-responderam'), vendas: n('mao-vendas'), valor: Math.max(0, Math.round((parseFloat(v) || 0) * 100) / 100) }
    if (m.responderam > m.enviados || m.vendas > m.enviados) { msg('mao-msg', 'erro', 'Responderam e compraram não podem passar do número de mensagens enviadas.'); return }
    if (!m.enviados && !m.responderam && !m.vendas && !m.valor) ls(CHAVE_MAO, null); else ls(CHAVE_MAO, JSON.stringify(m))
    agendaResultado(); painel('painel-ferramenta'); msg('mao-msg', 'ok', 'Números salvos. Eles somam com a fila e vão pro teu painel.')
  })
  var tempoRes = null, ultimoEnvio = ''
  function agendaResultado() {
    clearTimeout(tempoRes)
    tempoRes = setTimeout(function () {
      if (!T || !A) return
      var t = totais(), chave = JSON.stringify(t)
      if (chave === ultimoEnvio || (!t.enviados && !(A.resultado && A.resultado.enviados))) return
      ultimoEnvio = chave
      api('resultado', t).then(function (j) { A.resultado = j.resultado }).catch(function () { ultimoEnvio = '' })
    }, 1500)
  }

  // ---- abas ----
  var ABAS = { lista: desenhaLista, grupos: desenhaGrupos, fila: desenhaFila, painel: desenhaPainel }
  function telaFerramenta(aba) {
    if (!ABAS[aba]) aba = 'lista'
    tela('t-ferramenta')
    if (!$('f-ddd').value) $('f-ddd').value = ls('cdv_ddd') || String(A.whatsapp || '').replace(/^55/, '').slice(0, 2)
    ;[].forEach.call(document.querySelectorAll('#abas button'), function (b) { b.classList.toggle('ativa', b.getAttribute('data-aba') === aba) })
    Object.keys(ABAS).forEach(function (k) { mostra('aba-' + k, k === aba) })
    ABAS[aba]()
  }
  $('abas').addEventListener('click', function (e) { var b = e.target.closest('[data-aba]'); if (b) history.replaceState(null, '', '#ferramenta/' + b.getAttribute('data-aba')), rota() })
  // voltou do WhatsApp: redesenha a fila
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && /^#ferramenta\/fila/.test(location.hash)) desenhaFila() })

  // pra testar a leitura de listas sem tela (console do navegador)
  window.cdvLista = { normaliza: normaliza, deTexto: deTexto, deCsv: deCsv, deVcf: deVcf, primeiroNome: primeiroNome }

  carrega()
})()
