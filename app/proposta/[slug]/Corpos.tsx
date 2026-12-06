// O MIOLO DA PROPOSTA, UM POR PRODUTO.
//
// A capa e as objeções a IA escreve pra cada cliente. Estas três folhas — o que é, como funciona e
// o investimento — são fixas e descrevem o PRODUTO. Até aqui existia só uma versão, a do Deu Venda,
// escrita direto na página.
//
// ⚠️ POR QUE ISTO VIROU ARQUIVO. Com um corpo só, vender outro produto significava trocar o nome e
// o preço e mandar um documento que se contradiz: a capa dizia "Anúncios para Negócios Locais" e o
// texto descrevia a implantação individual. Aconteceu de verdade — o Rick montou uma proposta de
// Deu Venda com o preço de R$ 797, que é o da turma de anúncios, pro Patrick, que tinha pedido as
// duas coisas separadas.
//
// Corpos hoje: Deu Venda (individual), Anúncios para Negócios Locais e Imersão Deu Venda (turma, 08/10/2026).
//
// PRA INCLUIR UM PRODUTO NOVO: escreve o corpo dele aqui e registra o nome em lib/proposta-produtos.
// A lista de lá não faz a proposta existir — ela só impede de oferecer uma que ainda não foi escrita.

import type { TurmaResumo } from '@/lib/turma-da-proposta'
import { datasDaTurma, maisDias } from '@/lib/turma-da-proposta'
import { ehServicoMensal, ehMaia } from '@/lib/proposta-produtos'

type Props = {
  cliente: string
  produtoNome: string | null
  vista: string | null
  parcela: string | null
  parcelas: number | null
  turma?: TurmaResumo | null
  // serviço mensal: a condição além da mensalidade (ex.: "+ 10% de cada assinatura nova")
  condicao?: string | null
}

/**
 * O BOTÃO DE ACEITAR, DESLIGADO — o que a prévia mostra no lugar do de verdade.
 *
 * ⚠️ ANTES EU SUMIA COM ELE e deixava uma frase pequena em itálico explicando. O Nando procurou o
 * botão duas vezes e não achou; da segunda achou que ele tinha sido apagado do sistema. Esconder
 * uma coisa e explicar em letra miúda não é explicar — quem está conferindo a proposta quer ver a
 * proposta INTEIRA, do jeito que o cliente vai ver, e "não dá pra clicar" é diferente de "não
 * existe".
 */
export function AceiteDaPrevia() {
  return (
    <div>
      <button className="aceite-botao" disabled style={{ opacity: .45, cursor: 'not-allowed' }}>
        Li e aceito esta proposta
      </button>
      <p className="corpo" style={{ fontSize: 12.5, color: 'var(--tinta-fraca)', marginTop: 8 }}>
        Na prévia o botão fica desligado — pra ninguém aceitar no lugar do cliente. No link que tu
        manda pra ele, funciona normalmente.
      </p>
    </div>
  )
}

