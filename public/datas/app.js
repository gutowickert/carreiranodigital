// Datas que vendem: área do aluno (13/12). HTML/JS puro, celular primeiro. Base: public/clientesdevolta/app.js.
// Uma área por data comprada. Telas pelo endereço (#perfil, #missao/ID, #ferramenta/ABA), pra o botão de voltar do celular funcionar.
// A ferramenta Lista e envio roda 100% aqui: a lista de clientes fica no localStorage e NUNCA vai pro servidor; só os totais vão (POST resultado).
// O gerador de arte (passo 4) também roda aqui (arte.js): a foto do aluno não sai do aparelho.
(function () {
  'use strict'
  var $ = function (id) { return document.getElementById(id) }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  var reais = function (v) { return 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }
  var mostra = function (el, sim) { (typeof el === 'string' ? $(el) : el).classList.toggle('oculto', !sim) }
  var msg = function (id, tipo, texto) { $(id).innerHTML = texto ? '<div class="' + tipo + '">' + esc(texto) + '</div>' : '' }
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch (e) { return null } }
  var hojeLocal = function (quando) { var d = quando ? new Date(quando) : new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
  var DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
  var curta = function (dia) { var p = dia.split('-'); return (+p[2]) + '/' + (+p[1]) }
  var semana = function (dia) { return DIAS[new Date(dia + 'T12:00:00').getDay()] }

  // ---------- acesso ----------
  var q = new URLSearchParams(location.search)
  var T = q.get('t') || ls('dat_t') || ''
  if (q.get('t')) { ls('dat_t', q.get('t')); history.replaceState(null, '', location.pathname + location.hash) }   // tira o token do endereço
  var A = null, ONDA = 40

  function api(caminho, corpo) {
    var o = corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ t: T }, corpo)) } : { cache: 'no-store' }
    return fetch('/api/datas/' + caminho, o).then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { if (!r.ok) { var e = new Error(j.erro || 'erro ' + r.status); e.status = r.status; throw e } return j }) })
  }

  var TELAS = ['t-entrar', 't-perfil', 't-perguntas', 't-gerando', 't-inicio', 't-missao', 't-ferramenta']
  function tela(id) { mostra('carregando', false); TELAS.forEach(function (t) { mostra(t, t === id) }); mostra('bt-voltar', id === 't-missao' || id === 't-ferramenta' || ((id === 't-perfil' || id === 't-perguntas') && A && !!A.campanha)); window.scrollTo(0, 0) }

  function entrar(texto) { tela('t-entrar'); if (texto) $('entrar-texto').textContent = texto }
  $('bt-reenviar').addEventListener('click', function () {
    var email = $('entrar-email').value.trim(), bt = this
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return msg('entrar-msg', 'erro', 'Confere o e-mail.')
    bt.disabled = true
    fetch('/api/datas/reenvia-acesso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) })
      .then(function (r) { return r.json() }).then(function (j) { msg('entrar-msg', j.ok ? 'ok' : 'erro', j.mensagem || j.erro || 'Tenta de novo.') })
      .catch(function () { msg('entrar-msg', 'erro', 'Sem conexão. Tenta de novo.') }).then(function () { bt.disabled = false })
  })

  function carrega() {
    if (!T) return entrar()
    return api('aluno?t=' + encodeURIComponent(T)).then(function (d) {
      A = d; ONDA = d.onda_por_dia || 40
      $('topo-sub').textContent = d.data && d.data.nome ? d.data.nome : 'com a Maia'
      rota()
    }).catch(function (e) {
      if (e.status === 404) { ls('dat_t', null); T = ''; entrar('Esse link de acesso não vale mais. Escreve o e-mail da compra que a gente manda o link certo.') }
      else { $('carregando').textContent = 'Não deu pra abrir agora. Confere a internet e recarrega a página.' }
    })
  }

  // ---------- rotas ----------
  function rota() {
    if (!A) return
    var h = location.hash.replace(/^#/, '').split('/')
    if (h[0] === 'perfil') return telaPerfil()
    // 14/12: sem a campanha pronta, a área abre nas 5 perguntas (os passos e a ferramenta continuam abertos pelo endereço)
    if (h[0] === 'perguntas' || (!A.campanha && h[0] !== 'missao' && h[0] !== 'ferramenta')) return telaPerguntas()
    if (h[0] === 'missao' && h[1]) return telaMissao(h[1])
    if (h[0] === 'ferramenta') return telaFerramenta(h[1] || 'lista')
    telaInicio()
  }
  window.addEventListener('hashchange', rota)
  $('bt-voltar').addEventListener('click', function () { if (history.length > 1 && location.hash) history.back(); else location.hash = '' })

  // ---------- perfil ----------
  var PERFIL = { negocio: 'p-negocio', ramo: 'p-ramo', cidade: 'p-cidade', vende: 'p-vende', ticket: 'p-ticket', contatos_onde: 'p-contatos', clientes_qtd: 'p-qtd' }
  function telaPerfil() {
    tela('t-perfil')
    Object.keys(PERFIL).forEach(function (k) { var el = $(PERFIL[k]), v = (A.perfil || {})[k] || ''; if (el.tagName === 'SELECT' && v && ![].some.call(el.options, function (o) { return o.text === v })) { var o = document.createElement('option'); o.text = v; el.add(o) } el.value = v })
  }
  $('bt-perfil').addEventListener('click', function () {
    var p = {}, bt = this
    Object.keys(PERFIL).forEach(function (k) { p[k] = $(PERFIL[k]).value.trim() })
    if (!p.ramo) return msg('perfil-msg', 'erro', 'Conta pelo menos o ramo do teu negócio.')
    bt.disabled = true
    api('perfil', { perfil: p }).then(function (j) { A.perfil = j.perfil; msg('perfil-msg', '', ''); location.hash = ''; rota() })
      .catch(function (e) { msg('perfil-msg', 'erro', e.message) }).then(function () { bt.disabled = false })
  })

  // ---------- início ----------
  function calendario(id) {
    var hoje = A.hoje || hojeLocal(), cal = (A.data && A.data.calendario) || []
    $(id).innerHTML = cal.map(function (e) {
      var fim = e.ate || e.de, montar = /montar|perguntas/i.test(e.titulo)
      var cls = montar ? '' : fim < hoje ? 'passou' : (e.de <= hoje && hoje <= fim ? 'hoje' : '')
      var q = montar ? (A.campanha ? 'Feito' : 'Agora') : (e.ate ? curta(e.de) + ' a ' + curta(e.ate) : semana(e.de) + ' ' + curta(e.de))
      return '<li class="' + cls + '"><span class="q">' + esc(q) + '</span><div><b>' + esc(e.titulo) + (cls === 'hoje' ? ' · hoje' : '') + '</b><span>' + esc(e.oque) + '</span></div></li>'
    }).join('')
  }
  function telaInicio() {
    tela('t-inicio')
    $('data-selo').textContent = A.data ? A.data.nome : 'Tua campanha'
    $('ola').textContent = (A.nome ? primeiroNome(A.nome) + ', tua' : 'Tua') + ' campanha de ' + (A.data ? A.data.nome.replace(/\s*\d{4}$/, '') : 'data') + (A.campanha ? ' está pronta' : '')
    $('ola-sub').textContent = A.campanha ? 'Confere, copia e manda no dia marcado.' : 'Responde as 5 perguntas e a campanha sai pronta.'
    $('campanha').innerHTML = A.campanha ? campanhaHtml() : '<button class="bt" type="button" data-refazer>Responder as 5 perguntas</button>'
    desenhaPosts()
    painel('painel-inicio')
    var feitas = A.missoes.filter(function (m) { return A.progresso[m.id] }).length
    $('prog-txt').textContent = feitas + ' de ' + A.missoes.length + ' passos'
    $('prog-barra').style.width = Math.round(feitas * 100 / Math.max(1, A.missoes.length)) + '%'
    var proxima = A.missoes.find(function (m) { return !A.progresso[m.id] })
    $('lista-missoes').innerHTML = A.missoes.map(function (m) {
      var feita = !!A.progresso[m.id]
      var st = feita ? '<span class="st verde">Feito</span>' : (proxima && proxima.id === m.id ? '<span class="st roxo">Agora</span>' : '')
      return '<button type="button" class="missao' + (feita ? ' feita' : '') + '" data-m="' + esc(m.id) + '"><span class="n">' + (feita ? 'ok' : m.numero) + '</span><span style="flex:1;min-width:0"><b>' + esc(m.titulo) + '</b><span>' + esc(m.resumo) + '</span></span>' + st + '</button>'
    }).join('')
    calendario('cal-inicio')
    var resta = A.limite_mensagens - A.mensagens_usadas
    $('aviso-limite').innerHTML = A.mensagens_usadas >= A.aviso_mensagens ? '<div class="aviso">Tu ainda tens ' + Math.max(0, resta) + ' mensagens com a Maia nesta data. Os passos, as entregas, o gerador de arte e a ferramenta continuam abertos sempre.</div>' : ''
    $('outras-datas').innerHTML = (A.outras && A.outras.length) ? 'Tuas outras campanhas: ' + A.outras.map(function (o) { return '<a href="/datas/app.html?t=' + encodeURIComponent(o.token) + '">' + esc(o.nome) + '</a>' }).join(' · ') : ''
  }
  $('lista-missoes').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (b) location.hash = 'missao/' + b.getAttribute('data-m') })
  $('bt-abre-ferramenta').addEventListener('click', function () { location.hash = 'ferramenta/lista' })
  $('bt-editar-perfil').addEventListener('click', function () { location.hash = 'perfil' })
  $('outras-datas').addEventListener('click', function (e) { var a = e.target.closest('a'); if (!a) return; e.preventDefault(); location.href = a.href; setTimeout(function () { location.reload() }, 50) })

  // ---------- 14/12: a campanha pronta ----------
  var AJUSTE = 'Esta parte da tua campanha já está pronta, aqui embaixo em Minha entrega. O que tu quer mudar? Pode ser o tom, um produto, o prazo, ou deixar mais curta.'
  var MODELOS_POST = ['faixa', 'cartao', 'faixa']
  var ss = function (k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v) } catch (e) { return null } }
  function quandoTxt(m) { return m.ate ? semana(m.dia) + ' ' + curta(m.dia) + ' a ' + semana(m.ate) + ' ' + curta(m.ate) : semana(m.dia) + ', ' + curta(m.dia) }
  function ofertaTxt() { var o = A.campanha.oferta; return o.titulo + '\n' + o.texto }
  function campanhaHtml() {
    var c = A.campanha, hoje = A.hoje || hojeLocal()
    var h = '<div class="cp-tit">A oferta</div><div class="cartao cp"><h3>' + esc(c.oferta.titulo) + '</h3><p style="margin:0">' + esc(c.oferta.texto) + '</p><div class="conta"><b>A conta:</b> ' + esc(c.oferta.conta) + '</div>' +
      '<div class="cp-acoes"><button class="bt peq sec" type="button" data-copia-of>Copiar</button><button class="bt peq sec" type="button" data-ajusta="oferta">Ajustar com a Maia</button></div></div>'
    h += '<div class="cp-tit">As mensagens de WhatsApp</div><p class="mudo pequeno" style="margin:-2px 0 8px">Onde está {nome}, entra o primeiro nome de cada cliente. Na fila isso é automático.</p>'
    h += c.mensagens.map(function (m, i) {
      var fim = m.ate || m.dia, st = fim < hoje ? ' · já passou' : (m.dia <= hoje ? ' · hoje' : '')
      return '<div class="cartao cp"><h3>' + esc(m.nome) + '</h3><span class="quando">Mandar ' + esc(quandoTxt(m)) + st + ' · ' + (m.pra === 'todos' ? 'pra toda a lista' : 'só pra quem ainda não comprou') + '</span><div class="txt-msg">' + esc(m.texto) + '</div>' +
        '<div class="cp-acoes"><button class="bt peq sec" type="button" data-copia-msg="' + i + '">Copiar</button><button class="bt peq" type="button" data-fila="' + esc(m.id) + '">Mandar pela fila</button><button class="bt peq sec" type="button" data-ajusta="mensagens" data-sobre="' + esc(m.nome) + '">Ajustar com a Maia</button></div></div>'
    }).join('')
    h += '<div class="cp-tit">Os posts e stories</div>'
    h += c.posts.map(function (p, i) {
      return '<div class="cartao cp"><span class="quando">Post ' + (i + 1) + ' · postar ' + esc(semana(p.dia) + ', ' + curta(p.dia)) + '</span><canvas width="1080" height="1350" data-post="' + i + '" aria-label="Arte do post ' + (i + 1) + '"></canvas><p class="legenda">' + esc(p.legenda) + '</p>' +
        '<div class="cp-acoes"><button class="bt peq" type="button" data-baixa="' + i + '">Baixar a arte</button><button class="bt peq sec" type="button" data-copia-leg="' + i + '">Copiar a legenda</button><button class="bt peq sec" type="button" data-muda-arte="' + i + '">Mudar cor, modelo ou foto</button></div></div>'
    }).join('')
    h += '<p class="cp-refazer">' + (A.geracoes_restam > 0 ? '<button class="bt link" type="button" data-refazer>Refazer com outras respostas</button>' : '') + '</p>'
    return h
  }
  function desenhaPosts() {
    if (!window.DatArte || !A.campanha) return
    var a = arte()
    ;[].forEach.call(document.querySelectorAll('#campanha canvas[data-post]'), function (cv) {
      var i = +cv.getAttribute('data-post'), p = A.campanha.posts[i]
      DatArte.desenha(cv, { modelo: MODELOS_POST[i] || 'faixa', cor: a.cor, negocio: (A.perfil && A.perfil.negocio) || '', titulo: p.arte.titulo, apoio: p.arte.apoio, chamada: p.arte.chamada })
    })
  }
  function baixaCanvas(c, nome) {
    var baixa = function (href) { var l = document.createElement('a'); l.href = href; l.download = nome; document.body.appendChild(l); l.click(); document.body.removeChild(l) }
    if (c.toBlob) c.toBlob(function (b) { var u = URL.createObjectURL(b); baixa(u); setTimeout(function () { URL.revokeObjectURL(u) }, 4000) }, 'image/png')
    else baixa(c.toDataURL('image/png'))
  }
  $('campanha').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !A.campanha && !b.hasAttribute('data-refazer')) return
    var c = A.campanha
    if (b.hasAttribute('data-refazer')) { location.hash = 'perguntas'; return }
    if (b.hasAttribute('data-copia-of')) return copia(ofertaTxt(), b)
    if (b.hasAttribute('data-copia-msg')) return copia(c.mensagens[+b.getAttribute('data-copia-msg')].texto, b)
    if (b.hasAttribute('data-copia-leg')) return copia(c.posts[+b.getAttribute('data-copia-leg')].legenda, b)
    if (b.hasAttribute('data-fila')) { RODADA = b.getAttribute('data-fila'); location.hash = 'ferramenta/' + (lista().contatos.length ? 'fila' : 'lista'); return }
    if (b.hasAttribute('data-ajusta')) { var sobre = b.getAttribute('data-sobre'); ss('dat_ajuste', sobre ? 'Quero ajustar a mensagem "' + sobre + '": ' : 'Quero ajustar a oferta: '); location.hash = 'missao/' + b.getAttribute('data-ajusta'); return }
    if (b.hasAttribute('data-baixa')) { var i = +b.getAttribute('data-baixa'); return baixaCanvas(document.querySelector('#campanha canvas[data-post="' + i + '"]'), 'post-' + (i + 1) + '-' + String(A.data ? A.data.id : 'data') + '.png') }
    if (b.hasAttribute('data-muda-arte')) { ss('dat_post', b.getAttribute('data-muda-arte')); location.hash = 'missao/arte' }
  })

  // ---------- 14/12: as 5 perguntas ----------
  var TOM = 'proximo'
  function linhaProd(p) { return '<div class="prod"><input type="text" maxlength="80" placeholder="Produto ou serviço" aria-label="Produto" data-pn value="' + esc(p.nome || '') + '"><input type="text" inputmode="decimal" placeholder="Preço R$" aria-label="Preço" data-pp value="' + esc(p.preco ? String(p.preco).replace('.', ',') : '') + '"><button type="button" class="tira" data-tira-prod aria-label="Tirar">&times;</button></div>' }
  function marcaTom() { [].forEach.call(document.querySelectorAll('#pq-tons button'), function (b) { b.classList.toggle('on', b.getAttribute('data-tom') === TOM) }) }
  function telaPerguntas() {
    tela('t-perguntas')
    var P = (A.data && A.data.pronta) || {}, r = (A.perfil && A.perfil.respostas) || {}, pf = A.perfil || {}
    $('pq-selo').textContent = '5 perguntas · ' + (A.data ? A.data.nome : 'tua campanha')
    if (P.produtos) $('pq-prod-rot').textContent = '3. ' + P.produtos
    if (P.entrega) $('pq-entrega-rot').textContent = '4. ' + P.entrega
    $('pq-loja').value = r.loja || pf.negocio || ''; $('pq-ramo').value = r.ramo || pf.ramo || ''; $('pq-cidade').value = r.cidade || pf.cidade || ''
    $('pq-entrega').value = A.campanha ? (r.entrega || '') : ''   // prazo é de cada data: numa data nova começa em branco
    var prods = (r.produtos || []).slice(0, 5); while (prods.length < 3) prods.push({})
    $('pq-produtos').innerHTML = prods.map(linhaProd).join('')
    mostra('bt-mais-prod', prods.length < 5)
    TOM = r.tom === 'formal' ? 'formal' : 'proximo'; marcaTom()
    $('pq-restam').textContent = A.campanha ? 'Gerar de novo troca a campanha de agora. Ainda dá pra gerar ' + A.geracoes_restam + (A.geracoes_restam === 1 ? ' vez.' : ' vezes.') : 'Os preços e os prazos que tu escreveres são os únicos que vão aparecer na campanha.'
    msg('pq-msg', '', '')
  }
  $('pq-tons').addEventListener('click', function (e) { var b = e.target.closest('[data-tom]'); if (b) { TOM = b.getAttribute('data-tom'); marcaTom() } })
  $('bt-mais-prod').addEventListener('click', function () { var n = document.querySelectorAll('#pq-produtos .prod').length; if (n >= 5) return; $('pq-produtos').insertAdjacentHTML('beforeend', linhaProd({})); mostra('bt-mais-prod', n + 1 < 5) })
  $('pq-produtos').addEventListener('click', function (e) { var b = e.target.closest('[data-tira-prod]'); if (!b) return; b.closest('.prod').remove(); mostra('bt-mais-prod', true) })
  var numPreco = function (s) { s = String(s || '').replace(/[^\d.,]/g, ''); return parseFloat(s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s) || 0 }
  $('bt-gerar').addEventListener('click', function () {
    var prods = [].map.call(document.querySelectorAll('#pq-produtos .prod'), function (l) { return { nome: l.querySelector('[data-pn]').value.trim(), preco: l.querySelector('[data-pp]').value.trim() } }).filter(function (p) { return p.nome || p.preco })
    var r = { loja: $('pq-loja').value.trim(), ramo: $('pq-ramo').value.trim(), cidade: $('pq-cidade').value.trim(), produtos: prods, entrega: $('pq-entrega').value.trim(), tom: TOM }
    if (!r.loja) return msg('pq-msg', 'erro', 'Escreve o nome da tua loja.')
    if (!r.ramo || !r.cidade) return msg('pq-msg', 'erro', 'Conta o ramo e a cidade.')
    if (!prods.length) return msg('pq-msg', 'erro', 'Põe pelo menos um produto com o preço.')
    if (prods.some(function (p) { return !p.nome || !(numPreco(p.preco) > 0) })) return msg('pq-msg', 'erro', 'Cada produto precisa do nome e do preço.')
    if (!r.entrega) return msg('pq-msg', 'erro', 'Conta se tu entrega ou o cliente retira, e até quando.')
    tela('t-gerando')
    api('campanha', { respostas: r }).then(function (j) {
      A.campanha = j.campanha; A.entregas = j.entregas; A.progresso = j.progresso; A.perfil = j.perfil; A.geracoes_restam = j.geracoes_restam
      var a = arte(); a.negocio = r.loja; a.titulo = ''; a.post = 0; salvaArte()
      if (location.hash) location.hash = ''; else telaInicio()
    }).catch(function (e) { tela('t-perguntas'); msg('pq-msg', 'erro', e.message) })
  })

  // ---------- missão ----------
  var M = null, enviando = false
  var fotoMaia = '<span class="quem"><img src="/datas/maia.jpg" alt="">Maia</span>'
  function telaMissao(id) {
    M = A.missoes.find(function (m) { return m.id === id })
    if (!M) { location.hash = ''; return }
    tela('t-missao')
    $('m-num').textContent = 'Passo ' + M.numero + ' de ' + A.missoes.length
    $('m-titulo').textContent = M.titulo
    $('m-objetivo').textContent = M.objetivo
    $('m-entrega-desc').textContent = M.entrega
    var marcados = lista().check[M.id] || {}
    $('m-checklist').innerHTML = M.checklist.map(function (c, i) { return '<label class="check"><input type="checkbox" data-i="' + i + '"' + (marcados[i] ? ' checked' : '') + '><span>' + esc(c) + '</span></label>' }).join('')
    mostra('bt-m-ferramenta', !!M.usa_ferramenta)
    mostra('m-arte', !!M.usa_arte)
    if (M.usa_arte) abreArte()
    $('m-entrega').value = A.entregas[M.id] || ''
    msg('m-entrega-msg', '', '')
    botaoConcluir()
    avisoChat()
    var abertura = A.campanha && A.entregas[M.id] ? AJUSTE : M.abertura
    var aj = ss('dat_ajuste'); if (aj) { ss('dat_ajuste', null); $('chat-texto').value = aj }
    $('chat').innerHTML = '<div class="msg maia">' + fotoMaia + esc(abertura) + '</div><div class="msg maia digitando">Carregando a conversa...</div>'
    var mid = M.id
    api('aluno?t=' + encodeURIComponent(T) + '&missao=' + encodeURIComponent(mid)).then(function (d) {
      if (!M || M.id !== mid) return
      $('chat').innerHTML = '<div class="msg maia">' + fotoMaia + esc(abertura) + '</div>'
      ;(d.mensagens || []).forEach(function (m) { bolha(m.papel === 'assistant' ? 'maia' : 'eu', m.texto) })
    }).catch(function () { $('chat').lastChild.textContent = 'Não deu pra carregar a conversa. Recarrega a página.' })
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
    $('chat-aviso').innerHTML = resta <= 0 ? '<div class="aviso">Tu usaste as ' + A.limite_mensagens + ' mensagens com a Maia nesta data. Os passos, as entregas, o gerador de arte e a ferramenta continuam abertos.</div>'
      : A.mensagens_usadas >= A.aviso_mensagens ? '<div class="aviso">Restam ' + resta + ' mensagens com a Maia. Aproveita pra pedir os textos prontos.</div>' : ''
  }
  $('m-checklist').addEventListener('change', function (e) {
    var i = e.target.getAttribute('data-i'); if (i == null) return
    var L = lista(); L.check[M.id] = L.check[M.id] || {}; L.check[M.id][i] = e.target.checked; salva(L)
  })
  $('bt-m-ferramenta').addEventListener('click', function () { location.hash = 'ferramenta/' + (M && M.id === 'envio' ? 'fila' : M && M.id === 'resultado' ? 'painel' : 'lista') })
  $('chat').addEventListener('click', function (e) {
    var b = e.target.closest('[data-salvar]'); if (!b) return
    // salva a peça: o que vem depois de "Pronto pra salvar:" (ou a resposta inteira)
    var texto = b.closest('.msg').querySelector('.corpo').textContent
    var i = texto.search(/pronto pra salvar:?/i); if (i >= 0) texto = texto.slice(i).replace(/^pronto pra salvar:?\s*/i, '')
    $('m-entrega').value = texto
    salvaEntrega(texto, b)
  })
  function salvaEntrega(texto, bt) {
    return api('entrega', { missao: M.id, texto: texto }).then(function (j) {
      A.entregas = j.entregas; msg('m-entrega-msg', 'ok', 'Entrega salva.')
      if (bt) { bt.textContent = 'Salvo como entrega'; setTimeout(function () { bt.textContent = 'Salvar como minha entrega' }, 3000) }
      if (M && M.usa_arte) postsDaEntrega()
    }).catch(function (e) { msg('m-entrega-msg', 'erro', e.message) })
  }
  $('bt-salvar-entrega').addEventListener('click', function () { salvaEntrega($('m-entrega').value) })
  function botaoConcluir() { var f = !!A.progresso[M.id]; $('bt-concluir').textContent = f ? 'Passo concluído (tocar pra reabrir)' : 'Concluir passo'; $('bt-concluir').className = 'bt ' + (f ? 'sec' : 'verde') }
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
    fetch('/api/datas/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: T, missao: mid, texto: t }) })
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
  // GERADOR DE ARTE (passo 4), com arte.js
  // =====================================================================
  var CHAVE_ARTE = 'dat_arte_' + (T || 'x').slice(0, 10)
  var ARTE = null, FOTO = null, POSTS = []
  function arte() {
    if (ARTE) return ARTE
    try { ARTE = JSON.parse(ls(CHAVE_ARTE) || 'null') } catch (e) { ARTE = null }
    ARTE = ARTE || { modelo: 'faixa', cor: (A.data && A.data.pronta && A.data.pronta.cor) || '#6d28d9', negocio: (A.perfil && A.perfil.negocio) || '', titulo: '', apoio: '', chamada: '', post: 0 }
    return ARTE
  }
  function salvaArte() { ls(CHAVE_ARTE, JSON.stringify(ARTE)) }
  // os posts da entrega do passo 4: blocos "Post N (dia X/X)" com "Título:", "Apoio:", "Chamada:"
  function postsDaEntrega() {
    var txt = String((A.entregas && A.entregas.arte) || '').replace(/\*\*/g, '')
    var blocos = txt.split(/^\s*(?=post\s*\d+)/im).filter(function (b) { return /t[íi]tulo\s*:/i.test(b) })
    POSTS = blocos.map(function (b, i) {
      var campo = function (k) { var m = b.match(new RegExp('^\\s*[-•]?\\s*' + k + '\\s*:\\s*(.+)$', 'im')); return m ? m[1].trim().replace(/^["“]|["”]$/g, '') : '' }
      var nome = (b.match(/^\s*(post\s*\d+[^\n]*)/i) || [])[1] || 'Post ' + (i + 1)
      return { nome: nome.trim().slice(0, 40), titulo: campo('t[íi]tulo'), apoio: campo('apoio'), chamada: campo('chamada') }
    })
    $('a-posts').innerHTML = POSTS.length ? POSTS.map(function (p, i) { return '<button type="button" class="bt peq sec" data-p="' + i + '">' + esc(p.nome) + '</button>' }).join('') : '<span class="dica">Quando a Maia te entregar os posts e tu salvar como entrega, eles aparecem aqui pra puxar com um toque.</span>'
  }
  function usaPost(i) { var p = POSTS[i]; if (!p) return; var a = arte(); a.titulo = p.titulo; a.apoio = p.apoio; a.chamada = p.chamada; a.post = i; salvaArte(); preencheArte(); desenhaArte() }
  function preencheArte() {
    var a = arte()
    $('a-negocio').value = a.negocio || ''; $('a-titulo').value = a.titulo || ''; $('a-apoio').value = a.apoio || ''; $('a-chamada').value = a.chamada || ''
    $('a-cor').value = /^#[0-9a-f]{6}$/i.test(a.cor) ? a.cor : '#6d28d9'
    ;[].forEach.call(document.querySelectorAll('#a-modelos button'), function (b) { b.classList.toggle('on', b.getAttribute('data-m') === a.modelo) })
    ;[].forEach.call(document.querySelectorAll('#a-cores button'), function (b) { b.classList.toggle('on', b.getAttribute('data-c').toLowerCase() === String(a.cor).toLowerCase()) })
  }
  var tempoArte = null
  function desenhaArte() {
    if (!window.DatArte) return
    var a = arte()
    DatArte.desenha($('a-canvas'), { modelo: a.modelo, cor: a.cor, negocio: a.negocio || 'Teu negócio', titulo: a.titulo || 'O título da tua oferta', apoio: a.apoio || 'O que a pessoa ganha, numa frase curta', chamada: a.chamada || 'O prazo verdadeiro e o próximo passo', foto: FOTO })
  }
  function abreArte() {
    postsDaEntrega()
    var a = arte(), escolhido = ss('dat_post')
    if (escolhido != null && POSTS[+escolhido]) { ss('dat_post', null); if (A.perfil && A.perfil.negocio) a.negocio = A.perfil.negocio; usaPost(+escolhido); return }
    if (!a.titulo && POSTS[0]) { a.titulo = POSTS[0].titulo; a.apoio = POSTS[0].apoio; a.chamada = POSTS[0].chamada }
    if (!a.negocio && A.perfil && A.perfil.negocio) a.negocio = A.perfil.negocio
    preencheArte(); desenhaArte()
  }
  ;['a-negocio', 'a-titulo', 'a-apoio', 'a-chamada'].forEach(function (id) {
    $(id).addEventListener('input', function () { arte()[id.slice(2)] = this.value; salvaArte(); clearTimeout(tempoArte); tempoArte = setTimeout(desenhaArte, 150) })
  })
  $('a-modelos').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (!b) return; arte().modelo = b.getAttribute('data-m'); salvaArte(); preencheArte(); desenhaArte() })
  $('a-cores').addEventListener('click', function (e) { var b = e.target.closest('[data-c]'); if (!b) return; arte().cor = b.getAttribute('data-c'); salvaArte(); preencheArte(); desenhaArte() })
  $('a-cor').addEventListener('input', function () { arte().cor = this.value; salvaArte(); preencheArte(); clearTimeout(tempoArte); tempoArte = setTimeout(desenhaArte, 100) })
  $('a-posts').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (b) usaPost(+b.getAttribute('data-p')) })
  $('a-puxar').addEventListener('click', function () { postsDaEntrega(); if (POSTS.length) usaPost(Math.min(arte().post || 0, POSTS.length - 1)); else alert('Ainda não tem post salvo. Pede pra Maia os posts e toca em "Salvar como minha entrega".') })
  $('a-foto').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return
    var url = URL.createObjectURL(f), img = new Image()
    img.onload = function () { FOTO = img; if (arte().modelo === 'faixa' && !arte().escolheuModelo) { arte().modelo = 'foto'; preencheArte() } desenhaArte() }
    img.src = url
  })
  $('a-baixar').addEventListener('click', function () {
    var a = arte(), nome = 'arte-' + String(a.titulo || 'post').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '.png'
    var c = $('a-canvas')
    var baixa = function (href) { var l = document.createElement('a'); l.href = href; l.download = nome; document.body.appendChild(l); l.click(); document.body.removeChild(l) }
    if (c.toBlob) c.toBlob(function (b) { var u = URL.createObjectURL(b); baixa(u); setTimeout(function () { URL.revokeObjectURL(u) }, 4000) }, 'image/png')
    else baixa(c.toDataURL('image/png'))
  })

  // =====================================================================
  // FERRAMENTA LISTA E ENVIO (só no navegador)
  // =====================================================================
  var CHAVE = 'dat_lista_' + (T || 'x').slice(0, 10)
  var LISTA = null
  function lista() {
    if (LISTA) return LISTA
    try { LISTA = JSON.parse(ls(CHAVE) || 'null') } catch (e) { LISTA = null }
    LISTA = LISTA || {}
    LISTA.contatos = LISTA.contatos || []; LISTA.check = LISTA.check || {}; LISTA.msgs = LISTA.msgs || null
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
      var c = { id: f, nome: nome, fone: f, env: {}, respondeu: false, comprou: false, valor: 0, saiu: false }
      porFone[f] = c; L.contatos.push(c); novos++
    })
    if (ddd) ls('dat_ddd', ddd)
    salva(L)
    msg('f-msg', novos ? 'ok' : 'aviso', novos + ' contato' + (novos === 1 ? '' : 's') + ' novo' + (novos === 1 ? '' : 's') + ' na lista. ' + (repetidos ? repetidos + ' repetido' + (repetidos === 1 ? '' : 's') + '. ' : '') + (invalidos ? invalidos + ' sem celular válido (fixo, sem DDD ou incompleto).' : ''))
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
    if (!confirm('Apagar toda a lista deste celular? Os números da fila também zeram.')) return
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
    }).join('') + (vis.length > 300 ? '<p class="mudo pequeno">Mostrando 300 de ' + vis.length + '. Usa a busca pra achar os outros.</p>' : '') + (!L.contatos.length ? '<p class="mudo pequeno">A lista está vazia. Cola os contatos ou sobe o arquivo acima.</p>' : '')
  }

  // ---- as 3 mensagens da data (começam com a entrega do passo 3) ----
  var RODADAS = { aviso: 'Aviso', lembrete: 'Lembrete', ultima: 'Última chamada' }
  function ajustaRodadas() {   // 14/12: com a campanha pronta, as rodadas são as 3 mensagens dela (ex.: aviso, última chamada, véspera)
    if (!A || !A.campanha) return
    RODADAS = {}; A.campanha.mensagens.forEach(function (m) { RODADAS[m.id] = m.nome })
    if (!RODADAS[RODADA]) RODADA = Object.keys(RODADAS)[0]
  }
  var PADRAO = {
    aviso: 'Oi, {nome}, tudo bem? Separei uma condição pra quem já é cliente nesta data. Posso te contar? Se preferir não receber esse tipo de aviso, é só me dizer.',
    lembrete: 'Oi, {nome}, só pra não passar: a condição que te falei ainda está valendo. Quer que eu te conte?',
    ultima: 'Oi, {nome}, a condição termina amanhã. Quer que eu separe pra ti?',
  }
  // lê "Aviso (dia X/X)" + "mensagem entre aspas", "Lembrete ...", "Última chamada ..." da entrega do passo 3
  function msgsDaEntrega() {
    if (A && A.campanha) { var o = {}; A.campanha.mensagens.forEach(function (m) { o[m.id] = m.texto }); return o }
    var txt = String((A.entregas && A.entregas.mensagens) || ''), out = {}, re = /["“]([^"”]{20,})["”]/g, m, ordem = []
    while ((m = re.exec(txt))) {
      var antes = txt.slice(0, m.index).split(/\r?\n/).map(function (l) { return l.trim() }).filter(Boolean).pop() || ''
      var k = /lembrete/i.test(antes) ? 'lembrete' : /[úu]ltima|fim/i.test(antes) ? 'ultima' : /sair|parar/i.test(antes) ? 'sair' : /aviso|primeira/i.test(antes) ? 'aviso' : null
      if (k && !out[k]) out[k] = m[1].trim(); else if (!k) ordem.push(m[1].trim())
    }
    ;['aviso', 'lembrete', 'ultima'].forEach(function (k) { if (!out[k] && ordem.length) out[k] = ordem.shift() })
    return { aviso: out.aviso || PADRAO.aviso, lembrete: out.lembrete || PADRAO.lembrete, ultima: out.ultima || PADRAO.ultima }
  }
  function msgs() {
    var L = lista(), de = A && A.campanha ? A.campanha.gerada_em : ''
    if (!L.msgs || (de && L.msgs_de !== de)) { L.msgs = msgsDaEntrega(); L.msgs_de = de; salva(L) }   // campanha nova: as mensagens novas
    return L.msgs
  }
  function textoPara(c, r) { var p = primeiroNome(c.nome), t = msgs()[r] || PADRAO[r] || PADRAO.ultima; return p ? t.replace(/\{nome\}/gi, p) : t.replace(/,?\s*\{nome\}/gi, '') }
  function desenhaMsgs() {
    var ms = msgs()
    $('g-msgs').innerHTML = Object.keys(RODADAS).map(function (r) {
      return '<div class="cartao" data-r="' + r + '"><div class="rot">' + RODADAS[r] + quandoRodada(r) + (r === Object.keys(RODADAS)[0] ? '' : (r === 'lembrete' && !A.campanha) ? ' · só pra quem não respondeu' : ' · só pra quem não comprou') + '</div>' +
        '<textarea data-campo>' + esc(ms[r]) + '</textarea>' +
        '<div class="rot" style="margin-top:10px">Como chega (pra Maria)</div><div class="previa">' + esc(textoPara({ nome: 'Maria' }, r)) + '</div>' +
        '<button class="bt peq sec copiar" type="button" data-copia>Copiar mensagem</button><div class="dica">Pra mandar direto no WhatsApp: cola na conversa e troca {nome} pelo nome da pessoa.</div></div>'
    }).join('')
  }
  var tempoMsg = null
  $('g-msgs').addEventListener('input', function (e) {
    var card = e.target.closest('[data-r]'); if (!card || !e.target.hasAttribute('data-campo')) return
    var r = card.getAttribute('data-r'); msgs()[r] = e.target.value.slice(0, 1500); salva(lista())
    clearTimeout(tempoMsg); tempoMsg = setTimeout(function () { card.querySelector('.previa').textContent = textoPara({ nome: 'Maria' }, r) }, 250)
  })
  function copia(texto, bt) {
    var feito = function () { var t = bt.textContent; bt.textContent = 'Copiada'; setTimeout(function () { bt.textContent = t }, 2500) }
    var reserva = function () { var ta = document.createElement('textarea'); ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); feito() } catch (e) { alert('Não deu pra copiar. Toca e segura no texto da mensagem pra copiar.') } document.body.removeChild(ta) }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(feito, reserva); else reserva()
  }
  $('g-msgs').addEventListener('click', function (e) { var b = e.target.closest('[data-copia]'); if (b) copia(msgs()[b.closest('[data-r]').getAttribute('data-r')], b) })
  $('bt-puxar').addEventListener('click', function () {
    if (!confirm('Trocar as mensagens pelo que está na tua entrega do passo 3?')) return
    var L = lista(); L.msgs = msgsDaEntrega(); salva(L); desenhaMsgs()
  })

  // ---- fila de envio em rodadas (aviso, lembrete, última chamada), até 40 por dia no total ----
  var RODADA = 'aviso'
  function quandoRodada(r) { var m = A && A.campanha && A.campanha.mensagens.find(function (x) { return x.id === r }); return m ? ' · ' + quandoTxt(m) : '' }
  function pendentes(r) {
    var primeira = Object.keys(RODADAS)[0]
    return lista().contatos.filter(function (c) {
      c.env = c.env || {}
      if (c.saiu || c.env[r]) return false
      if (r === primeira) return true
      if (r === 'lembrete' && !A.campanha) return !!c.env[primeira] && !c.respondeu && !c.comprou
      return !!c.env[primeira] && !c.comprou
    })
  }
  function enviadosHoje() { var h = hojeLocal(), n = 0; lista().contatos.forEach(function (c) { Object.keys(c.env || {}).forEach(function (k) { if (c.env[k] && hojeLocal(c.env[k]) === h) n++ }) }); return n }
  function linkWa(c) { return 'https://wa.me/' + c.fone + '?text=' + encodeURIComponent(textoPara(c, RODADA)) }
  function desenhaFila() {
    var L = lista(), feitos = enviadosHoje(), falta = Math.max(0, ONDA - feitos), pend = pendentes(RODADA)
    ajustaRodadas()
    $('q-rodadas').innerHTML = Object.keys(RODADAS).map(function (k) { return '<button type="button" data-r="' + k + '" class="' + (k === RODADA ? 'on' : '') + '">' + esc(RODADAS[k]) + '</button>' }).join('')
    $('q-hoje').textContent = 'Hoje: ' + feitos + ' de ' + ONDA + ' enviadas'
    $('q-falta').textContent = pend.length + ' na fila do ' + RODADAS[RODADA].toLowerCase()
    var onda = pend.slice(0, falta)
    $('q-fila').innerHTML = !L.contatos.length ? '<div class="cartao liso mudo">Primeiro junta os contatos na aba 1.</div>'
      : !pend.length ? '<div class="ok">' + (RODADA === 'aviso' ? 'Toda a lista já recebeu o aviso. Agora é responder quem respondeu.' : 'Ninguém na fila desta mensagem agora.') + '</div>'
      : !falta ? '<div class="aviso">Pronto por hoje: ' + ONDA + ' mensagens enviadas. Amanhã a fila libera mais ' + ONDA + '.</div>'
      : onda.map(function (c) {
        return '<div class="fila-item"><div class="linha entre"><div><b>' + esc(c.nome || 'Sem nome') + '</b><div class="mudo pequeno">' + formata(c.fone) + '</div></div><span class="etiqueta">' + RODADAS[RODADA] + '</span></div>' +
          '<div class="previa" style="margin-top:8px">' + esc(textoPara(c, RODADA)) + '</div>' +
          '<a class="bt verde" style="margin-top:10px" href="' + esc(linkWa(c)) + '" target="_blank" rel="noopener" data-envia="' + c.id + '">Abrir no WhatsApp</a>' +
          '<button class="bt link" type="button" data-pula="' + c.id + '">Pular este contato</button></div>'
      }).join('')
    desenhaEnviados()
  }
  function desenhaEnviados() {
    var termo = $('q-busca').value.trim()
    var env = lista().contatos.filter(function (c) { return c.env && c.env.aviso && filtro(c, termo) }).sort(function (a, b) { return a.env.aviso < b.env.aviso ? 1 : -1 })
    $('q-enviados').innerHTML = env.slice(0, 150).map(function (c) {
      var rec = Object.keys(RODADAS).filter(function (k) { return c.env[k] }).map(function (k) { return RODADAS[k].toLowerCase() }).join(', ')
      return '<div class="fila-item" data-c="' + c.id + '"><div class="linha entre"><div><b>' + esc(c.nome || 'Sem nome') + '</b><div class="mudo pequeno">' + formata(c.fone) + ' · recebeu: ' + rec + '</div></div>' + (c.comprou ? '<span class="etiqueta verde">' + reais(c.valor) + '</span>' : c.respondeu ? '<span class="etiqueta azul">Respondeu</span>' : c.saiu ? '<span class="etiqueta">Pediu pra sair</span>' : '') + '</div>' +
        '<div class="marcas"><button type="button" data-marca="respondeu" class="' + (c.respondeu ? 'on' : '') + '">Respondeu</button><button type="button" data-marca="comprou" class="' + (c.comprou ? 'on' : '') + '">Comprou</button><button type="button" data-marca="saiu" class="' + (c.saiu ? 'on' : '') + '">Pediu pra sair</button><button type="button" data-marca="desfaz">Não enviei</button></div>' +
        (c.comprou ? '<label>Valor da compra (R$)</label><input type="text" inputmode="decimal" data-valor value="' + (c.valor ? String(c.valor).replace('.', ',') : '') + '" placeholder="0,00">' : '') + '</div>'
    }).join('') || '<p class="mudo pequeno">Ninguém recebeu ainda.</p>'
  }
  $('q-rodadas').addEventListener('click', function (e) { var b = e.target.closest('[data-r]'); if (b) { RODADA = b.getAttribute('data-r'); desenhaFila() } })
  $('q-fila').addEventListener('click', function (e) {
    var a = e.target.closest('[data-envia]'), p = e.target.closest('[data-pula]'), L = lista()
    if (a) { var c = L.contatos.find(function (x) { return x.id === a.getAttribute('data-envia') }); if (c) { c.env = c.env || {}; c.env[RODADA] = new Date().toISOString(); salva(L); setTimeout(desenhaFila, 400) } }
    if (p) { var i = L.contatos.findIndex(function (x) { return x.id === p.getAttribute('data-pula') }); if (i >= 0) { L.contatos.push(L.contatos.splice(i, 1)[0]); salva(L); desenhaFila() } }
  })
  $('q-enviados').addEventListener('click', function (e) {
    var b = e.target.closest('[data-marca]'); if (!b) return
    var L = lista(), c = L.contatos.find(function (x) { return x.id === b.closest('[data-c]').getAttribute('data-c') }); if (!c) return
    var k = b.getAttribute('data-marca')
    if (k === 'desfaz') { c.env = {}; c.respondeu = false; c.comprou = false; c.valor = 0; salva(L); desenhaFila(); return }
    c[k] = !c[k]; if (k === 'comprou' && c.comprou) c.respondeu = true; if (k === 'comprou' && !c.comprou) c.valor = 0
    salva(L); desenhaEnviados()
    if (k === 'comprou' && c.comprou) { var inp = document.querySelector('[data-c="' + c.id + '"] [data-valor]'); if (inp) inp.focus() }
  })
  $('q-enviados').addEventListener('change', function (e) {
    if (!e.target.hasAttribute('data-valor')) return
    var L = lista(), c = L.contatos.find(function (x) { return x.id === e.target.closest('[data-c]').getAttribute('data-c') })
    var v = String(e.target.value).replace(/[^\d.,]/g, ''); if (v.indexOf(',') >= 0) v = v.replace(/\./g, '').replace(',', '.')
    if (c) { c.valor = Math.max(0, Math.round((parseFloat(v) || 0) * 100) / 100); salva(L); desenhaEnviados() }
  })
  $('q-busca').addEventListener('input', desenhaEnviados)

  // ---- resultado da data ----
  var CHAVE_MAO = 'dat_mao_' + (T || 'x').slice(0, 10)
  function mao() { try { return JSON.parse(ls(CHAVE_MAO) || 'null') } catch (e) { return null } }
  function totaisFila() {
    var cs = lista().contatos.filter(function (c) { return c.env && c.env.aviso })
    return { enviados: cs.length, responderam: cs.filter(function (c) { return c.respondeu }).length, vendas: cs.filter(function (c) { return c.comprou }).length, valor: cs.reduce(function (s, c) { return s + (c.comprou ? +c.valor || 0 : 0) }, 0) }
  }
  function totais() {
    var t = totaisFila(), m = mao()
    if (m) { t.enviados += +m.enviados || 0; t.responderam += +m.responderam || 0; t.vendas += +m.vendas || 0; t.valor = Math.round((t.valor + (+m.valor || 0)) * 100) / 100 }
    return t
  }
  function painel(id) {
    var t = totais()
    if (!lista().contatos.length && !mao() && A.resultado && A.resultado.enviados) t = A.resultado
    $(id).innerHTML = '<div class="grande"><small>Vendeu na data</small><b>' + reais(t.valor) + '</b></div><div><small>Vendas</small><b>' + (t.vendas || 0) + '</b></div><div><small>Responderam</small><b>' + (t.responderam || 0) + '</b></div><div><small>Clientes avisados</small><b>' + (t.enviados || 0) + '</b></div>'
  }
  function desenhaPainel() {
    painel('painel-ferramenta')
    $('pn-sinc').textContent = 'Os totais vão pro teu resultado sozinhos. A lista de clientes continua só neste celular.'
    var m = mao(), r = A.resultado || {}
    if (!m && !lista().contatos.length && +r.enviados) m = { enviados: r.enviados, responderam: r.responderam, vendas: r.vendas, valor: r.valor }
    m = m || {}
    $('mao-enviados').value = +m.enviados || ''; $('mao-responderam').value = +m.responderam || ''; $('mao-vendas').value = +m.vendas || ''
    $('mao-valor').value = +m.valor ? String(m.valor).replace('.', ',') : ''
    msg('mao-msg', '', '')
  }
  $('bt-mao').addEventListener('click', function () {
    var n = function (id) { return Math.max(0, Math.floor(+$(id).value || 0)) }
    var v = String($('mao-valor').value).replace(/[^\d.,]/g, ''); if (v.indexOf(',') >= 0) v = v.replace(/\./g, '').replace(',', '.')
    var m = { enviados: n('mao-enviados'), responderam: n('mao-responderam'), vendas: n('mao-vendas'), valor: Math.max(0, Math.round((parseFloat(v) || 0) * 100) / 100) }
    if (m.responderam > m.enviados || m.vendas > m.enviados) { msg('mao-msg', 'erro', 'Responderam e compraram não podem passar do número de clientes avisados.'); return }
    if (!m.enviados && !m.responderam && !m.vendas && !m.valor) ls(CHAVE_MAO, null); else ls(CHAVE_MAO, JSON.stringify(m))
    agendaResultado(); painel('painel-ferramenta'); msg('mao-msg', 'ok', 'Números salvos. Eles somam com a fila e vão pro teu resultado.')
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
  var ABAS = { lista: desenhaLista, mensagens: desenhaMsgs, fila: desenhaFila, painel: desenhaPainel }
  function telaFerramenta(aba) {
    if (!ABAS[aba]) aba = 'lista'
    ajustaRodadas()
    tela('t-ferramenta')
    if (!$('f-ddd').value) $('f-ddd').value = ls('dat_ddd') || String(A.whatsapp || '').replace(/^55/, '').slice(0, 2)
    ;[].forEach.call(document.querySelectorAll('#abas button'), function (b) { b.classList.toggle('ativa', b.getAttribute('data-aba') === aba) })
    Object.keys(ABAS).forEach(function (k) { mostra('aba-' + k, k === aba) })
    ABAS[aba]()
  }
  $('abas').addEventListener('click', function (e) { var b = e.target.closest('[data-aba]'); if (b) history.replaceState(null, '', '#ferramenta/' + b.getAttribute('data-aba')), rota() })
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && /^#ferramenta\/fila/.test(location.hash)) desenhaFila() })

  window.datLista = { normaliza: normaliza, deTexto: deTexto, deCsv: deCsv, deVcf: deVcf, primeiroNome: primeiroNome, msgsDaEntrega: function () { return msgsDaEntrega() } }

  carrega()
})()
