// Clientes de Volta (12/12/2026): produto digital da escola (R$ 270; lançamento R$ 135 até 21/12). A Maia ensina o dono de negócio local, passo a passo,
// a trazer de volta pelo WhatsApp os clientes que já compraram e sumiram. Order bump de R$ 25: "Atendimento pronto no WhatsApp".
// Mexer aqui muda o preço cobrado (o servidor calcula; a página não manda preço).
export const cdvConfig = {
  marca: 'Clientes de Volta',
  // 14/12 (Guto): preço cheio R$ 270; lançamento com 50% (R$ 135) até domingo 21/12 23h59 (Brasília). Depois sobe sozinho.
  precoCheio: 270,
  precoLancamento: 135,
  fimLancamento: '2026-12-21T23:59:59-03:00',
  get preco() { return Date.now() <= Date.parse(this.fimLancamento) ? this.precoLancamento : this.precoCheio },
  bump: { nome: 'Atendimento pronto no WhatsApp', preco: 25 },
  prefixo: 'VOLTA-',
  // endereço público das páginas (obrigado, área do aluno, volta do Asaas)
  urlSite: (process.env.CDV_URL_SITE || 'https://www.carreiranodigital.com').replace(/\/$/, ''),
  // IA da área do aluno: limite de mensagens por aluno (aviso educado a partir do "aviso")
  limiteMensagens: 150,   // 13/12 (Guto): era 300; 150 sobra pros 6 passos e segura o custo da IA (pior caso ~R$ 25-30 por aluno)
  avisoMensagens: 130,
  modelo: process.env.CDV_MODELO || 'claude-opus-5-5',
  // ferramenta Lista e envio: no máximo 40 contatos por dia (o WhatsApp bloqueia número que manda demais de uma vez)
  ondaPorDia: 40,
}

export const precoPedido = (bump: boolean) => +(cdvConfig.preco + (bump ? cdvConfig.bump.preco : 0)).toFixed(2)
export const linkAcesso = (token: string) => `${cdvConfig.urlSite}/clientesdevolta/app.html?t=${encodeURIComponent(token)}`
export const linkObrigado = (codigo: string) => `${cdvConfig.urlSite}/clientesdevolta/obrigado.html?c=${encodeURIComponent(codigo)}`
export const reais = (v: number) => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',')
export const limpaCodigo = (s: unknown) => String(s || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30)
export const limpaToken = (s: unknown) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)
