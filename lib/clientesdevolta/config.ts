// Clientes de Volta (12/12/2026): produto digital de R$ 97 da escola. A Maia ensina o dono de negócio local, passo a passo,
// a trazer de volta pelo WhatsApp os clientes que já compraram e sumiram. Order bump de R$ 27: "Atendimento pronto no WhatsApp".
// Mexer aqui muda o preço cobrado (o servidor calcula; a página não manda preço).
export const cdvConfig = {
  marca: 'Clientes de Volta',
  preco: 97,
  bump: { nome: 'Atendimento pronto no WhatsApp', preco: 27 },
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