const semAcento = (nome: string | null) => (nome || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const ehANL = (nome: string | null) => semAcento(nome).includes('anuncios para negocios locais')
// ⚠️ A IMERSÃO VEM ANTES DO DEU VENDA EM TODA ESCOLHA: "Imersão Deu Venda" contém "Deu Venda", e o
// corpo do individual (implantação, 3 meses, 5 encontros) numa proposta de turma é o mesmo erro do
// Patrick ao contrário (08/10/2026)
const ehImersaoDV = (nome: string | null) => semAcento(nome).includes('imersao deu venda')
// serviço mensal sem o Sistema CND: a estratégia, o tráfego e o software que o cliente já tem
const ehEstrategiaSoftware = (nome: string | null) => semAcento(nome).includes('trafego e software')
// a Loja Inteligente (06/12/2026): teunegócio OS + estoque e compras + tráfego, pra loja com estoque
const ehLojaInteligente = (nome: string | null) => semAcento(nome).includes('loja inteligente')

/** Escolhe o corpo pelo nome do produto. Sem correspondência, cai no Deu Venda, que é o padrão da casa. */
export function CorpoDoProduto(p: Props) {
  if (ehMaia(p.produtoNome)) return <CorpoMaia {...p} />
  if (ehLojaInteligente(p.produtoNome)) return <CorpoLojaInteligente {...p} />
  if (ehEstrategiaSoftware(p.produtoNome)) return <CorpoEstrategiaSoftware {...p} />
  if (ehServicoMensal(p.produtoNome)) return <CorpoSistemaCND {...p} />
  if (ehImersaoDV(p.produtoNome)) return <CorpoImersaoDV {...p} />
  return ehANL(p.produtoNome) ? <CorpoANL {...p} /> : <CorpoDeuVenda {...p} />
}

/**
 * OS NÚMEROS DA CAPA.
 *
 * ⚠️ ESTAVAM CRAVADOS NO DEU VENDA — "2 encontros de implantação", "3 meses acompanhado" — na
 * folha de rosto, que é a primeira coisa que o cliente lê. A proposta da turma de 3 dias abria
 * prometendo implantação e acompanhamento mensal, e só se contradizia na página seguinte.
 */
export function NumerosDaCapa({ produtoNome, vista, parcela, parcelas }: { produtoNome: string | null; vista: string | null; parcela?: string | null; parcelas?: number | null }) {
  // a Maia: o que vem por mês, o valor e sem fidelidade
  if (ehMaia(produtoNome)) {
    const nums = [['12 + 12', 'Anúncios e posts por mês'], ['24 h', 'Atendimento no WhatsApp'], ...(vista ? [[vista, 'Por mês']] : []), ['Mês a mês', 'Sem fidelidade']]
    return <div className="numeros">{nums.map(([n, r]) => <div className="num" key={r}><b>{n}</b><span>{r}</span></div>)}</div>
  }
  // serviço mensal: prazo, valor por mês e implantação — nada de "à vista" nem "pagamento único"
  if (ehServicoMensal(produtoNome)) {
    const nums = [
      ...(parcelas ? [[`${parcelas} meses`, 'De trabalho']] : [['Mês a mês', 'Sem fidelidade']]),
      ...(vista ? [[vista, 'Por mês']] : []),
      [parcela || 'Isenta', 'A implantação'],
    ]
    return <div className="numeros">{nums.map(([n, r]) => <div className="num" key={r}><b>{n}</b><span>{r}</span></div>)}</div>
  }
  const nums = ehImersaoDV(produtoNome)
    ? [['3', 'Encontros presenciais'], ['1', 'Encontro de resultado'], ['1', 'Pagamento único']]
    : ehANL(produtoNome)
    ? [['3', 'Dias presenciais'], ['1', 'Campanha no ar'], ['1', 'Pagamento único']]
    : [['2', 'Encontros de implantação'], ['3', 'Meses acompanhado'], ['1', 'Pagamento único']]
  return (
    <div className="numeros">
      {nums.map(([n, r]) => <div className="num" key={r}><b>{n}</b><span>{r}</span></div>)}
      {vista && <div className="num"><b style={{ color: 'var(--accent-claro)' }}>{vista}</b><span>À vista</span></div>}
    </div>
  )
}

/**
 * A LINHA MIÚDA DO ACEITE — é o que a pessoa confirma estar aceitando.
 *
 * ⚠️ TAMBÉM ERA SÓ DO DEU VENDA: prometia "3 meses de estratégia acompanhada" e "a máquina fica
 * com a contratante ao final" em qualquer proposta. Numa turma de 3 dias isso não é um texto
 * desatualizado, é um compromisso que a escola não assumiu — e fica registrado com o aceite.
 */
export function LinhaDoAceite({ produtoNome, vista, parcela, parcelas, turma, condicao }: Omit<Props, 'cliente'>) {
  if (ehMaia(produtoNome)) {
    return (
      <>
        {produtoNome || 'Maia'}{vista ? ` · ${vista} por mês` : ''}{` · 1º mês ${parcela ? `de ${parcela}` : 'pelo mesmo valor'}, já com a implantação`}
        {parcelas ? ` · prazo de ${parcelas} meses` : ' · mês a mês, sem fidelidade e sem multa'}{condicao ? ` · ${condicao}` : ''}
        {' '}· a Maia faz a estratégia, 12 anúncios (6 vídeos e 6 imagens) e 12 posts por mês, a gestão dos anúncios no Facebook e
        no Instagram com um especialista aprovando, o atendimento no WhatsApp da empresa 24 horas (até 1.000 conversas por mês) e a
        análise dos números · verba dos anúncios e taxa do WhatsApp pagas direto pra Meta, no cartão da contratante · a conta de
        anúncio, o WhatsApp e a página ficam no nome dela · a Carreira no Digital não garante volume de vendas.
      </>
    )
  }
  if (ehLojaInteligente(produtoNome)) {
    return (
      <>
        {produtoNome}{vista ? ` · ${vista} por mês` : ''}{parcelas ? ` por ${parcelas} meses` : ' · mês a mês, sem fidelidade'}
        {` · implantação ${parcela ? `de ${parcela}` : 'isenta'}`}{condicao ? ` · parte variável: ${condicao}` : ''}
        {' '}· o teunegócio OS ligado no sistema da loja só pra leitura, o atendimento no WhatsApp com IA, estoque e compras com o
        pedido sugerido, a gestão dos anúncios, o cartão do dono e a reunião mensal · verba de anúncio e taxa do WhatsApp pagas
        direto pra Meta, no cartão da contratante · quem decide as compras é a contratante · a Carreira no Digital não garante volume de vendas.
      </>
    )
  }
  if (ehEstrategiaSoftware(produtoNome)) {
    return (
      <>
        {produtoNome}{vista ? ` · ${vista} por mês` : ''}{parcelas ? ` por ${parcelas} meses` : ' · mês a mês, sem prazo mínimo e sem fidelidade'}
        {` · implantação ${parcela ? `de ${parcela}` : 'isenta'}`}{condicao ? ` · ${condicao}` : ''}
        {' '}· prestação de serviço mensal: a Carreira no Digital faz a estratégia e o empacotamento do produto, a gestão do
        tráfego pago e as melhorias do software que a contratante já usa, priorizadas com ela todo mês, com reuniões e grupo de
        WhatsApp com o time · o software continua da contratante · custos das ferramentas e verba de anúncio por conta dela ·
        a Carreira no Digital não garante volume de vendas.
      </>
    )
  }
  if (ehServicoMensal(produtoNome)) {
    return (
      <>
        {produtoNome || 'Sistema CND + Marketing'}{vista ? ` · ${vista} por mês` : ''}{parcelas ? ` por ${parcelas} meses` : ''}
        {` · implantação ${parcela ? `de ${parcela}` : 'isenta'}`}{condicao ? ` · ${condicao}` : ''}
        {' '}· estratégia, tráfego pago e o Sistema CND na operação, com reuniões e WhatsApp aberto com o time · verba de
        anúncio e custos da Meta e da IA por conta da contratante, direto no cartão dela · a escola faz junto e não
        garante volume de vendas.
      </>
    )
  }
  const valores = `${vista ? ` · ${vista} à vista no Pix` : ''}${parcela && parcelas ? ` ou ${parcelas}x de ${parcela} no cartão de crédito` : ''}`
  if (ehImersaoDV(produtoNome)) {
    const quando = turma ? ` · encontros ${datasDaTurma(turma.data_inicio, maisDias(turma.data_inicio, 2))} e encontro de resultado em ${diaEMes(turma.data_fim)}, em ${turma.cidade}${turma.turno ? ` (${turma.turno})` : ''}` : ''
    return (
      <>
        {produtoNome || 'Imersão Deu Venda'} · 3 encontros presenciais de 3 horas e 1 encontro de resultado{quando}{valores}
        {' '}· valor por inscrição, pagamento único · verba de anúncio por conta do aluno, direto pra Meta · a máquina de IA
        e as contas são do aluno e continuam com ele · a escola faz junto nos encontros e acompanha 30 dias no grupo da
        turma, e não garante volume de vendas.
      </>
    )
  }
  if (ehANL(produtoNome)) {
    // a DATA entra no que a pessoa confirma: aceitar um curso sem saber quando é não é aceite
    const quando = turma ? ` · ${datasDaTurma(turma.data_inicio, turma.data_fim)}, em ${turma.cidade}${turma.turno ? ` (${turma.turno})` : ''}` : ''
    return (
      <>
        {produtoNome || 'Anúncios para Negócios Locais'} · 3 dias de treinamento presencial{quando}{valores}
        {' '}· valor por inscrição, pagamento único · verba de anúncio por conta do aluno · a conta de anúncios
        é do aluno e continua com ele · a escola ensina e acompanha a execução durante o curso, e não garante
        volume de vendas.
      </>
    )
  }
  return (
    <>
      {produtoNome || 'Implantação'} com 3 meses de estratégia acompanhada{valores}
      {' '}· pagamento único, sem mensalidade · verba de anúncio por conta da contratante · a máquina fica com a
      contratante ao final · a escola monta o método e testa junto, e não garante volume de vendas.
    </>
  )
}

// ─────────────────────────────────────────────────────────── ANÚNCIOS PARA NEGÓCIOS LOCAIS
//
// Conteúdo tirado da página de vendas (carreiranodigital.com/anuncioslocais).
//
// ⚠️ NADA DE DATA ESCRITA À MÃO AQUI. Data de turma muda todo mês; cravada no texto fixo, a
// proposta do mês que vem mentiria sozinha. Ela vem do CADASTRO DA TURMA escolhida na tela
// (`turma`), que é obrigatória pra este produto — o texto não sabe nem precisa saber a data.
/**
 * QUANDO E ONDE — a folha que faltava.
 *
 * ⚠️ NÃO É DETALHE: é a pergunta que o cliente faz antes do preço. A data vinha digitada na capa
 * pelo vendedor, ou simplesmente não vinha. Agora sai do cadastro da turma escolhida, então não
 * tem como estar desatualizada — se a turma mudar, a proposta muda junto.
 */
function QuandoEOnde({ turma }: { turma: TurmaResumo }) {
  const horario = turma.turno
    ? `${turma.turno.charAt(0).toUpperCase()}${turma.turno.slice(1)}${turma.horario ? `, das ${turma.horario}` : ''}`
    : null
  return (
    <div className="destaque verde">
      <div className="rot">Quando e onde</div>
      <p className="corpo">
        <strong>{datasDaTurma(turma.data_inicio, turma.data_fim)}</strong>, em {turma.cidade}.
        {horario ? ` ${horario}.` : ''}
        {/* ⚠️ SÓ O ENDEREÇO, NUNCA O NOME DA SALA. "Sala 1" é nome interno e não diz nada a quem
            vai se deslocar — imprimir isso no lugar do endereço seria trocar uma informação que
            falta por uma que não serve.
            E a frase do fim muda conforme o que temos: prometer que "o endereço chega depois"
            logo abaixo do endereço completo faz o cliente duvidar do que acabou de ler. */}
        {turma.endereco ? ` ${turma.endereco}.` : ''}
        {turma.endereco
          ? ' Turma pequena — os detalhes finais chegam por WhatsApp na confirmação.'
          : ' Turma pequena — o endereço e os detalhes chegam por WhatsApp na confirmação.'}
      </p>
    </div>
  )
}

function CorpoANL({ cliente, produtoNome, vista, parcela, parcelas, turma }: Props) {
  return (
    <>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que é</span></div>
        <h2 className="disp">Três dias presenciais, e os anúncios do teu negócio no ar.</h2>
        <p className="corpo">
          Um treinamento de imersão em que tu aprende a criar e rodar campanhas no Meta Ads — e faz isso
          com o teu negócio de verdade, não com exemplo de aula. Sai dos três dias com campanha publicada,
          apontando pro teu WhatsApp, e com contatos já chegando.
        </p>
        <div className="destaque azul">
          <div className="rot">O que ele não é</div>
          <p className="corpo">
            Não é curso gravado pra assistir depois, e não é pra te transformar em gestor de tráfego. É pra
            tu parar de depender de agência e saber o que está sendo feito com o teu dinheiro.
          </p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>02</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">Como funciona</span></div>
        <h2 className="disp">Três dias. Um negócio anunciando.</h2>
        <div className="passos">
          <div className="passo">
            <div className="n">Dia 1 · Estratégia e estrutura</div>
            <p className="corpo">Como o Meta Ads funciona e o que define quem aparece no feed. Estrutura de campanha, conjunto e anúncio. Formatos de criativo. A oferta, o público e o criativo do teu negócio.</p>
          </div>
          <div className="passo">
            <div className="n">Dia 2 · Mãos na massa</div>
            <p className="corpo">O gerenciador na prática, passo a passo. Tua primeira campanha criada e publicada ao vivo, apontando pro WhatsApp, com público, orçamento e posicionamento configurados.</p>
          </div>
          <div className="passo">
            <div className="n">Dia 3 · Resultados reais</div>
            <p className="corpo">Leitura de métricas: o que importa e o que ignorar. Otimização ao vivo das campanhas que já estão rodando, e como escalar o que funcionou.</p>
          </div>
        </div>
        {turma && <QuandoEOnde turma={turma} />}
        <div className="destaque verde">
          <div className="rot">O que alunos fizeram durante o próprio curso</div>
          <p className="corpo">
            R$&nbsp;20 investidos e um apartamento de R$&nbsp;190 mil vendido · R$&nbsp;40 e R$&nbsp;12 mil em
            vendas numa loja de celular · R$&nbsp;8,53 e R$&nbsp;4.600 numa loja de pneus · 17 minutos de
            campanha e R$&nbsp;6.700 em brindes. O que separa esses números do resto não é a verba: é a campanha certa.
          </p>
        </div>
        <div className="duas">
          <ul className="lista">
            <li>Presencial, com o professor do teu lado em cada etapa</li>
            <li>Douglas Conceição, 10 anos de tráfego pago e dono de agência</li>
          </ul>
          <ul className="lista">
            <li>Turma pequena, dúvida respondida na hora</li>
            <li>Tudo implementado no teu negócio real, não em exemplo</li>
          </ul>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>03</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O investimento</span></div>
        <h2 className="disp">O que custa.</h2>
        <div className="preco">
          <div className="topo" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span>{produtoNome || 'Anúncios para Negócios Locais'} · 3 dias presenciais</span>
          </div>
          <div className="preco-linha">
            {vista && <div className="valor"><b>{vista}</b><span>À vista, no Pix</span></div>}
            {parcela && parcelas && <div className="valor alt"><b>{parcela}</b><span>{parcelas}x no cartão de crédito</span></div>}
          </div>
          <p className="corpo"><strong>Por inscrição.</strong> Pagamento único, sem mensalidade.</p>
          <div className="duas" style={{ borderTop: '1px solid var(--linha)', paddingTop: 14 }}>
            <ul className="lista">
              <li>Os 3 dias de imersão presencial</li>
              <li>Campanha no ar ao final do treinamento</li>
            </ul>
            <ul className="lista">
              <li>Suporte durante o curso</li>
              <li>A conta de anúncios é tua e continua tua</li>
            </ul>
          </div>
        </div>
        <div className="destaque azul">
          <div className="rot">Fora do valor</div>
          <p className="corpo">
            <strong>A verba de anúncio.</strong> É o dinheiro que o Facebook cobra pra mostrar o anúncio: é teu
            e vai direto pra lá. Alunos fecharam venda com R$&nbsp;8, R$&nbsp;10, R$&nbsp;20 — começa baixo e
            sobe só no que estiver dando retorno.
          </p>
        </div>
        <p className="corpo" style={{ fontSize: 13.5 }}>
          Pra comparar: agência básica cobra a partir de R$&nbsp;1.000 por mês, R$&nbsp;12.000 no ano — e tu
          continua sem saber o que está sendo feito.
        </p>
        <div className="rodape"><span>Carreira no Digital</span><span>04</span></div>
      </section>
    </>
  )
}

// ─────────────────────────────────────────────────────────── IMERSÃO DEU VENDA (turma)
//
// Conteúdo tirado das páginas carreiranodigital.com/imersaolajeado e /imersaopoa (08/10/2026, pedido
// do Nando). É o Deu Venda EM TURMA: 3 encontros de 3 horas seguidos e um de resultado uns 20 dias
// depois. Não tem implantação individual nem os 3 meses do Deu Venda.
//
// ⚠️ AS DATAS SAEM DA TURMA, nunca escritas aqui. No cadastro, `data_inicio` é o 1º encontro e
// `data_fim` é o ENCONTRO DE RESULTADO (não o 3º encontro): os 3 encontros são dias seguidos a
// partir do início (terça a quinta). Usar data_inicio→data_fim como período escreveria "20 de
// outubro a 3 de novembro", como se fossem duas semanas de aula.
const diaEMes = (iso: string) => datasDaTurma(iso, iso)

function QuandoEOndeImersao({ turma }: { turma: TurmaResumo }) {
  const horario = turma.turno
    ? `${turma.turno.charAt(0).toUpperCase()}${turma.turno.slice(1)}${turma.horario ? `, das ${turma.horario}` : ''}`
    : null
  return (
    <div className="destaque verde">
      <div className="rot">Quando e onde</div>
      <p className="corpo">
        Encontros em <strong>{datasDaTurma(turma.data_inicio, maisDias(turma.data_inicio, 2))}</strong>, em {turma.cidade}.
        {horario ? ` ${horario}.` : ''} Encontro de resultado em <strong>{diaEMes(turma.data_fim)}</strong>.
        {turma.endereco ? ` ${turma.endereco}.` : ''}
        {turma.endereco
          ? ' Turma pequena, vagas limitadas. Os detalhes finais chegam por WhatsApp na confirmação.'
          : ' Turma pequena, vagas limitadas. O endereço e os detalhes chegam por WhatsApp na confirmação.'}
      </p>
    </div>
  )
}

function CorpoImersaoDV({ cliente, produtoNome, vista, parcela, parcelas, turma }: Props) {
  return (
    <>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que é</span></div>
        <h2 className="disp">Em 3 encontros, o teu negócio com anúncio rodando e vídeo editado pela IA.</h2>
        <p className="corpo">
          Uma imersão presencial, em turma pequena. Tu grava no celular e a inteligência artificial edita. A gente
          monta contigo a estratégia, as artes e a campanha, e uns 20 dias depois senta de novo pra olhar os números.
        </p>
        <div className="destaque azul">
          <div className="rot">Não é aula pra assistir</div>
          <p className="corpo">
            Tu traz o teu notebook, o celular com o WhatsApp Business e o acesso ao Facebook e ao Instagram do teu
            negócio, e a gente faz junto. Cada encontro termina com algo pronto no teu negócio.
          </p>
        </div>
        <div className="destaque verde">
          <div className="rot">A novidade</div>
          <p className="corpo">
            A parte em que quase todo negócio trava é o vídeo. Agora tu grava do teu jeito no celular, e a máquina deixa
            pronto pra anunciar: corta as pausas, põe legenda no tempo da fala e as tuas cores e a tua marca.
          </p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>02</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">Como funciona</span></div>
        <h2 className="disp">Três encontros. Um negócio anunciando.</h2>
        <div className="passos">
          <div className="passo"><div className="n">Encontro 1 · Estratégia</div><p className="corpo">O contexto do teu negócio, o teu mercado, a tua oferta e pra quem falar. É o que faz a IA trabalhar pro teu negócio, e não um texto genérico. Sai com a estratégia e os roteiros dos vídeos.</p></div>
          <div className="passo"><div className="n">Encontro 2 · Arte, vídeo e campanha</div><p className="corpo">As artes, as imagens e os vídeos que tu gravou, editados pela IA. E a campanha no Facebook e no Instagram, montada direto pelo Claude, contigo do lado. Sai com os anúncios no ar.</p></div>
          <div className="passo"><div className="n">Encontro 3 · Ajuste e atendimento</div><p className="corpo">Os primeiros contatos chegando, o ajuste da campanha com dado de verdade, o atendimento no WhatsApp e o site da tua empresa feito com a IA. Sai com a campanha ajustada, o atendimento organizado e o site no ar.</p></div>
          <div className="passo"><div className="n">Encontro de resultado · uns 20 dias depois</div><p className="corpo">A turma volta com os números na mão: quantas pessoas chamaram, quanto custou cada conversa, o que vendeu. E o que fazer daqui pra frente.</p></div>
        </div>
        {turma && <QuandoEOndeImersao turma={turma} />}
        <div className="duas">
          <ul className="lista">
            <li>Conduzida pelo Guto Wickert, idealizador da Carreira no Digital, 16 anos de empresa física antes do digital</li>
            <li>O que tu faz na imersão é o que a escola usa todo dia no próprio negócio</li>
          </ul>
          <ul className="lista">
            <li>Turma pequena, presencial, encontros de 3 horas</li>
            <li>30 dias no grupo da turma, com o time da escola no WhatsApp</li>
          </ul>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>03</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O investimento</span></div>
        <h2 className="disp">O que custa.</h2>
        <div className="preco">
          <div className="topo" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span>{produtoNome || 'Imersão Deu Venda'} · 3 encontros e o encontro de resultado</span>
          </div>
          <div className="preco-linha">
            {vista && <div className="valor"><b>{vista}</b><span>À vista, no Pix</span></div>}
            {parcela && parcelas && <div className="valor alt"><b>{parcela}</b><span>{parcelas}x no cartão de crédito</span></div>}
          </div>
          <p className="corpo"><strong>Por inscrição.</strong> Pagamento único, sem mensalidade.</p>
          <div className="duas" style={{ borderTop: '1px solid var(--linha)', paddingTop: 14 }}>
            <ul className="lista">
              <li>A tua estratégia e o teu padrão de marca</li>
              <li>A máquina de IA configurada no Claude, que é tua</li>
              <li>A edição dos teus vídeos, instalada no teu computador</li>
              <li>Artes, posts, roteiros e legendas no teu padrão</li>
            </ul>
            <ul className="lista">
              <li>A campanha no Facebook e no Instagram, no ar desde o 2º encontro</li>
              <li>O atendimento no WhatsApp Business organizado</li>
              <li>O site da tua empresa no ar</li>
              <li>O encontro de resultado e 30 dias no grupo da turma</li>
            </ul>
          </div>
        </div>
        <div className="destaque azul">
          <div className="rot">Fora do valor</div>
          <p className="corpo">
            <strong>A verba dos anúncios.</strong> É tua e vai direto pra Meta. Quanto investir, a gente define contigo
            no 1º encontro.
          </p>
        </div>
        <p className="corpo" style={{ fontSize: 13.5 }}>
          Pra levar: notebook, celular com o WhatsApp Business e o acesso à página do Facebook e ao Instagram do teu
          negócio. A gente te manda o passo a passo antes.
        </p>
        <div className="rodape"><span>Carreira no Digital</span><span>04</span></div>
      </section>
    </>
  )
}

// ─────────────────────────────────────────────────────────── DEU VENDA
// Texto que já estava na página, movido pra cá sem mudança de conteúdo.
function CorpoDeuVenda({ cliente, produtoNome, vista, parcela, parcelas }: Props) {
  return (
    <>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que é</span></div>
        <h2 className="disp">Uma máquina de marketing montada dentro do teu negócio.</h2>
        <p className="corpo">
          Um especialista da escola senta contigo em dois encontros de um turno, em dias diferentes, e monta, com tu do lado, a máquina que
          escreve teus anúncios, tuas respostas e tuas páginas — configurada com o que tu vende, teu prazo
          e tua condição. A conta é tua, e continua tua depois.
        </p>
        <div className="destaque azul">
          <div className="rot">O que ela não faz</div>
          <p className="corpo">Ela não atende sozinha e não vende sozinha. Prepara o anúncio, a resposta e a página; quem fala com o cliente continua sendo tu.</p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>02</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">Como funciona</span></div>
        <h2 className="disp">A implantação, e os 3 meses depois.</h2>
        <div className="passos">
          <div className="passo"><div className="n">1 · A estratégia</div><p className="corpo">O que vale anunciar, pra quem e em qual raio de quilômetros. Decidido contigo.</p></div>
          <div className="passo"><div className="n">2 · A máquina</div><p className="corpo">Configurada com o que tu vende, teu prazo e o que responder nas perguntas que mais chegam.</p></div>
          <div className="passo"><div className="n">3 · A campanha</div><p className="corpo">No ar antes de o especialista ir embora, com tu autorizando.</p></div>
        </div>
        <div className="destaque verde">
          <div className="rot">E esta é a parte que mais vale</div>
          <p className="corpo">
            Campanha que acerta de primeira é exceção. Por isso existem os 3 meses: a cada encontro a gente lê
            os teus números e as conversas que chegaram, e decide o próximo teste. Funcionou, aumenta a verba.
            Não funcionou, troca o caminho e roda de novo, ainda dentro dos 3 meses e sem custo a mais.
          </p>
        </div>
        <div className="duas">
          <ul className="lista">
            <li>São 5 encontros: dois na implantação e um por mês, nos 3 meses</li>
            <li>Grupo de WhatsApp com o time da escola entre eles</li>
          </ul>
          <ul className="lista">
            <li>Os encontros seguintes podem ser por vídeo</li>
            <li>A máquina fica contigo ao final</li>
          </ul>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>03</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O investimento</span></div>
        <h2 className="disp">O que custa.</h2>
        <div className="preco">
          <div className="topo" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span>{produtoNome || 'Implantação'} · com 3 meses de acompanhamento</span>
          </div>
          <div className="preco-linha">
            {vista && <div className="valor"><b>{vista}</b><span>À vista, no Pix</span></div>}
            {parcela && parcelas && <div className="valor alt"><b>{parcela}</b><span>{parcelas}x no cartão de crédito</span></div>}
          </div>
          <p className="corpo"><strong>Pagamento único.</strong> Sem mensalidade, e a máquina continua tua depois.</p>
          <div className="duas" style={{ borderTop: '1px solid var(--linha)', paddingTop: 14 }}>
            <ul className="lista">
              <li>Os dois encontros presenciais de implantação</li>
              <li>A campanha e a página no ar já na implantação</li>
              <li>Grupo de WhatsApp com a escola</li>
            </ul>
            <ul className="lista">
              <li>A máquina montada na tua conta</li>
              <li>Mais 3 encontros com o estrategista, um por mês</li>
              <li>Troca de caminho quantas vezes precisar nos 3 meses</li>
            </ul>
          </div>
        </div>
        <div className="destaque azul">
          <div className="rot">Fora do valor</div>
          <p className="corpo">
            <strong>A verba de anúncio.</strong> É o dinheiro que o Facebook cobra pra mostrar o anúncio: é teu e
            vai direto pra lá. Começa baixo e sobe só no que estiver dando retorno.
          </p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>04</span></div>
      </section>
    </>
  )
}

// ─────────────────────────────────────────────────────────── SISTEMA CND + MARKETING (serviço mensal)
//
// O modelo é a proposta do Espaço Dani Fell (02/09/2026, feita à mão): três frentes ao mesmo tempo,
// do ponto A ao ponto B, quem faz o quê e o investimento por mês. Entrou em 26/10/2026, quando a
// reunião com o Matheus Segatto precisou virar proposta e o gerador só sabia escrever curso e
// implantação. Os números (valor, prazo, implantação, condição) vêm do orçamento — nada aqui é preço.
function CorpoSistemaCND({ cliente, produtoNome, vista, parcela, parcelas, condicao }: Props) {
  const prazo = parcelas ? `${parcelas} meses` : 'o prazo combinado'
  return (
    <>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que a gente vai fazer</span></div>
        <h2 className="disp">Três frentes, ao mesmo tempo.</h2>
        <p className="corpo">Elas se puxam. Oferta boa sem tráfego não aparece; tráfego sem uma operação organizada vira contato perdido e dinheiro que ninguém sabe onde está.</p>
        <div className="passos">
          <div className="passo"><div className="n">1 · O negócio</div><p className="corpo">Pensar o teu negócio contigo: a oferta, o empacotamento do que tu vende e o funil que leva a pessoa da primeira conversa até a venda.</p></div>
          <div className="passo"><div className="n">2 · A captação</div><p className="corpo">Estratégia e tráfego pago, rodando e sendo ajustados o mês inteiro. O conteúdo segue contigo, e a gente ajuda com a edição por IA.</p></div>
          <div className="passo"><div className="n">3 · A operação</div><p className="corpo">O Sistema CND nas vendas: atendimento no WhatsApp com IA, o funil, a cobrança de quem esfriou e os números do negócio num lugar só.</p></div>
        </div>
        <div className="destaque verde">
          <div className="rot">Com um estrategista da escola junto</div>
          <p className="corpo">Não é agência fazendo por ti: é a gente pensando e fazendo contigo, toda semana no começo. É isso que faz tu entender o teu próprio negócio melhor a cada mês.</p>
        </div>
        <div className="destaque azul">
          <div className="rot">E o que tu já tem, fica</div>
          <p className="corpo">Se parte disso já roda no teu negócio, a gente aproveita e completa: não começa do zero nem para o que está funcionando. A troca acontece com o carro andando.</p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>02</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">A régua do trabalho</span></div>
        <h2 className="disp">Do ponto A ao ponto B.</h2>
        <div className="passos">
          <div className="passo"><div className="n">No início</div><p className="corpo"><strong>Mede o ponto A.</strong> Quantas pessoas chegam por mês, quantas viram conversa, quantas compram, quanto custa cada venda e de onde ela vem.</p></div>
          <div className="passo"><div className="n">Ao longo de {prazo}</div><p className="corpo">Ajusta a oferta, roda o tráfego, organiza a operação e <strong>repete o que dá resultado</strong>, mexendo numa coisa por vez.</p></div>
          <div className="passo"><div className="n">No fim do prazo</div><p className="corpo"><strong>A gente senta com o número na mesa</strong>, olha o que foi do ponto A ao ponto B e decide o próximo passo.</p></div>
        </div>
        <div className="duas">
          <ul className="lista">
            <li>Reuniões pra decidir: semanais no começo, depois uma ou duas por mês</li>
            <li>WhatsApp aberto com o time no dia a dia: dúvida não espera reunião</li>
          </ul>
          <ul className="lista">
            <li>O painel do Sistema CND mostrando os números, sem ninguém precisar perguntar</li>
            <li>O que funcionou fica escrito, pra poder repetir e corrigir</li>
          </ul>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>03</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">Quem faz o quê</span></div>
        <h2 className="disp">A gente faz junto, não por ti.</h2>
        <div className="duas">
          <div className="destaque verde" style={{ margin: 0 }}>
            <div className="rot">A gente entrega</div>
            <ul className="lista">
              <li>A estratégia, a oferta e o funil, pensados contigo</li>
              <li>O tráfego pago: sobe, acompanha e ajusta</li>
              <li>O Sistema CND instalado e a operação organizada nele</li>
              <li>A leitura dos números, todo mês, com o que fazer a partir deles</li>
            </ul>
          </div>
          <div className="destaque azul" style={{ margin: 0 }}>
            <div className="rot">Fica contigo</div>
            <ul className="lista">
              <li>O conteúdo: gravar os vídeos do teu jeito</li>
              <li>Participar das reuniões e decidir junto</li>
              <li>Investir a verba de anúncio</li>
              <li>Usar o sistema no dia a dia: é ele que devolve o número</li>
            </ul>
          </div>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>04</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O investimento</span></div>
        <h2 className="disp">O que custa.</h2>
        <div className="preco">
          <div className="topo" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span>{produtoNome || 'Sistema CND + Marketing'}{parcelas ? ` · ${parcelas} meses` : ''}</span>
          </div>
          <div className="preco-linha">
            {vista && <div className="valor"><b>{vista}</b><span>Por mês</span></div>}
            <div className="valor alt"><b>{parcela || 'Isenta'}</b><span>A implantação</span></div>
          </div>
          {condicao && <p className="corpo"><strong>E mais:</strong> {condicao}.</p>}
          <div className="duas" style={{ borderTop: '1px solid var(--linha)', paddingTop: 14 }}>
            <ul className="lista">
              <li>A estratégia e a construção da oferta, o mês inteiro</li>
              <li>A gestão do tráfego pago</li>
              <li>As reuniões e o WhatsApp aberto</li>
            </ul>
            <ul className="lista">
              <li>O Sistema CND instalado e a operação nele</li>
              <li>O atendimento no WhatsApp com IA</li>
              <li>A leitura dos números, todo mês</li>
            </ul>
          </div>
        </div>
        <div className="destaque azul">
          <div className="rot">Fora do valor, e não passa pela gente</div>
          <p className="corpo">
            <strong>A verba de anúncio</strong> vai direto pra Meta, do teu cartão; o valor a gente define junto, olhando
            o teu caixa e o teu ticket. <strong>Os custos da Meta e da IA</strong> no atendimento pelo WhatsApp também
            são pagos direto por ti.
          </p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>05</span></div>
      </section>
    </>
  )
}

// ─────────────────────────────────────────────────────────── A MAIA (30/11/2026)
//
// Conteúdo da página carreiranodigital.com/maia e da vendedora (lib/maia/vendedora.ts). Nada de data nem prazo de recesso
// aqui: muda e a proposta mentiria sozinha. O 3º campo do orçamento é o 1º MÊS (já com a implantação); vazio = igual ao mês.
function CorpoMaia({ cliente, produtoNome, vista, parcela, parcelas, condicao }: Props) {
  return (
    <>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que é</span></div>
        <h2 className="disp">Uma agência de marketing inteira, numa IA.</h2>
        <p className="corpo">A Maia faz o marketing e o atendimento da tua empresa, todo dia. Tu aprova pelo celular; o resto ela faz.</p>
        <div className="passos">
          <div className="passo"><div className="n">Estrategista</div><p className="corpo">Estuda a tua empresa, quem compra de ti e o que os concorrentes estão fazendo, e decide o que anunciar em cada época.</p></div>
          <div className="passo"><div className="n">Editora e designer</div><p className="corpo">Tu grava uns vídeos no celular e manda. Ela corta, põe locução, legenda e música, e vira anúncio. As imagens saem com as fotos da tua empresa.</p></div>
          <div className="passo"><div className="n">Gestora de anúncios</div><p className="corpo">Põe tudo no ar no Facebook e no Instagram, pra quem está perto de ti, com um especialista da escola aprovando. Todo dia olha quanto custa cada conversa: o que não vende ela pausa, o que vende ganha força.</p></div>
          <div className="passo"><div className="n">Vendedora</div><p className="corpo">Atende o WhatsApp da tua empresa 24 horas, com o nome dela, chama de volta quem sumiu e te passa a hora de fechar, com o resumo pronto.</p></div>
          <div className="passo"><div className="n">Analista</div><p className="corpo">Liga cada venda ao anúncio que trouxe o cliente. A cada 2 dias te manda uma análise curta no WhatsApp, e no dia 2 o relatório do mês.</p></div>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>02</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que vem todo mês</span></div>
        <h2 className="disp">Um plano só, tudo dentro.</h2>
        <div className="duas">
          <ul className="lista">
            <li>Estratégia todo mês</li>
            <li>12 anúncios: 6 vídeos e 6 imagens, com o material da tua empresa</li>
            <li>12 posts no Instagram</li>
            <li>As campanhas no Facebook e no Instagram, com especialista aprovando</li>
          </ul>
          <ul className="lista">
            <li>Atendimento no teu WhatsApp, 24 horas, até 1.000 conversas por mês</li>
            <li>Retomada de quem chamou e sumiu</li>
            <li>Análise a cada 2 dias e o relatório do mês</li>
            <li>Fica mais esperta todo mês: o anúncio que vende vira o modelo dos próximos</li>
          </ul>
        </div>
        <div className="destaque verde">
          <div className="rot">Tu continua no comando</div>
          <p className="corpo">Ela só fala o que está no cadastro da tua empresa; o que não sabe, passa pra ti. Tu vê todas as conversas e, quando responde uma, ela fica quieta naquela. Anúncio só vai pro ar com a tua aprovação.</p>
        </div>
        <div className="destaque azul">
          <div className="rot">Sem trocar nada</div>
          <p className="corpo">A Maia se conecta ao WhatsApp Business que tu já usa: mesmo número, e tu segue vendo e respondendo pelo celular. Não precisa aparecer nos vídeos.</p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>03</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">Como começa</span></div>
        <h2 className="disp">A gente configura contigo.</h2>
        <div className="passos">
          <div className="passo"><div className="n">1 · Tu separa</div><p className="corpo">Fotos e vídeos do teu negócio, os produtos ou serviços com preço, e os acessos do Facebook e do WhatsApp.</p></div>
          <div className="passo"><div className="n">2 · A implantação</div><p className="corpo">Alguém da equipe da escola configura contigo o WhatsApp, a conta de anúncio, as fotos, os preços e o jeito da tua empresa.</p></div>
          <div className="passo"><div className="n">3 · No ar</div><p className="corpo">Com os acessos liberados, a Maia começa a atender e os primeiros anúncios vão pro ar, já com a tua aprovação.</p></div>
        </div>
        <div className="duas">
          <div className="destaque verde" style={{ margin: 0 }}>
            <div className="rot">A Maia faz</div>
            <ul className="lista">
              <li>A estratégia, os anúncios e os posts</li>
              <li>A gestão das campanhas</li>
              <li>O atendimento no WhatsApp</li>
              <li>A leitura dos números</li>
            </ul>
          </div>
          <div className="destaque azul" style={{ margin: 0 }}>
            <div className="rot">Fica contigo</div>
            <ul className="lista">
              <li>Gravar uns vídeos no celular, do teu jeito</li>
              <li>Aprovar pelo celular</li>
              <li>Fechar a venda quando ela te chama</li>
              <li>A verba dos anúncios</li>
            </ul>
          </div>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>04</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O investimento</span></div>
        <h2 className="disp">O que custa.</h2>
        <div className="preco">
          <div className="topo" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span>{produtoNome || 'Maia'}{parcelas ? ` · ${parcelas} meses` : ' · mês a mês'}</span>
          </div>
          <div className="preco-linha">
            {vista && <div className="valor"><b>{vista}</b><span>Por mês</span></div>}
            <div className="valor alt"><b>{parcela || vista || '—'}</b><span>O 1º mês, já com a implantação</span></div>
          </div>
          {condicao && <p className="corpo"><strong>E mais:</strong> {condicao}.</p>}
          <p className="corpo">{parcelas ? `Prazo combinado de ${parcelas} meses.` : <><strong>Sem fidelidade e sem multa:</strong> cancela quando quiser.</>} O 1º mês é pago na assinatura.</p>
        </div>
        <div className="destaque azul">
          <div className="rot">Fora do valor, e não passa pela gente</div>
          <p className="corpo">
            <strong>A verba dos anúncios</strong> vai direto pra Meta, no cartão da tua empresa: dá pra começar com uns R$ 20 a R$ 30
            por dia, e tu decide. <strong>A taxa do WhatsApp</strong> (centavos por conversa que a empresa começa) também é paga direto
            pra Meta. A conta de anúncio, o WhatsApp e a página ficam no teu nome.
          </p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>05</span></div>
      </section>
    </>
  )
}

/** ESTRATÉGIA, TRÁFEGO E SOFTWARE (27/10/2026): o empacotamento, as campanhas e o software que o cliente já tem. */
function CorpoEstrategiaSoftware({ cliente, produtoNome, vista, parcela, parcelas, condicao }: Props) {
  const prazo = parcelas ? `${parcelas} meses` : 'o prazo combinado'
  return (
    <>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que a gente vai fazer</span></div>
        <h2 className="disp">Três frentes, juntas.</h2>
        <p className="corpo">Prestação de serviço: a gente faz o trabalho. O produto já existe e já vende; agora é deixar claro o que se vende e por quanto, levar isso pra mais gente e fazer o sistema que roda o negócio trabalhar mais por ti.</p>
        <div className="passos">
          <div className="passo"><div className="n">1 · A estratégia e o empacotamento</div><p className="corpo">A gente monta a estratégia de como o teu produto é vendido: os planos (mensal, anual, premium), o que entra em cada um, a oferta de entrada, o que faz o assinante ficar e como comunicar em cada mercado e idioma.</p></div>
          <div className="passo"><div className="n">2 · O tráfego</div><p className="corpo">A gente sobe, acompanha e ajusta as campanhas o mês inteiro, testando criativo, público e mercado, e olhando quanto custa cada assinante novo.</p></div>
          <div className="passo"><div className="n">3 · O teu software</div><p className="corpo">A gente desenvolve melhorias em cima do sistema que tu já usa, sem recomeçar: priorizadas contigo todo mês, com automações com IA e as vendas, o atendimento e os números num painel só.</p></div>
        </div>
        <div className="destaque verde">
          <div className="rot">A gente faz, tu decide</div>
          <p className="corpo">Quem executa é o nosso time. Tu decide o que muda primeiro e aprova o que entra; a gente faz, entrega e olha o número depois. Uma coisa por vez, pra saber o que deu resultado.</p>
        </div>
        <div className="destaque azul">
          <div className="rot">O que tu já construiu, fica</div>
          <p className="corpo">O sistema é teu e continua teu. A gente trabalha em cima do que já roda, com o carro andando, sem parar o que está vendendo.</p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>02</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">A régua do trabalho</span></div>
        <h2 className="disp">Do ponto A ao ponto B.</h2>
        <div className="passos">
          <div className="passo"><div className="n">No início</div><p className="corpo"><strong>Mede o ponto A.</strong> Quantos assinantes, quanto entra por mês, quanto custa cada assinante novo, quantos ficam e quantos cancelam.</p></div>
          <div className="passo"><div className="n">{parcelas ? `Ao longo de ${prazo}` : 'Todo mês'}</div><p className="corpo">Ajusta o pacote, roda as campanhas, entrega as melhorias do software e <strong>repete o que dá resultado</strong>, mexendo numa coisa por vez.</p></div>
          <div className="passo"><div className="n">{parcelas ? 'No fim do prazo' : 'A cada 3 meses'}</div><p className="corpo"><strong>A gente senta com o número na mesa</strong>, olha o que foi do ponto A ao ponto B e decide o próximo passo.</p></div>
        </div>
        <div className="duas">
          <ul className="lista">
            <li>Reuniões pra decidir: semanais no começo, depois uma ou duas por mês</li>
            <li>Grupo de WhatsApp com o time no dia a dia: dúvida não espera reunião</li>
          </ul>
          <ul className="lista">
            <li>A lista de aprimoramentos combinada e priorizada todo mês</li>
            <li>O que foi feito fica escrito, pra poder repetir e corrigir</li>
          </ul>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>03</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">Quem faz o quê</span></div>
        <h2 className="disp">A gente faz. Tu decide.</h2>
        <div className="duas">
          <div className="destaque verde" style={{ margin: 0 }}>
            <div className="rot">A gente entrega</div>
            <ul className="lista">
              <li>A estratégia do empacotamento, pronta: planos, oferta e comunicação</li>
              <li>O tráfego pago: sobe, acompanha e ajusta</li>
              <li>O desenvolvimento das melhorias do teu software</li>
              <li>A leitura dos números, todo mês, com o que fazer a partir deles</li>
            </ul>
          </div>
          <div className="destaque azul" style={{ margin: 0 }}>
            <div className="rot">Fica contigo</div>
            <ul className="lista">
              <li>Decidir as prioridades e aprovar o que entra em cada mês</li>
              <li>O acesso ao sistema, aos dados e ao gerenciador de anúncios</li>
              <li>O conteúdo e a operação do dia a dia</li>
              <li>Os custos das ferramentas e a verba de anúncio</li>
            </ul>
          </div>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>04</span></div>
      </section>

      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O investimento</span></div>
        <h2 className="disp">O que custa.</h2>
        <div className="preco">
          <div className="topo" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span>{produtoNome}{parcelas ? ` · ${parcelas} meses` : ' · mês a mês'}</span>
          </div>
          <div className="preco-linha">
            {vista && <div className="valor"><b>{vista}</b><span>Por mês</span></div>}
            <div className="valor alt"><b>{parcela || 'Isenta'}</b><span>A implantação</span></div>
          </div>
          {condicao && <p className="corpo"><strong>E mais:</strong> {condicao}.</p>}
          {!parcelas && <p className="corpo"><strong>Sem prazo mínimo e sem fidelidade:</strong> o serviço é mês a mês, e tu pode encerrar quando quiser.</p>}
          <div className="duas" style={{ borderTop: '1px solid var(--linha)', paddingTop: 14 }}>
            <ul className="lista">
              <li>A estratégia e o empacotamento, o mês inteiro</li>
              <li>A gestão do tráfego pago</li>
              <li>As melhorias do software</li>
            </ul>
            <ul className="lista">
              <li>As reuniões e o grupo de WhatsApp</li>
              <li>A leitura dos números, todo mês</li>
            </ul>
          </div>
        </div>
        <div className="destaque azul">
          <div className="rot">Fora do valor</div>
          <p className="corpo">
            <strong>A verba de anúncio</strong> vai direto pra Meta (e pro Google, se entrar), do teu cartão; o valor a gente
            define junto, olhando o teu caixa e o custo de cada assinante. <strong>As ferramentas que o teu software usa</strong>{' '}
            (hospedagem, IA, meio de pagamento) também seguem pagas direto por ti.
          </p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>05</span></div>
      </section>
    </>
  )
}

// A LOJA INTELIGENTE (06/12/2026, pedido do Guto pra reunião com a loja de material de construção):
// o teunegócio OS implantado numa loja com estoque, ligado no sistema que ela já usa (só leitura),
// com atendimento no WhatsApp, estoque e compras, orçamentos, tráfego e o cartão do dono. A parte
// variável (ex.: "+ 10% do lucro bruto que passar do mesmo mês do ano anterior, corrigido pelo IPCA,
// a partir do 4º mês") vem do orçamento, em contexto.condicao. O caso da Wood é o de transformação
// que o Guto quer mostrar: empresa de brindes comum que virou um negócio rodando com IA.
function CorpoLojaInteligente({ cliente, produtoNome, vista, parcela, parcelas, condicao }: Props) {
  return (
    <>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O que a gente vai fazer</span></div>
        <h2 className="disp">Um sistema só, ligado no que a tua loja já usa.</h2>
        <p className="corpo">É o teunegócio OS, o sistema com IA da Carreira no Digital, implantado e acompanhado pelo nosso time. Ele lê o programa que a loja já usa, só pra leitura, e junta atendimento, estoque, orçamentos e anúncios num lugar só. O balcão continua como está no primeiro dia.</p>
        <div className="passos">
          <div className="passo"><div className="n">1 · Atendimento no WhatsApp</div><p className="corpo">O WhatsApp de sempre da loja continua no celular da equipe e aparece também no sistema, com tudo registrado. Pros anúncios, um número novo atendido pela IA 24 horas, que consulta estoque e preço antes de responder e passa pro vendedor na hora de fechar.</p></div>
          <div className="passo"><div className="n">2 · Estoque e compras</div><p className="corpo">Toda segunda de manhã, o pedido de compra sugerido da semana por fornecedor, pronto pra aprovar. Aviso do que vai faltar antes da próxima entrega, o dinheiro parado item por item e o fornecedor que subiu o preço. Quem decide a compra é sempre tu.</p></div>
          <div className="passo"><div className="n">3 · Orçamentos e clientes</div><p className="corpo">Todo orçamento com retorno no prazo. Os pedreiros, construtoras e clientes com conta que pararam de comprar, e o cliente de obra chamado na próxima fase.</p></div>
          <div className="passo"><div className="n">4 · Anúncios na região</div><p className="corpo">A gente cuida dos anúncios, focados no que tem estoque e margem boa, na época certa. Produto que vai faltar sai do anúncio.</p></div>
        </div>
        <div className="destaque verde"><div className="rot">E por cima de tudo: o cartão do dono</div><p className="corpo">Todo dia no teu WhatsApp: vendas, margem, orçamentos abertos e o que precisa da tua atenção. Todo dia 2, a página do mês.</p></div>
        <div className="rodape"><span>Carreira no Digital</span><span>02</span></div>
      </section>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">Um caso nosso</span></div>
        <h2 className="disp">De loja de brindes a negócio que roda com IA.</h2>
        <p className="corpo">A Wood, de Lajeado, era uma empresa de brindes como muitas: pedido no WhatsApp, arte feita na mão, anúncio sem saber o que vendia. Com o nosso sistema, o atendimento passou a responder na hora, a arte é aprovada pelo cliente no próprio WhatsApp, e cada venda é ligada ao anúncio que trouxe o cliente. As decisões de anúncio e de produto passaram a sair dos números.</p>
        <div className="destaque verde">
          <div className="rot">O que mudou na prática</div>
          <p className="corpo">Num teste de anúncios de dezembro, o sistema mostrou, venda por venda, quais anúncios trouxeram cliente que comprou. Os que venderam ficaram no ar; os que não venderam saem. Sem achismo.</p>
        </div>
        <div className="destaque azul">
          <div className="rot">Na tua loja</div>
          <p className="corpo">O mesmo jeito de trabalhar, com o que a tua loja tem de mais: estoque, orçamento e cliente de obra.</p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>03</span></div>
      </section>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">A implantação</span></div>
        <h2 className="disp">30 dias, sem parar a loja.</h2>
        <div className="passos">
          <div className="passo"><div className="n">Semana 1</div><p className="corpo"><strong>Conexão e retrato da loja.</strong> Ligamos o sistema no programa da loja, só leitura, e lemos 12 meses de vendas e compras: quanto está parado, o que faltou, quais orçamentos ficaram sem retorno.</p></div>
          <div className="passo"><div className="n">Semana 2</div><p className="corpo"><strong>WhatsApp e anúncios.</strong> WhatsApp da loja ligado ao sistema, número dos anúncios com a IA atendendo e as primeiras campanhas no ar.</p></div>
          <div className="passo"><div className="n">Semana 3</div><p className="corpo"><strong>Compras e cartão do dono.</strong> Primeiro pedido sugerido de segunda e o cartão diário funcionando, ajustados contigo.</p></div>
          <div className="passo"><div className="n">Semana 4</div><p className="corpo"><strong>Equipe treinada</strong> pra usar o sistema e a IA no dia a dia: orçamento, retorno e atendimento.</p></div>
        </div>
        <div className="duas">
          <ul className="lista">
            <li>Reunião mensal com o estrategista, com os números na mesa</li>
            <li>Grupo de WhatsApp com o time no dia a dia</li>
          </ul>
          <ul className="lista">
            <li>Margem, dinheiro parado, faltas e orçamentos acompanhados todo mês</li>
            <li>A cada mês, a próxima jogada pra crescer e ganhar margem</li>
          </ul>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>04</span></div>
      </section>
      <section className="folha">
        <div className="topo"><span>{cliente} · Proposta</span><span className="secao">O investimento</span></div>
        <h2 className="disp">O que custa.</h2>
        <div className="preco">
          <div className="topo" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span>{produtoNome}{parcelas ? ` · ${parcelas} meses` : ' · mês a mês'}</span>
          </div>
          <div className="preco-linha">
            {parcela && <div className="valor alt"><b>{parcela}</b><span>A ativação</span></div>}
            {vista && <div className="valor"><b>{vista}</b><span>Por mês</span></div>}
          </div>
          {condicao && <p className="corpo"><strong>E a parte variável:</strong> {condicao}. A apuração é todo dia 2, com os números do teu próprio sistema, abertos pra tu conferir. Mês em que o lucro bruto não passa da base não tem parte variável.</p>}
          <div className="duas" style={{ borderTop: '1px solid var(--linha)', paddingTop: 14 }}>
            <ul className="lista">
              <li>O teunegócio OS com IA, ligado no sistema da loja</li>
              <li>Atendimento no WhatsApp e número dos anúncios com IA</li>
              <li>Estoque e compras com o pedido sugerido</li>
            </ul>
            <ul className="lista">
              <li>A gestão dos anúncios</li>
              <li>O cartão do dono e a página do mês</li>
              <li>A reunião mensal e o suporte</li>
            </ul>
          </div>
        </div>
        <div className="destaque azul">
          <div className="rot">Fora do valor</div>
          <p className="corpo"><strong>A verba dos anúncios</strong> vai direto pra Meta, do cartão da loja, no valor que tu definires. A gente não promete faturamento: entrega o que está nos teus números e o acompanhamento todo mês pra transformar isso em resultado.</p>
        </div>
        <div className="rodape"><span>Carreira no Digital</span><span>05</span></div>
      </section>
    </>
  )
}
