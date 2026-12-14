// Raio-X do Negócio com a Maia (14/12/2026): produto digital da escola, R$ 90, Brasil inteiro.
// 14/12 (Guto): R$ 90, não R$ 50. Regra dele: só valores fechados (90, 300), nunca terminados em 7 (97, 297).
// A pessoa vê a prévia grátis (Google dela + 3 concorrentes), paga, e o motor (lib/raiox) gera o relatório em 2 a 4 minutos.
// Especificação: Clientes\Escola\Raio-X do negocio 14-12\ESPEC.md. Mexer aqui muda o preço cobrado (o servidor calcula; a página não manda preço).
export const rxConfig = {
  marca: 'Raio-X do Negócio',
  preco: 90,
  prefixo: 'RX-',
  // endereço público das páginas (obrigado, relatório, e-mail, disparo da geração)
  urlSite: (process.env.RX_URL_SITE || process.env.CDV_URL_SITE || 'https://www.carreiranodigital.com').replace(/\/$/, ''),
  // chat com a Maia: 60 mensagens, por 30 dias a partir do primeiro relatório pronto
  limiteMensagens: 60,
  avisoMensagens: 50,
  diasChat: 30,
  // refazer o raio-x: libera no 30º dia, 1 vez
  diasRefazer: 30,
  modelo: process.env.RX_MODELO || 'claude-opus-5-5',
  // geração: desiste no 3º erro (a função do banco também confere)
  maxTentativas: 3,
}

export const DIA = 86400e3
export const linkRelatorio = (token: string) => `${rxConfig.urlSite}/raiox/r?t=${encodeURIComponent(token)}`
export const linkObrigado = (codigo: string) => `${rxConfig.urlSite}/raiox/obrigado.html?c=${encodeURIComponent(codigo)}`
export const reais = (v: number) => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',')
export const limpaCodigo = (s: unknown) => String(s || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30)
export const limpaToken = (s: unknown) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)
export const limpa = (s: unknown, n = 200) => String(s ?? '').replace(/[<>]/g, '').replace(/\s+$/g, '').trim().slice(0, n)

// ramos da lista curta da página (o motor recebe o texto; "outro" vem escrito pela pessoa)
export const RAMOS = ['Restaurante', 'Lanchonete', 'Pizzaria', 'Padaria', 'Confeitaria', 'Salão de beleza', 'Barbearia', 'Estética', 'Clínica odontológica',
  'Academia', 'Pet shop', 'Clínica veterinária', 'Loja de roupas', 'Ótica', 'Oficina mecânica', 'Imobiliária', 'Farmácia', 'Mercado']
