// Recado Encantado: o formulário manda os dados; salva o pedido e a foto, cria a cobrança e devolve o link de pagamento.
import { NextRequest, NextResponse, after } from 'next/server'
import { randomBytes } from 'crypto'
import { recadoDb as db } from '@/lib/recado/db'
import { recadoGateway as gateway, cpfValido, ehCobrancaPix } from '@/lib/recado/gateway'
import { recadoConfig as cfg, precoDe, vendavel } from '@/lib/recado/config'
import { enviaEmail, moldura, linkFamilia } from '@/lib/recado/email'
import { avisaDono, nomeProduto, reais } from '@/lib/recado/avisa-dono'
import { enviaMeta, rastroMeta } from '@/lib/recado/capi'
import { ehAcordo, DESAFIOS, vendaAberta } from '@/lib/recado/acordo'

export const maxDuration = 30
const PREFIXO: Record<string, string> = { noel: 'NOEL-', fada: 'FADA-', guardiao: 'NOITE-', coragem: 'CORAGEM-', turbo: 'TURBO-', grandao: 'CHUPETA-' }
const dataOk = (s: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : null
const codigo = (p: string, pac = '') => (ehAcordo(pac) ? 'ACORDO-' : PREFIXO[p] || 'RECADO-') +Array.from(randomBytes(5)).map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')
const limpa = (s: any, n = 120) => String(s || '').replace(/[<>]/g, '').trim().slice(0, n)
// acordo de Natal: os campos obrigatórios de cada desafio (PRODUTO.md, seção 3)
const CAMPOS_ACORDO: Record<string, string[]> = { chupeta: ['apelido_chupeta', 'quando_usa'], dormir: ['como_e_a_noite'], tela: ['tela_preferida', 'tempo_meta'], irmaos: ['nome_irmao'], comer: ['comida_preferida', 'alergia'], estudo: ['ano_escolar', 'tipo_estudo'] }
const QUEM = ['mae', 'pai', 'avo', 'avo_m', 'tia', 'tio', 'madrinha', 'padrinho', 'outro']

export async function POST(req: NextRequest) {
  try {
    const b: any = await req.json()
    // 24/11: só o vídeo avulso do Papai Noel está à venda; qualquer outro pacote (Acordo, Magia Completa, Fada, missões) é recusado aqui
    if (!vendavel(String(b.personagem), String(b.pacote))) return NextResponse.json({ erro: 'esse produto não está mais à venda. O vídeo do Papai Noel continua: recadoencantando.com.br/papai-noel' }, { status: 400 })
    const pac = (cfg.pacotes[b.personagem] || {})[b.pacote]
    if (!pac) return NextResponse.json({ erro: 'pacote inválido' }, { status: 400 })
    const c = b.crianca || {}, ct = b.contato || {}
    if (!limpa(c.nome) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(limpa(ct.email))) return NextResponse.json({ erro: 'faltou o nome ou um e-mail válido' }, { status: 400 })
    // celular é opcional (Guto 10/10: a entrega é na página da família, com o link no e-mail)
    let wa = String(ct.whatsapp || '').replace(/\D/g, ''); if (wa && (wa.length < 10 || wa.length > 13)) return NextResponse.json({ erro: 'celular inválido' }, { status: 400 })
    if (wa && !wa.startsWith('55')) wa = '55' + wa
    const crianca: any = {
      nome: limpa(c.nome, 40), apelido: limpa(c.apelido || c.nome, 40), idade: Math.max(1, Math.min(14, +c.idade || 0)), genero: c.genero === 'menino' ? 'menino' : 'menina', cidade: limpa(c.cidade, 60),
      conquistas: (c.conquistas || []).map((x: any) => limpa(x)).filter(Boolean).slice(0, 4), adora: (c.adora || []).map((x: any) => limpa(x, 60)).filter(Boolean).slice(0, 6),
      pra_melhorar: limpa(c.pra_melhorar), detalhe_magico: limpa(c.detalhe_magico, 200),
    }
    // quem pediu (avó, tia, madrinha...): o personagem conta que foi essa pessoa que mandou o recado
    if (QUEM.includes(c.quem_pede)) { crianca.quem_pede = c.quem_pede; if (!['mae', 'pai'].includes(c.quem_pede) && limpa(c.quem_pede_nome, 40)) crianca.quem_pede_nome = limpa(c.quem_pede_nome, 40) }
    if (b.personagem === 'noel') { crianca.presente_modo = c.presente_modo === 'presente' ? 'presente' : 'surpresa'; crianca.presente = crianca.presente_modo === 'presente' ? limpa(c.presente) : 'surpresa' }
    else if (b.pacote === 'recado') { crianca.dentinho = limpa(c.dentinho); crianca.como_caiu = limpa(c.como_caiu); crianca.deixa_presente = limpa(c.deixa_presente) }
    // missão: o desafio contado pela mãe e as datas (o trabalhador agenda cada vídeo a partir delas)
    let missao: any = null
    // ACORDO DE NATAL (24/10, PRODUTO.md seção 3): o desafio, os campos dele, a recompensa (da família, nunca do Noel) e quem é a família
    let irs: any[] = []
    if (ehAcordo(b.pacote)) {
      if (!vendaAberta(b.pacote)) return NextResponse.json({ erro: b.pacote === 'acordo_completo' ? 'o Acordo Completo foi vendido até 2/12; o Acordo de Natal (4 vídeos) segue até 10/12' : 'as vendas do Acordo de Natal terminaram; o vídeo de Natal continua disponível' }, { status: 400 })
      if (!wa) return NextResponse.json({ erro: 'no Acordo de Natal o celular é obrigatório (é por ele que vão os avisos)' }, { status: 400 })
      const m = b.missao || {}, desafio = String(m.desafio || '')
      if (!DESAFIOS[desafio]) return NextResponse.json({ erro: 'escolhe o desafio do acordo' }, { status: 400 })
      const campos: any = {}
      for (const [k, v] of Object.entries(m.campos || {})) if (/^[a-z_]{2,30}$/.test(k) && limpa(v)) campos[k] = limpa(v, 160)
      const falta = (CAMPOS_ACORDO[desafio] || []).filter(k => !campos[k])
      if (falta.length || !crianca.adora.length || !limpa(m.familia)) return NextResponse.json({ erro: 'faltou preencher um campo obrigatório do desafio' }, { status: 400 })
      const modo = ['texto', 'surpresa', 'nenhuma'].includes(m.recompensa_modo) ? m.recompensa_modo : 'nenhuma'
      missao = { tipo: 'acordo', desafio, desafio_nome: DESAFIOS[desafio], campos, familia: limpa(m.familia, 120), recompensa_modo: modo,
        recompensa: modo === 'texto' ? limpa(m.recompensa, 100) : '', contar_v1: modo !== 'nenhuma' && !!m.contar_v1 }
      if (modo === 'texto' && !missao.recompensa) return NextResponse.json({ erro: 'escreve qual vai ser a recompensa (ou marca surpresa)' }, { status: 400 })
      // irmão no mesmo acordo (+ R$ 47): cada um ganha os seus vídeos, o seu nome, a sua caderneta e o seu diploma (um pedido pra cada, ligado a este)
      irs = (Array.isArray(b.irmaos_dados) ? b.irmaos_dados : []).map((x: any) => ({ nome: limpa(x?.nome, 40), apelido: limpa(x?.apelido || x?.nome, 40), idade: Math.max(1, Math.min(14, +x?.idade || 0)),
        genero: x?.genero === 'menino' ? 'menino' : 'menina', adora: String(x?.adora || '').split(',').map((s: string) => limpa(s, 60)).filter(Boolean).slice(0, 3), foto: x?.foto })).filter((x: any) => x.nome && x.adora.length).slice(0, 3)
      b.irmaos = irs.length
    } else if (pac.etapas) {
      const m = b.missao || {}
      missao = { tipo: b.pacote, desafio: limpa(m.desafio, 200), evento: limpa(m.evento, 40), data: dataOk(m.data), nome_objeto: limpa(m.nome_objeto, 40),
        presente: limpa(m.presente, 80), medo: limpa(m.medo, 160), ajuda: limpa(m.ajuda, 160), recompensa: limpa(m.recompensa, 80) }
      if ((b.pacote === 'coragem' || b.pacote === 'chupeta') && !missao.data) return NextResponse.json({ erro: 'faltou a data' }, { status: 400 })
    }
    const irmaos = 0   // 24/11: sem adicional de irmão; cada criança é um pedido (o vídeo dela, com o nome e a foto dela)
    // o preço sai do servidor pela data de agora (vídeo de Natal: 39,90 até 10/12 23h59, 49,90 depois); a tela não manda preço
    let preco = +((precoDe(b.personagem, b.pacote) ?? pac.preco) + irmaos * (pac.irmao ?? cfg.irmao)).toFixed(2)
    // cupom (Guto 10/10): grátis entra direto na produção, sem pagamento; % dá desconto e segue pro Asaas
    const codCupom = limpa(b.cupom, 30).toUpperCase().replace(/[^A-Z0-9-]/g, '')
    let cupom: any = null
    if (codCupom) {
      ;[cupom] = await db.rpc('recado_usa_cupom', { c: codCupom, prod: `${b.personagem}/${b.pacote}` })
      if (!cupom) return NextResponse.json({ erro: 'esse cupom não vale (já foi usado, venceu ou é de outro produto)' }, { status: 400 })
      if (cupom.tipo === 'pct') preco = Math.max(5, +(preco * (1 - (+cupom.valor || 0) / 100)).toFixed(2))   // o Asaas não cobra menos de R$ 5
    }
    const gratis = cupom?.tipo === 'gratis'
    // a Meta manda {{campaign.name}}/{{ad.name}} codificado duas vezes: decodifica pra bater com o nome na Meta
    const dec = (v: any) => { if (v == null) return v; let x = String(v); for (let i = 0; i < 2 && /%[0-9A-F]{2}|\+/i.test(x); i++) { try { x = decodeURIComponent(x.replace(/\+/g, ' ')) } catch { break } } return x.slice(0, 200) }
    if (b.origem) for (const k of ['utm_campaign', 'utm_content']) if (b.origem[k]) b.origem[k] = dec(b.origem[k])
    // 29/11: o que a Meta precisa pra casar o evento do servidor com a pessoa (fbp/fbc do navegador, ip e navegador); vai limpo em origem.meta
    const { fbp: _fbp, fbc: _fbc, ic_id: _ic, url: _url, meta: _m, ...orig } = b.origem || {}
    const origem: any = { ...orig, meta: rastroMeta(req, b.origem || {}), ...(cupom ? { cupom: cupom.codigo } : {}), ...(gratis ? { cortesia: true } : {}) }
    const p: any = { codigo: codigo(b.personagem, b.pacote), personagem: b.personagem, pacote: b.pacote, preco: gratis ? 0 : preco, crianca, missao, contato: { responsavel: limpa(ct.responsavel, 60), whatsapp: wa, email: limpa(ct.email, 120) }, origem, visitante: limpa(b.origem?.visitante, 40) || null }
    if (gratis) { p.status = 'pago'; p.pago_em = new Date().toISOString(); p.forma_pagamento = 'cupom' }
    if (b.foto && /^data:image\/(jpeg|png|webp);base64,/.test(b.foto)) {
      const buf = Buffer.from(b.foto.split(',')[1], 'base64'); if (buf.length > 4e6) return NextResponse.json({ erro: 'foto muito grande' }, { status: 400 })
      p.foto_path = await db.sobe(`${p.codigo}/foto.jpg`, buf, 'image/jpeg')
    }
    // aviso no celular do Guto (pedido de teste não avisa)
    const avisa = (titulo: string, extra: string) => origem.teste ? null : avisaDono(titulo, `${nomeProduto(b.personagem, b.pacote)} · ${crianca.nome}, ${crianca.idade} anos\n${extra}\nCampanha: ${origem.utm_campaign || '(direto/orgânico)'}\nPedido ${p.codigo}`, gratis ? 'gift' : 'memo').catch(() => null)
    let salvo: any
    try { salvo = await db.insere('pedidos', p) } catch (e) { if (cupom) await db.rpc('recado_devolve_cupom', { c: cupom.codigo }).catch(() => {}); throw e }
    await db.evento(salvo.id, 'criado', { pacote: pac.nome, preco: p.preco, cupom: cupom?.codigo })
    // acordo com irmão: um pedido por criança, sem preço (o valor está no pedido principal), pago junto com ele (api/recado/pagamento)
    if (irs.length) {
      const ligados: any[] = []
      for (const x of irs) {
        const campos = { ...missao.campos }; if (missao.desafio === 'irmaos') campos.nome_irmao = crianca.apelido || crianca.nome
        const f: any = { codigo: codigo(b.personagem, b.pacote), personagem: b.personagem, pacote: b.pacote, preco: 0, missao: { ...missao, campos },
          crianca: { nome: x.nome, apelido: x.apelido, idade: x.idade, genero: x.genero, adora: x.adora, detalhe_magico: '', irmao_de: crianca.nome },
          contato: p.contato, origem: { ...origem, irmao_de: p.codigo }, visitante: p.visitante }
        if (gratis) { f.status = 'pago'; f.pago_em = p.pago_em; f.forma_pagamento = 'cupom' }
        if (x.foto && /^data:image\/(jpeg|png|webp);base64,/.test(x.foto)) { const buf = Buffer.from(x.foto.split(',')[1], 'base64'); if (buf.length <= 4e6) f.foto_path = await db.sobe(`${f.codigo}/foto.jpg`, buf, 'image/jpeg') }
        const s = await db.insere('pedidos', f); await db.evento(s.id, 'criado', { irmao_de: p.codigo }); ligados.push({ nome: x.nome, codigo: f.codigo })
      }
      await db.atualiza('pedidos', `id=eq.${salvo.id}`, { crianca: { ...crianca, irmaos: ligados } })
    }
    if (gratis) {
      // cortesia: sem cobrança. O trabalhador pega na fila como qualquer pedido pago.
      const em = await enviaEmail(p.contato.email, `Teu recado de presente está a caminho (${crianca.nome})`,
        moldura('Presente confirmado!', `A gente já começou a preparar tudo pra ${crianca.nome}. Na página da família tu acompanha o andamento, e é lá que o vídeo aparece.`, 'Abrir a página da família', linkFamilia(p.codigo)))
      await db.evento(salvo.id, 'email_pedido', em).catch(() => {})
      await avisa('🎁 Pedido com cupom (cortesia)', `Cupom ${cupom.codigo}: já entrou na produção`)
      return NextResponse.json({ codigo: p.codigo, gratis: true })
    }
    // 29/11: o CPF de quem paga só vai pro Asaas (cobrança Pix na nossa página); não fica guardado no pedido
    const cpf = cpfValido(ct.cpf) ? String(ct.cpf).replace(/\D/g, '') : undefined
    const cob = await gateway.cria({ ...p, cpf, descricao: `${cfg.marca}: ${pac.nome} (${crianca.nome})` })
    await db.atualiza('pedidos', `id=eq.${salvo.id}`, { gateway: gateway.nome(), gateway_id: cob.gateway_id, checkout_url: cob.checkout_url })
    await db.evento(salvo.id, 'cobranca', { gateway: gateway.nome(), pix: ehCobrancaPix(cob.gateway_id) })
    // e-mail com o link da página da família (é lá que tudo chega); se falhar, o pedido segue
    const em = await enviaEmail(p.contato.email, `Teu pedido do Recado Encantado (${crianca.nome})`,
      moldura('Recebemos o pedido!', `Assim que o pagamento confirmar, a gente começa a preparar tudo pra ${crianca.nome}. Na página da família tu acompanha o andamento, paga se ainda não pagou, e é lá que o vídeo aparece.`, 'Abrir a página da família', linkFamilia(p.codigo)))
    await db.evento(salvo.id, 'email_pedido', em).catch(() => {})
    // 29/11: checkout e cobrança gerada vão pra Meta pelo servidor DEPOIS da resposta (nunca atrasa nem quebra o pedido)
    const pm = { id: salvo.id, codigo: p.codigo, personagem: p.personagem, pacote: p.pacote, preco: p.preco, contato: p.contato, origem }
    after(async () => { await enviaMeta('InitiateCheckout', pm); await enviaMeta('AddPaymentInfo', pm) })
    await avisa('📝 Novo pedido', `${reais(p.preco)} · foi pro pagamento${cupom ? ' (cupom ' + cupom.codigo + ')' : ''}`)
    return NextResponse.json({ codigo: p.codigo, checkout_url: cob.checkout_url, pix: cob.pix || null })
  } catch (e: any) {
    console.error('recado/pedido', e)
    return NextResponse.json({ erro: 'não deu pra criar o pedido agora, tenta de novo em instantes' }, { status: 500 })
  }
}
