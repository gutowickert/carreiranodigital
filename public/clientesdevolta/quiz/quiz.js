// Clientes de Volta: quiz (/clientesdevolta/quiz), 13/12. Uma pergunta por tela, resultado com a conta à mostra e o mesmo checkout da página de vendas.
// Etapas do funil: POST /api/clientesdevolta/quiz { etapa, visitante, utm_content, utm_term, utm_campaign, teste }, 1 vez por etapa por sessão.
// O pedido sai com origem.caminho = 'quiz' e origem.quiz = { ramo, clientes, ticket, retorno, contatos, tentou, estimativa }.
(function () {
  var $ = function (id) { return document.getElementById(id) }

  // ---------- a conta (números pé no chão, mostrados na tela) ----------
  // clientes no ano e compra média: um valor baixo dentro de cada faixa. Sumiram: 30% dos clientes. Voltam: 10% dos que sumiram (pra baixo, no mínimo 1).
  // 13/12 (2º ajuste): a abertura virou 3 botões (até 200, de 200 a 1.000, mais de 1.000); cada um vale um número baixo da sua faixa.
  var CLIENTES = { ate200: 100, '200a1000': 400, mais1000: 1000 }
  var TICKET = { ate50: 40, '50a150': 100, '150a400': 250, '400a1000': 600, mais1000: 1000 }
  var SUMIRAM = 0.30, VOLTAM = 0.10
  function conta(r) {
    var c = CLIENTES[r.clientes] || 0, t = TICKET[r.ticket] || 0
    var sumiram = Math.round(c * SUMIRAM)
    var voltam = Math.max(1, Math.floor(sumiram * VOLTAM))
    return { clientes: c, ticket: t, sumiram: sumiram, voltam: voltam, total: voltam * t }
  }
  var reais = function (v) { return 'R$ ' + Math.round(v).toLocaleString('pt-BR') }
  var num = function (v) { return Math.round(v).toLocaleString('pt-BR') }

  // ---------- textos que mudam com as respostas ----------
  var RAMO_DICA = {
    loja: 'Em loja, a troca de estação e as novidades são o motivo natural pra voltar.',
    clinica: 'Em clínica e consultório, o retorno costuma ser de 6 a 12 meses.',
    salao: 'Em salão e barbearia, o cliente bom volta a cada 30 a 45 dias.',
    oficina: 'Em oficina, revisão e troca de peças voltam a cada 6 a 12 meses.',
    otica: 'Em ótica, o grau costuma mudar em 1 a 2 anos.',
    pet: 'Em pet shop, banho e tosa voltam a cada 15 a 30 dias.',
    alimentacao: 'Em restaurante e doceria, o cliente bom volta a cada 15 a 30 dias.',
    servico: 'Em prestação de serviço, a manutenção periódica é o motivo natural pra voltar.',
    outro: 'Todo negócio tem um tempo natural de recompra. A Maia te ajuda a achar o teu.'
  }
  var GRUPOS = 'quem está na hora de voltar, quem sumiu e quem pediu preço e não fechou'
  var PASSO1 = {
    whatsapp: ['Começar pelas conversas do WhatsApp', 'Teus clientes já estão ali. A Maia te mostra, um toque por vez, como rolar a lista até quem sumiu e separar em 3 grupos: ' + GRUPOS + '. Sem sistema e sem exportar nada.'],
    sistema: ['Começar pela lista do sistema', 'Quase todo sistema ou planilha tira a lista de clientes. Tu coloca na ferramenta e, se tiver a data da última compra, fica fácil separar em 3 grupos: ' + GRUPOS + '.'],
    caderno: ['Começar pelos clientes mais recentes do caderno', 'Não precisa passar o caderno inteiro. A Maia te ajuda a começar pelos mais recentes, e muitos deles tu acha direto no WhatsApp. Depois separa em 3 grupos: ' + GRUPOS + '.'],
    espalhados: ['Juntar tudo numa lista só', 'Começa pelo WhatsApp, onde costuma estar a maior parte, e completa com o resto. A Maia te ajuda a separar em 3 grupos: ' + GRUPOS + '.']
  }
  var RITMO = {
    semana: 'Teu cliente bom volta toda semana. Quem não aparece há 1 ou 2 meses já sumiu, e é por ele que tu começa.',
    mes: 'Teu cliente bom volta todo mês. Quem não aparece há 2 ou 3 meses já sumiu, e é por ele que tu começa.',
    '2a6meses': 'Teu cliente volta a cada 2 a 6 meses. Quem não aparece há mais de 6 meses é o primeiro grupo a chamar.',
    ano: 'Teu cliente volta 1 ou 2 vezes por ano. Quem comprou há mais de um ano já está na hora de ouvir de ti.',
    raro: 'Tua venda é de muito tempo. Aí o motivo pra chamar é outro: manutenção, troca, indicação ou novidade. A Maia te ajuda a achar o teu.'
  }
  var TENTOU = {
    nunca: 'Tu nunca chamou esses clientes de volta. Ninguém foi buscar esse dinheiro ainda.',
    alguns: 'Tu já mandou pra alguns. O que faltava era método: pra quem mandar primeiro, o que escrever e o que responder.',
    asvezes: 'Tu já chama de vez em quando. Com os 3 grupos e uma rotina de 20 minutos por mês, isso vira hábito.',
    sempre: 'Tu já tem rotina de chamar. A Maia ajuda a separar melhor os grupos e a responder até fechar a venda.'
  }

  // ---------- etapas do funil (1 vez por etapa por sessão) ----------
  var robo = navigator.webdriver || /bot|crawl|spider|facebookexternalhit|facebot|meta-externalagent|headlesschrome|lighthouse/i.test(navigator.userAgent || '')
  function etapa(e) {
    try { var k = 'cdv_qz_' + e; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1') } catch (_) {}
    if (robo) return
    var utm = {}, teste = false
    try { utm = JSON.parse(localStorage.getItem('cdv_utm') || '{}') || {} } catch (_) {}
    try { teste = localStorage.getItem('cdv_teste') === '1' || localStorage.getItem('cdv_eu') === '1' } catch (_) {}
    var corpo = JSON.stringify({ etapa: e, visitante: (window.cdvRastro && cdvRastro.visitante) || '', utm_content: utm.utm_content || '', utm_term: utm.utm_term || '', utm_campaign: utm.utm_campaign || '', teste: teste })
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/clientesdevolta/quiz', new Blob([corpo], { type: 'application/json' }))) return } catch (_) {}
    try { fetch('/api/clientesdevolta/quiz', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true }).catch(function () {}) } catch (_) {}
  }
  etapa('abriu')

  // ---------- telas ----------
  var ORDEM = ['t-abre', 't-q2', 't-q3', 't-dica', 't-q4', 't-q5', 't-q6', 't-calc', 't-res']
  var PERGUNTA = { 't-abre': 1, 't-q2': 2, 't-q3': 3, 't-q4': 4, 't-q5': 5, 't-q6': 6 }
  var PROG = { 't-abre': 0, 't-q2': 1, 't-q3': 2, 't-dica': 3, 't-q4': 3, 't-q5': 4, 't-q6': 5 }
  var resp = {}, atual = 0, timerCalc = null

  function mostra(i, empilha) {
    atual = i
    var id = ORDEM[i]
    ORDEM.forEach(function (t) { var el = $(t); var on = t === id; el.hidden = !on; el.classList.toggle('ativa', on) })
    var naPergunta = id in PROG
    $('volta').hidden = i === 0 || !naPergunta
    $('prog').hidden = $('prog-tx').hidden = !naPergunta   // 15/12: a 1ª pergunta também mostra "1 de 6"
    if (naPergunta) { $('prog-i').style.width = Math.round(Math.max(PROG[id], 0.5) / 6 * 100) + '%'; $('prog-tx').textContent = (PERGUNTA[id] || PROG[id]) + ' de 6' }
    document.body.classList.toggle('em-perguntas', id !== 't-res')
    $('barra').hidden = id !== 't-res'
    // marca o que já foi respondido, se a pessoa voltou
    var ops = $(id).querySelector('.ops')
    if (ops) { var q = ops.getAttribute('data-q'); ops.querySelectorAll('.op').forEach(function (b) { b.classList.toggle('sel', resp[q] === b.getAttribute('data-v')) }) }
    window.scrollTo(0, 0)
    if (empilha) try { history.pushState({ qz: i }, '') } catch (_) {}
  }
  try { history.replaceState({ qz: 0 }, '') } catch (_) {}
  window.addEventListener('popstate', function (e) {
    var i = e.state && typeof e.state.qz === 'number' ? e.state.qz : 0
    if (ORDEM[i] === 't-calc') i = ORDEM.indexOf('t-q6')
    if (timerCalc) { clearTimeout(timerCalc); timerCalc = null }
    if ($('modal') && !$('modal').hidden) fechar()
    mostra(i, false)
  })
  $('volta').addEventListener('click', function () { history.back() })

  function avanca() { mostra(atual + 1, true); if (ORDEM[atual] === 't-calc') calcula() }

  document.querySelectorAll('.ops').forEach(function (ops) {
    var q = ops.getAttribute('data-q')
    ops.addEventListener('click', function (ev) {
      var b = ev.target.closest('.op'); if (!b) return
      resp[q] = b.getAttribute('data-v')
      ops.querySelectorAll('.op').forEach(function (x) { x.classList.toggle('sel', x === b) })
      var n = PERGUNTA[ORDEM[atual]]
      if (n === 1) etapa('comecou')
      if (q === 'ramo') $('dica-ramo').textContent = RAMO_DICA[resp.ramo] || RAMO_DICA.outro
      if (n) etapa('p' + n)
      setTimeout(avanca, 220)   // um instante pra ver a opção marcada
    })
  })
  document.querySelectorAll('[data-seguir]').forEach(function (b) { b.addEventListener('click', avanca) })

  function calcula() {
    var itens = $('calc').querySelectorAll('li'), k = 0
    itens.forEach(function (li) { li.classList.remove('ok') })
    function passo() {
      if (k < itens.length) { itens[k].classList.add('ok'); k++; timerCalc = setTimeout(passo, 750); return }
      timerCalc = null; resultado()
    }
    timerCalc = setTimeout(passo, 700)
  }

  var ultimaConta = null
  function resultado() {
    var c = ultimaConta = conta(resp)
    $('r-valor').textContent = reais(c.total)
    $('r-cli').textContent = num(c.clientes)
    $('r-sum').textContent = num(c.sumiram)
    $('r-vol').textContent = num(c.voltam)
    $('r-tic').textContent = reais(c.ticket)
    $('r-linha').textContent = num(c.voltam) + (c.voltam === 1 ? ' cliente × ' : ' clientes × ') + reais(c.ticket)
    $('r-tot').textContent = reais(c.total)
    var p1 = PASSO1[resp.contatos] || PASSO1.espalhados
    $('r-p1-tit').textContent = p1[0]; $('r-p1-tx').textContent = p1[1]
    $('r-ritmo').textContent = RITMO[resp.retorno] || RITMO.mes
    $('r-tentou').textContent = TENTOU[resp.tentou] || TENTOU.nunca
    pintaPreco()
    // mostra a página do resultado sem empilhar a tela de "calculando" no histórico
    try { history.replaceState({ qz: ORDEM.indexOf('t-res') }, '') } catch (_) {}
    mostra(ORDEM.indexOf('t-res'), false)
    etapa('resultado')
    observaPreco()
  }
  $('refaz').addEventListener('click', function () { resp = {}; mostra(0, true) })

  // ---------- preço (o mesmo da página de vendas; o servidor cobra pela mesma data) ----------
  var FIM = Date.parse('2026-12-21T23:59:59-03:00'), BUMP = 25
  var bump = $('bump'), total = $('total')
  function emPromo() { return Date.now() <= FIM }
  function preco() { return emPromo() ? 135 : 270 }
  function pintaPreco() {
    document.querySelectorAll('[data-preco]').forEach(function (e) { e.textContent = preco() })
    document.querySelectorAll('[data-promo]').forEach(function (e) { e.hidden = !emPromo() })
    total.textContent = 'R$ ' + (preco() + (bump.checked ? BUMP : 0))
    if (ultimaConta && ultimaConta.ticket) {
      var n = Math.ceil(preco() / ultimaConta.ticket)
      $('r-paga').textContent = 'Com a tua compra média, de ' + reais(ultimaConta.ticket) + ', ' + (n === 1 ? '1 cliente que volta já paga o acesso.' : n + ' clientes que voltam pagam o acesso.')
    }
  }
  function relogio() {
    var falta = Math.max(0, FIM - Date.now()), r = $('relogio')
    if (!falta) { pintaPreco(); return }
    var s = Math.floor(falta / 1000), v = { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 }
    r.querySelectorAll('[data-r]').forEach(function (e) { var k = e.getAttribute('data-r'); e.textContent = k === 'd' ? v[k] : String(v[k]).padStart(2, '0') })
    setTimeout(relogio, 1000)
  }
  pintaPreco(); relogio()
  bump.addEventListener('change', pintaPreco)

  // viu o bloco do preço: etapa 'oferta'; a barra fixa some enquanto ele está à vista
  var observado = false
  function observaPreco() {
    if (observado) return; observado = true
    var bloco = $('preco'), barra = $('barra')
    if (!('IntersectionObserver' in window)) { barra.classList.remove('some'); return }
    barra.classList.remove('some')
    new IntersectionObserver(function (es) { es.forEach(function (x) { barra.classList.toggle('some', x.isIntersecting); if (x.isIntersecting && !$('t-res').hidden) etapa('oferta') }) }, { threshold: .25 }).observe(bloco)
  }

  // ---------- checkout (igual ao da página de vendas) ----------
  var modal = $('modal'), form = $('ck'), erro = $('erro'), enviar = $('enviar'), ultimoFoco = null
  function abrir() { etapa('checkout'); try { if (window.cdvRastro && typeof cdvRastro.checkout === 'function') cdvRastro.checkout(preco()) } catch (_) {} ultimoFoco = document.activeElement; modal.hidden = false; document.body.classList.add('travado'); setTimeout(function () { form.nome.focus() }, 60) }
  function fechar() { modal.hidden = true; document.body.classList.remove('travado'); if (ultimoFoco) ultimoFoco.focus() }
  document.querySelectorAll('[data-abrir]').forEach(function (b) { b.addEventListener('click', abrir) })
  document.querySelectorAll('[data-fechar]').forEach(function (b) { b.addEventListener('click', fechar) })
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) fechar() })

  function so(v) { return (v || '').replace(/\D/g, '') }
  form.whatsapp.addEventListener('input', function () { var d = so(this.value).slice(0, 11)
    this.value = d.length > 6 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, d.length - 4) + '-' + d.slice(-4) : d.length > 2 ? '(' + d.slice(0, 2) + ') ' + d.slice(2) : d })
  form.cpf.addEventListener('input', function () { var d = so(this.value).slice(0, 11)
    this.value = d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2') })
  function cpfOk(c) { c = so(c); if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false
    for (var t = 9; t < 11; t++) { var s = 0; for (var i = 0; i < t; i++) s += +c[i] * (t + 1 - i); var d = (s * 10) % 11 % 10; if (d !== +c[t]) return false }
    return true }
  function emailOk(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) }
  function zapOk(z) { z = so(z); return z.length === 11 && z[2] === '9' && +z.slice(0, 2) >= 11 }
  function mostrarErro(msg, campo) { erro.textContent = msg; erro.hidden = false; if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus() } }
  form.addEventListener('input', function (e) { e.target.removeAttribute('aria-invalid'); erro.hidden = true })
  function origemDoEndereco() { var o = {}, p = new URLSearchParams(location.search)
    ;['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'].forEach(function (k) { if (p.get(k)) o[k] = p.get(k) })
    return o }

  form.addEventListener('submit', function (e) {
    e.preventDefault(); erro.hidden = true
    var nome = form.nome.value.trim(), email = form.email.value.trim(), whatsapp = so(form.whatsapp.value), cpf = so(form.cpf.value)
    if (nome.length < 3) return mostrarErro('Escreve o teu nome.', form.nome)
    if (!emailOk(email)) return mostrarErro('Confere o e-mail: parece que falta alguma coisa.', form.email)
    if (!zapOk(whatsapp)) return mostrarErro('Confere o WhatsApp: precisa do DDD e dos 9 números do celular.', form.whatsapp)
    // CPF é opcional (só pro Pix); se veio, tem que conferir
    if (cpf && !cpfOk(cpf)) return mostrarErro('Esse CPF não confere. Dá uma olhada nos números.', form.cpf)

    try { if (window.cdvRastro && typeof cdvRastro.checkout === 'function') cdvRastro.checkout(preco() + (bump.checked ? BUMP : 0)) } catch (_) {}
    var origem; try { origem = window.cdvRastro ? cdvRastro() : origemDoEndereco() } catch (_) { origem = origemDoEndereco() }
    origem = origem || {}
    origem.caminho = 'quiz'
    origem.quiz = { ramo: resp.ramo || '', clientes: resp.clientes || '', ticket: resp.ticket || '', retorno: resp.retorno || '', contatos: resp.contatos || '', tentou: resp.tentou || '', estimativa: ultimaConta ? ultimaConta.total : 0 }

    enviar.disabled = true; var txt = enviar.textContent; enviar.textContent = 'Preparando o pagamento...'
    fetch('/api/clientesdevolta/pedido', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: nome, email: email, whatsapp: whatsapp, cpf: cpf, bump: bump.checked, origem: origem }) })
      .then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { return { ok: r.ok, j: j } }) })
      .then(function (res) {
        if (res.ok && res.j && res.j.codigo) { location.href = '/clientesdevolta/obrigado.html?c=' + encodeURIComponent(res.j.codigo); return }
        throw new Error((res.j && res.j.erro) || 'Não deu pra criar o pedido agora. Tenta de novo em instantes.')
      })
      .catch(function (err) {
        var m = err && err.message || ''; if (/fetch|network|Failed/i.test(m)) m = 'Sem conexão agora. Confere a internet e tenta de novo.'
        mostrarErro(m); enviar.disabled = false; enviar.textContent = txt
      })
  })

  mostra(0, false)
})()
