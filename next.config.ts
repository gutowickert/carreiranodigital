import type { NextConfig } from "next";

// 15/10: o Feed al Día (espanhol, os 3 nichos num site só; primeiro se chamou No Feed). As chaves internas antigas viram as pastas novas.
// O domínio: feedaldia.com (o mesmo DOMINIO_FEEDALDIA de lib/oito/config.ts), ou OITO_DOMINIO_FEEDALDIA / OITO_DOMINIO_NOFEED na Vercel (sem www).
const ES_PASTAS: [string, string][] = [['divino', 'salon'], ['sabroso', 'restaurante'], ['peludo', 'mascotas']]
const ES_DOMINIOS = [...new Set([process.env.OITO_DOMINIO_FEEDALDIA, process.env.OITO_DOMINIO_NOFEED, 'feedaldia.com'].filter(Boolean).map(d => String(d).replace(/^www\./, '')))]

const nextConfig: NextConfig = {
  // 03/11 (Maia): pasta de build separada pra rodar dois servidores de teste na mesma cópia (só em teste)
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  output: 'standalone',
  // 28/11 (lib/maia/stories.ts): a fonte dos stories é lida do disco no servidor; sem isto ela não vai junto pra Vercel
  outputFileTracingIncludes: { '/api/maia/**': ['./lib/maia/fontes/**'], '/api/maia/rotina': ['./lib/maia/fontes/**'] },
  // Recado aberto pelo endereço da Vercel (ex.: painel em carreiranodigital.vercel.app) vai pro domínio do Recado,
  // pra família nunca ver o endereço da Vercel (Guto 10/10). Só páginas: a API fica onde está (webhook do Asaas).
  // 24/11: só o endereço de produção (carreiranodigital.vercel.app); as prévias de branch (carreiranodigital-git-...) abrem a página nova pra aprovar.
  async redirects() {
    // 15/10: as páginas antigas do espanhol (Feed Divino, Sabroso, Peludo) levam pras do Feed al Día, com o ?c= do cliente junto.
    // Só as páginas: as imagens de exemplo continuam em /oito/<chave>/exemplos/ (as páginas novas usam de lá).
    // E tudo do /oito/nofeed (o primeiro nome, que ficou no ar umas horas) vai pro /oito/feedaldia, no mesmo caminho.
    const espanholAntigo = [
      ...ES_PASTAS.flatMap(([m, pasta]) => [
        { source: `/oito/${m}`, destination: `/oito/feedaldia/${pasta}/`, permanent: false },
        { source: `/oito/${m}/`, destination: `/oito/feedaldia/${pasta}/`, permanent: false },
        { source: `/oito/${m}/index.html`, destination: `/oito/feedaldia/${pasta}/`, permanent: false },
        { source: `/oito/${m}/:p(comecar|teste|conta|termos|guia).html`, destination: `/oito/feedaldia/${pasta}/:p.html`, permanent: false },
      ]),
      { source: '/oito/nofeed', destination: '/oito/feedaldia/', permanent: false },
      { source: '/oito/nofeed/:path*', destination: '/oito/feedaldia/:path*', permanent: false },
    ]
    // 20/10: o carreiranodigital.com sai da HostGator (WordPress) e vem pra cá. As páginas antigas do WordPress
    // (cursos que não existem mais) levam pra home; a antiga /deu-venda leva pra página nova. A página velha /deu-venda.html também.
    const cnd = [{ type: 'host' as const, value: '(www\\.)?carreiranodigital\\.com' }]
    const wpAntigo = ['pagina-inicial', 'atendimento-com-ia', 'gestor-de-trafego', 'sites', 'videomaker-mobile', 'influencer-local', 'transmissao-ao-vivo', 'designer-digital', 'social-media', 'merilin', 'ianapratica', 'funildigital', 'black-carreira-no-digital', 'mentoriainfo', 'marketingdigital', 'aovivo', 'sitesonline', 'avulsos', 'hello-world']
    const escola = [
      { source: `/:p(${wpAntigo.join('|')})`, has: cnd, destination: '/', permanent: false },
      { source: '/deu-venda', destination: '/deuvenda', permanent: false },
      { source: '/deu-venda.html', destination: '/deuvenda', permanent: false },
      // 03/12 (Guto): link curto pro WhatsApp da Maia (51 99376-7137, funil do Nando), com a mesma mensagem inicial dos anúncios
      { source: '/falecomamaia', destination: 'https://wa.me/5551993767137?text=' + encodeURIComponent('Oi! Vi o anúncio da Maia e quero ver como ela funcionaria na minha empresa.'), permanent: false },
    ]
    // 24/11 (Guto: "apenas vídeo avulso"): toda página antiga de venda do Recado (Acordo, Natal com pacotes, Fada, missões, vitrine)
    // leva pra página do vídeo do Papai Noel, com a campanha (?utm) junto. A página da família (obrigado.html), o painel e as APIs
    // continuam iguais: quem já comprou segue recebendo.
    const recadoHost = [{ type: 'host' as const, value: '(www\\.)?recadoencant(ado|ando)\\.com\\.br' }]
    const recadoVelhas = 'natal|acordo|fada|index|missao|missao-chupeta|missao-coragem|missao-dormir|natal-avulso-antes'
    const recadoSaiu = [
      { source: `/recado/:p(${recadoVelhas}).html`, destination: '/recado/papai-noel.html', permanent: false },
      { source: '/:p(natal|acordo|fada|todos|produtos|missao|missao-chupeta|missao-coragem|missao-dormir|natal-avulso-antes)', has: recadoHost, destination: '/papai-noel', permanent: false },
      { source: '/:p(natal|acordo|todos|produtos)/', has: recadoHost, destination: '/papai-noel', permanent: false },
      { source: `/:p(${recadoVelhas}).html`, has: recadoHost, destination: '/papai-noel', permanent: false },
    ]
    return [{ source: '/recado/:path*', has: [{ type: 'host' as const, value: 'carreiranodigital\\.vercel\\.app' }], destination: 'https://recadoencantando.com.br/recado/:path*', permanent: false }, ...recadoSaiu, ...espanholAntigo, ...escola]
  },
  // 03/12 (Guto): no Google, "carreira no digital" mostrava o endereço técnico do sistema (carreiranodigital.vercel.app).
  // Esse endereço não pode redirecionar (webhooks, painéis, login do Instagram e crons usam ele), então só pede pros buscadores
  // não indexarem nada que venha por ele. O site oficial (carreiranodigital.com) continua indexado normal.
  async headers() {
    return [{ source: '/:path*', has: [{ type: 'host' as const, value: '.*\\.vercel\\.app' }], headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }]
  },
  // o link que o cliente recebe e /conversa/<codigo> (mais claro que /call); a pagina e a mesma
  async rewrites() {
    // Recado Encantado (frente da escola): quem entra por recadoencantado.com.br vê as páginas de public/recado; a API fica em /api/recado
    // o nosso é recadoencantando.com.br (registrado em 09/10). O recadoencantado.com.br é de outra pessoa (registrado em 15/10) e não aponta pra cá
    const recado = [{ type: 'host' as const, value: '(www\\.)?recadoencant(ado|ando)\\.com\\.br' }]
    // Oito Posts (12/10): três marcas, cada uma no seu domínio, todas servidas de public/oito/<marca>; a API fica em /api/oito
    // 15/10: os domínios das três em espanhol (feeddivino/feedsabroso/feedpeludo) saíram: o espanhol agora é o Feed al Día (logo abaixo)
    const oito = [['salao', 'salaonofeed.com.br'], ['prato', 'pratonofeed.com.br'], ['pata', 'patanofeed.com.br']].flatMap(([m, d]) => {
      const h = [{ type: 'host' as const, value: `(www\\.)?${d.replace(/\./g, '\\.')}` }]
      return [
        { source: '/', has: h, destination: `/oito/${m}/index.html` },
        { source: '/:path((?!api/|_next/|oito/).+)', has: h, destination: `/oito/${m}/:path` },
      ]
    })
    // o Feed al Día no domínio próprio: / é a home; /salon/, /restaurante/ e /mascotas/ são as páginas de cada nicho
    const feedaldia = ES_DOMINIOS.flatMap(d => {
      const h = [{ type: 'host' as const, value: `(www\\.)?${d.replace(/\./g, '\\.')}` }]
      return [
        { source: '/', has: h, destination: '/oito/feedaldia/index.html' },
        { source: '/:n(salon|restaurante|mascotas)', has: h, destination: '/oito/feedaldia/:n/index.html' },
        { source: '/:n(salon|restaurante|mascotas)/', has: h, destination: '/oito/feedaldia/:n/index.html' },
        { source: '/:path((?!api/|_next/|oito/).+)', has: h, destination: '/oito/feedaldia/:path' },
      ]
    })
    return {
      beforeFiles: [
        // 25/10 (Guto): até o Natal a página principal é o Natal; a vitrine com todos os produtos fica em /todos
        // 24/11 (Guto): o produto do Natal agora é o vídeo avulso. A página inicial e /papai-noel abrem a página dele;
        // o Acordo continua em /natal (os anúncios antigos apontam pra lá) até 10/12, e depois a /natal manda pra /papai-noel
        { source: '/', has: recado, destination: '/recado/papai-noel.html' },
        { source: '/:p(papai-noel|video)', has: recado, destination: '/recado/papai-noel.html' },
        { source: '/:p(papai-noel|video)/', has: recado, destination: '/recado/papai-noel.html' },
        { source: '/:p(todos|produtos)', has: recado, destination: '/recado/index.html' },
        // Acordo de Natal (24/10): os anúncios apontam pra recadoencantado.com.br/natal (e /acordo, nos textos antigos): a página de venda
        { source: '/:p(natal|acordo)', has: recado, destination: '/recado/natal.html' },
        { source: '/:p(natal|acordo)/', has: recado, destination: '/recado/natal.html' },
        { source: '/:path((?!api/|_next/|recado/).+)', has: recado, destination: '/recado/:path' },
        ...oito,
        ...feedaldia,
        // pelo endereço da Vercel: /oito/salao abre a página de venda da marca
        { source: '/oito/:m(salao|prato|pata)', destination: '/oito/:m/index.html' },
        { source: '/oito/:m(salao|prato|pata)/', destination: '/oito/:m/index.html' },
        // o Feed al Día pela Vercel: /oito/feedaldia (home) e /oito/feedaldia/salon (a página do nicho)
        { source: '/oito/feedaldia', destination: '/oito/feedaldia/index.html' },
        { source: '/oito/feedaldia/', destination: '/oito/feedaldia/index.html' },
        { source: '/oito/feedaldia/:n(salon|restaurante|mascotas)', destination: '/oito/feedaldia/:n/index.html' },
        { source: '/oito/feedaldia/:n(salon|restaurante|mascotas)/', destination: '/oito/feedaldia/:n/index.html' },
        { source: '/oito/painel', destination: '/oito/painel/index.html' },
        { source: '/oito/painel/', destination: '/oito/painel/index.html' },
        { source: '/oito/acessos', destination: '/oito/acessos/index.html' },
        { source: '/oito/acessos/', destination: '/oito/acessos/index.html' },
        // 20/10: os sites da escola. carreiranodigital.com abre o site institucional (public/novo-site);
        // os endereços curtos valem no domínio e na Vercel. /imersaodeuvenda é a página geral (as duas cidades, a do site); /portoalegre e /lajeado são as dos anúncios.
        { source: '/', has: [{ type: 'host' as const, value: '(www\\.)?carreiranodigital\\.com' }], destination: '/novo-site/index.html' },
        { source: '/imersaodeuvenda', destination: '/imersao/index.html' },
        { source: '/imersaodeuvenda/:c(portoalegre|porto-alegre)', destination: '/imersao/porto-alegre.html' },
        { source: '/imersaodeuvenda/lajeado', destination: '/imersao/lajeado.html' },
        { source: '/deuvenda', destination: '/imersao/deu-venda.html' },
        // 12/12: Clientes de Volta (produto digital de R$ 97, public/clientesdevolta)
        { source: '/clientesdevolta', destination: '/clientesdevolta/index.html' },
        { source: '/clientesdevolta/', destination: '/clientesdevolta/index.html' },
        { source: '/clientesdevolta/painel', destination: '/clientesdevolta/painel/index.html' },
        { source: '/clientesdevolta/painel/', destination: '/clientesdevolta/painel/index.html' },
        { source: '/clientesdevolta/quiz', destination: '/clientesdevolta/quiz/index.html' },
        { source: '/clientesdevolta/quiz/', destination: '/clientesdevolta/quiz/index.html' },
        // 13/12: Datas que vendem (produto digital de R$ 90 por data, public/datas)
        { source: '/datas', destination: '/datas/index.html' },
        { source: '/datas/', destination: '/datas/index.html' },
        // 13/12: Mais estrelas no Google (produto digital de R$ 130, public/estrelas): página de vendas, pagamento e área do aluno
        { source: '/estrelas', destination: '/estrelas/index.html' },
        { source: '/estrelas/', destination: '/estrelas/index.html' },
        { source: '/estrelas/obrigado', destination: '/estrelas/obrigado.html' },
        { source: '/estrelas/app', destination: '/estrelas/app.html' },
        // 14/12: Raio-X do Negócio com a Maia (produto digital de R$ 90, public/raiox): página de vendas, obrigado e relatório (/raiox/r?t=TOKEN)
        { source: '/raiox', destination: '/raiox/index.html' },
        { source: '/raiox/', destination: '/raiox/index.html' },
        { source: '/raiox/obrigado', destination: '/raiox/obrigado.html' },
        { source: '/raiox/r', destination: '/raiox/r.html' },
        { source: '/teunegocioos', destination: '/teunegocio-os/index.html' },
        // 03/11: o painel de operação da Maia (equipe da escola, com senha)
        { source: '/maia/operacao', destination: '/maia/operacao/index.html' },
        { source: '/maia/conectar', destination: '/maia/conectar/index.html' },
        // 07/11: o painel do dono (abre pelo link mágico que a Maia manda no WhatsApp)
        { source: '/maia/painel', destination: '/maia/painel/index.html' },
        // 13/11: o relatório do mês do dono (abre pelo link que vai no WhatsApp; lib/maia/relatorios.ts)
        { source: '/maia/relatorio', destination: '/maia/relatorio/index.html' },
        // 18/11: as páginas de venda da Maia por nicho (venda online, Brasil todo). Os botões vão pelo /wa com a mensagem do nicho
        // 06/12: + lotericas (o botão vai direto pro WhatsApp da Maia com #LOTERICA, o funil lotérica da vendedora); /maia/loterica também
        { source: '/maia/:n(oficinas|serralheria|estetica-automotiva|lotericas)', destination: '/maia/nichos/:n/index.html' },
        { source: '/maia/:n(oficinas|serralheria|estetica-automotiva|lotericas)/', destination: '/maia/nichos/:n/index.html' },
        // 07/12: material de implantação da Maia pra lotérica (o Rick manda depois da chamada)
        { source: '/maia/lotericas/implantacao', destination: '/maia/nichos/lotericas/implantacao/index.html' },
        { source: '/maia/lotericas/implantacao/', destination: '/maia/nichos/lotericas/implantacao/index.html' },
        { source: '/maia/loterica', destination: '/maia/nichos/lotericas/index.html' },
        { source: '/maia/oficina', destination: '/maia/nichos/oficinas/index.html' },
        { source: '/maia/estetica', destination: '/maia/nichos/estetica-automotiva/index.html' },
        // 21/10: curso Vídeo com IA (porta de entrada, R$ 497), prévia
        { source: '/videocomia', destination: '/imersao/video-com-ia.html' },
        // 17/11: a Black do Deu Venda individual (até 29/11), página de venda própria
        { source: '/black', destination: '/black/index.html' },
        { source: '/black/', destination: '/black/index.html' },
        // 16/10: o Rastro (o rastreador próprio, no lugar da Utmify), com senha própria
        { source: '/rastro', destination: '/rastro/index.html' },
        { source: '/rastro/', destination: '/rastro/index.html' },
      ],
      afterFiles: [{ source: '/conversa/:codigo', destination: '/call/:codigo' }],
      fallback: [],
    }
  },
};

export default nextConfig;
