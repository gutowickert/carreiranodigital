import type { Metadata } from 'next'
import { WA_MAIA } from '@/lib/maia/quiz/quiz'
import { Demo, Contagem, SoNaCondicao } from './Interativo'

// /maia/lotericas (06/12/2026): "Maia para lotéricas", pra donos de lotérica do Brasil todo (o anúncio em vídeo manda pra cá).
// Público: dono de lotérica tradicional, que sabe que precisa ir pro online e não quer complicação. Letra grande, frase curta,
// sem jargão, sem preço (o time passa na ligação), sem promessa de faturamento.
// O botão abre o WhatsApp onde a VENDEDORA da Maia atende (lib/maia/vendedora.ts, funil lotérica): a mensagem pronta leva o
// código #LOTERICA, ela reconhece o dono de lotérica, faz as 5 perguntas e marca a ligação com o Rick.

// O número: o da Maia (51 99376-7137), que é onde a vendedora com a agenda do Rick atende (o mesmo do /falecomamaia).
// O número da escola (51 99505-4548) é atendido pela IA do CRM, que não conhece este funil. Pra trocar, mude só aqui.
const WA_NUMERO = WA_MAIA
const WA_TEXTO = 'Oi! Tenho uma lotérica e quero ver a Maia vendendo bolão no meu WhatsApp. #LOTERICA'
const WA = `https://wa.me/${WA_NUMERO}?text=${encodeURIComponent(WA_TEXTO)}`

// O CASO REAL. Enquanto o dono não autoriza o nome, fica genérico ("interior do RS"), sem nome, número de cliente, telefone
// nem CPF; as imagens são os stories reais com logo, nome e WhatsApp cobertos. Quando autorizar: troque nome/cidade aqui
// (e, se ele quiser, as imagens sem cobertura).
const CASO = {
  nome: null as string | null,          // ex.: 'Lotérica do ...' (só com autorização por escrito)
  onde: 'interior do RS',
  legenda: 'Lotérica cliente da Maia, interior do RS',
  fatos: [
    'A Maia atende o WhatsApp da lotérica desde 1º de dezembro, em uns 30 segundos, de dia e de madrugada.',
    'Venda por Pix com a lotérica fechada: um comprovante chegou às 19h06 de um domingo, separado pra equipe conferir.',
    'Todo dia às 7h45 a Maia pede pra equipe a lista dos bolões do dia, e os stories saem prontos com as cores da Caixa.',
    'Boleto, conta e os outros serviços da lotérica vão direto pra equipe: a Maia cuida só do bolão.',
  ],
}

export const metadata: Metadata = {
  title: 'Maia para lotéricas · Carreira no Digital',
  description: 'O jeito mais simples de levar sua lotérica pro online. A Maia atende o WhatsApp 24 horas, vende bolão, manda o Pix e posta os stories do dia. Você não precisa aprender nada: sua equipe só confere.',
  openGraph: {
    title: 'Maia para lotéricas: seu WhatsApp vendendo bolão até de madrugada',
    description: 'Você não precisa aprender nada: a Maia faz, sua equipe só confere. Ainda dá tempo de vender a Mega da Virada.',
    type: 'website', locale: 'pt_BR', images: ['/maia/lotericas/story-boloes-hoje.jpg'],
  },
  robots: { index: true, follow: true },
}
export const viewport = { themeColor: '#f6f4fb' }

const Zap = () => <svg className="lt-ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.4-.3z" /></svg>

function Botao({ origem, children }: { origem: string; children?: React.ReactNode }) {
  return <a className="lt-btn lt-btn-wa" href={WA} target="_blank" rel="noopener" data-origem={origem}><Zap />{children || 'Quero ver a Maia na minha lotérica'}</a>
}

export default function MaiaLotericas() {
  return (
    <main>
      {/* topo */}
      <header className="lt-cab faixa"><div className="miolo lt-cab-in">
        <span className="lt-chapa"><img src="/logo.png" alt="Carreira no Digital" width={110} height={40} /></span>
        <span className="lt-cab-tx">Maia para lotéricas</span>
      </div></header>

      {/* 1. abertura */}
      <section className="lt-hero faixa"><div className="miolo lt-hero-in">
        <div className="lt-hero-tx">
          <span className="lt-selo">Para donos de lotérica</span>
          <h1>O jeito mais simples de levar sua lotérica <em>pro online.</em></h1>
          <p className="lt-grande">Você não precisa aprender nada: a Maia faz, sua equipe só confere.</p>
          <p>A Maia atende o WhatsApp da lotérica 24 horas, mostra os bolões, explica a cota, manda o Pix e posta os stories do dia. Com o nome e o WhatsApp da sua lotérica.</p>
          <div className="lt-virada">
            <b>Ainda dá tempo de vender a Mega da Virada.</b>
            <span>O prêmio deve passar de R$ 1 bilhão, e as apostas vão até 31/12.</span>
          </div>
          <Contagem />
          <Botao origem="topo" />
          <p className="lt-mini">Abre o WhatsApp. A Maia faz umas perguntas rápidas e marca 15 minutos com o nosso time.</p>
        </div>
        <figure className="lt-hero-fig">
          <img src="/maia/lotericas/story-boloes-hoje.jpg" alt="Story de bolões de hoje feito pela Maia, nas cores da Caixa" width={540} height={960} />
          <figcaption>Story real feito pela Maia. {CASO.legenda}; nome e WhatsApp cobertos.</figcaption>
        </figure>
      </div></section>

      {/* 2. a dor */}
      <section className="faixa"><div className="miolo">
        <p className="lt-rot">O que acontece hoje</p>
        <h2>A venda chega quando a lotérica está fechada.</h2>
        <div className="lt-tres">
          <div className="lt-card"><h3>O cliente chama às 23h</h3><p>Quer a cota da Virada, ninguém responde. De manhã ele já comprou em outro lugar.</p></div>
          <div className="lt-card"><h3>A equipe não tem tempo de postar</h3><p>Fila no balcão, boleto, conta. O Instagram fica dias sem resultado nem bolão novo.</p></div>
          <div className="lt-card"><h3>Pix e comprovante se perdem</h3><p>Comprovante no meio da conversa, nome e CPF faltando, cota sem dono. Na Virada, isso vira bagunça.</p></div>
        </div>
      </div></section>

      {/* 3. a demonstração */}
      <section className="faixa lt-faixa-cor"><div className="miolo lt-demo-in">
        <div className="lt-demo-tx">
          <p className="lt-rot">Veja com seus olhos</p>
          <h2>Uma venda de bolão às 23h, com a lotérica fechada.</h2>
          <p>Toque em <b>Próxima mensagem</b> e veja a Maia atender do começo ao fim: mostra os bolões, explica a cota, pede nome e CPF dizendo o porquê, manda o Pix e passa o comprovante pra equipe conferir.</p>
          <ul className="lt-checks">
            <li>Mostra 3 bolões por vez, sem despejar foto</li>
            <li>Explica que o bilhete é ao portador</li>
            <li>Manda a chave Pix da própria lotérica</li>
            <li>Quem confere o Pix é a sua equipe</li>
          </ul>
        </div>
        <Demo />
      </div></section>

      {/* 4. os stories reais */}
      <section className="faixa"><div className="miolo">
        <p className="lt-rot">Stories todo dia, sem a equipe parar o balcão</p>
        <h2>A Maia fez isso sozinha, de manhã.</h2>
        <p className="lt-lead">Resultados, próximos sorteios, bolões do dia e a ficha de cada bolão. Nas cores da Caixa, com o logo e o WhatsApp da sua lotérica.</p>
        <div className="lt-stories">
          {[
            ['story-resultados.jpg', 'Resultados de ontem'],
            ['story-proximos.jpg', 'Próximos sorteios'],
            ['story-boloes-hoje.jpg', 'Bolões de hoje'],
            ['story-bolao.jpg', 'A ficha do bolão'],
          ].map(([f, t]) => (
            <figure key={f}><img src={`/maia/lotericas/${f}`} alt={`Story real: ${t}`} width={540} height={960} loading="lazy" /><figcaption>{t}</figcaption></figure>
          ))}
        </div>
        <p className="lt-nota">Imagens reais feitas pela Maia. {CASO.legenda}. Logo, nome e WhatsApp da lotérica cobertos.</p>
      </div></section>

      {/* 5. um dia */}
      <section className="faixa"><div className="miolo">
        <p className="lt-rot">Um dia na sua lotérica com a Maia</p>
        <h2>Você abre a porta. O resto já está andando.</h2>
        <ol className="lt-dia">
          <li><span className="lt-h">7h45</span><div><b>Pede os bolões do dia</b><p>A Maia manda mensagem pra equipe pedindo a lista ou a foto dos bolões de hoje.</p></div></li>
          <li><span className="lt-h">8h</span><div><b>Stories prontos</b><p>Resultados, próximos sorteios e bolões do dia, prontos pra ir pro ar.</p></div></li>
          <li><span className="lt-h">O dia todo</span><div><b>Atende o WhatsApp</b><p>Responde na hora, vende o bolão e passa boleto, conta e outros serviços direto pra equipe.</p></div></li>
          <li><span className="lt-h">20h</span><div><b>Chama de volta quem sumiu</b><p>Quem ficou de comprar recebe um lembrete educado. Quem disse "volto dia 20" é lembrado no dia 20.</p></div></li>
          <li><span className="lt-h">23h</span><div><b>Vende a Virada com a loja fechada</b><p>Mostra os bolões, recebe nome, CPF e o comprovante do Pix.</p></div></li>
          <li><span className="lt-h">De manhã</span><div><b>A equipe confere</b><p>Os comprovantes estão separados, com nome e cota. É só conferir o Pix e imprimir.</p></div></li>
        </ol>
      </div></section>

      {/* 6. o que a Maia faz */}
      <section className="faixa"><div className="miolo">
        <p className="lt-rot">O que a Maia faz</p>
        <h2>Tudo com o nome da sua lotérica. Sua equipe aprova.</h2>
        <div className="lt-grade">
          <div className="lt-card"><h3>Atende 24 horas</h3><p>Responde o WhatsApp da lotérica na hora, até de madrugada.</p></div>
          <div className="lt-card"><h3>Vende o bolão</h3><p>Mostra 3 bolões por vez, explica a cota e por que pede nome e CPF.</p></div>
          <div className="lt-card"><h3>Pix e comprovante</h3><p>Manda a chave Pix, recebe o comprovante e passa pra equipe conferir.</p></div>
          <div className="lt-card"><h3>Stories todo dia</h3><p>Resultados, próximos sorteios, bolões de hoje e a ficha do bolão.</p></div>
          <div className="lt-card"><h3>Posts da semana</h3><p>A pauta de posts da semana, pronta pra equipe aprovar.</p></div>
          <div className="lt-card"><h3>Recado pros clientes</h3><p>Avisa os clientes antigos quando tem bolão novo ou prêmio acumulado.</p></div>
          <div className="lt-card"><h3>Chama de volta</h3><p>Quem sumiu é chamado no dia seguinte, em 3 e em 6 dias, sem insistir.</p></div>
          <div className="lt-card"><h3>Relatório pro dono</h3><p>Quantos chamaram, quantos compraram, o que ficou pendente.</p></div>
        </div>
      </div></section>

      {/* 7. o relatório do dono (exemplo) */}
      <section className="faixa"><div className="miolo lt-rel-in">
        <div>
          <p className="lt-rot">Você acompanha pelo celular</p>
          <h2>O dono vê tudo, sem abrir sistema nenhum.</h2>
          <p className="lt-lead">Todo dia a Maia manda um resumo no seu WhatsApp. E tem o painel da lotérica, num link só, pra ver cada conversa quando quiser.</p>
        </div>
        <div className="lt-rel" aria-label="Exemplo de resumo do dia">
          <div className="lt-rel-cab"><b>Resumo de ontem · Lotérica Exemplo</b><span className="lt-cel-ex">exemplo</span></div>
          <div className="lt-rel-num">
            <div><b>38</b><span>pessoas chamaram</span></div>
            <div><b>17</b><span>fora do horário</span></div>
            <div><b>9</b><span>comprovantes pra conferir</span></div>
            <div><b>6</b><span>chamados de volta</span></div>
          </div>
          <ul>
            <li>3 pediram boleto ou conta: passei pra equipe.</li>
            <li>2 ficaram de comprar no dia 20: lembrete marcado.</li>
            <li>Stories de hoje prontos: resultados, próximos e bolões.</li>
          </ul>
          <small>Números ilustrativos.</small>
        </div>
      </div></section>

      {/* 8. o caso real */}
      <section className="faixa lt-faixa-cor"><div className="miolo">
        <p className="lt-rot">Já está funcionando</p>
        <h2>{CASO.nome ? CASO.nome : `Uma lotérica do ${CASO.onde}`}</h2>
        <p className="lt-lead">Lotérica tradicional, de balcão cheio, que vendia bolão pelo WhatsApp quando dava tempo. Hoje a Maia atende por ela.</p>
        <ul className="lt-fatos">{CASO.fatos.map(f => <li key={f}>{f}</li>)}</ul>
        <p className="lt-citacao">"Hoje, 90% da minha empresa eu vendo aqui no celular."<small>Dono de uma das lotéricas que mais vendem bolão no Brasil, em Fortaleza, em entrevista ao BNLData (jun/2026).</small></p>
      </div></section>

      {/* 9. implantação */}
      <section className="faixa"><div className="miolo">
        <p className="lt-rot">Como funciona</p>
        <h2>Rápido, online, e a sua equipe aprova tudo.</h2>
        <ol className="lt-passos">
          <li><b>1. Uma conversa de 15 minutos</b><p>Você toca no botão, a Maia faz umas perguntas e marca uma ligação com o nosso time. A gente entende a sua lotérica e te passa como fica.</p></li>
          <li><b>2. A gente configura com a sua equipe</b><p>Tudo online. Os bolões, a chave Pix, o horário, o jeito de falar da lotérica. Não troca o número: a Maia entra no WhatsApp que vocês já usam.</p></li>
          <li><b>3. A equipe confere e a Maia começa</b><p>Antes de ligar, vocês testam e aprovam. Depois é só conferir os comprovantes.</p></li>
        </ol>
        <SoNaCondicao>
          <div className="lt-porque">
            <b>Por que a data importa</b>
            <p>A implantação leva uns dias, e a Virada vende até 31/12. Quem começa até uns 15 a 18/12 ainda pega a reta final, quando mais chega mensagem. Até sábado, 12/12, a implantação sai pela metade do preço.</p>
          </div>
        </SoNaCondicao>
        <Botao origem="como-funciona" />
      </div></section>

      {/* 10. perguntas */}
      <section className="faixa"><div className="miolo">
        <p className="lt-rot">Perguntas comuns</p>
        <h2>O que os donos perguntam.</h2>
        <div className="lt-faq">
          <details><summary>Isso é permitido?</summary><p>A Maia só atende e organiza a venda que a lotérica já faz: o bolão registrado na lotérica, pago por Pix na conta da lotérica e conferido pela sua equipe. Ela não faz aposta, não promete prêmio e só atende maiores de 18 anos.</p></details>
          <details><summary>Quem confere o Pix?</summary><p>A sua equipe. A Maia manda a chave Pix da lotérica, recebe o comprovante e passa pra equipe, com o nome, o CPF e a cota. Nenhum dinheiro passa pela Maia.</p></details>
          <details><summary>A Maia fala com a minha equipe?</summary><p>Fala. Pede a lista dos bolões de manhã, avisa quando chega comprovante e passa boleto, conta e outros serviços direto pra equipe. Quando alguém da equipe responde uma conversa, a Maia fica quieta nela.</p></details>
          <details><summary>Preciso trocar de número ou aprender um sistema?</summary><p>Não. A Maia entra no WhatsApp Business que a lotérica já usa. A equipe continua vendo e respondendo pelo celular, como sempre.</p></details>
          <details><summary>E se eu não gostar? Posso desligar?</summary><p>Pode, quando quiser. Você também pode pausar a Maia numa conversa ou num horário.</p></details>
          <details><summary>Quanto custa?</summary><p>Depende do tamanho da lotérica e do que você quer ligar. O nosso time te passa o valor na conversa de 15 minutos. <SoNaCondicao>Até 12/12, a implantação sai pela metade do preço.</SoNaCondicao></p></details>
        </div>
      </div></section>

      {/* 11. fim */}
      <section className="faixa lt-fim"><div className="miolo">
        <h2>Ainda dá tempo de vender a Mega da Virada.</h2>
        <p className="lt-grande">Você não precisa aprender nada. A Maia faz, sua equipe só confere.</p>
        <Contagem />
        <Botao origem="fim" />
      </div></section>

      <footer className="faixa lt-rodape"><div className="miolo">
        <p><b>Maia</b> é a IA de marketing da escola Carreira no Digital. Proibido para menores de 18 anos. A Maia não vende apostas: atende pela lotérica, que é quem vende e confere.</p>
        <p className="lt-fontes">Fontes: prêmio estimado da Mega da Virada 2026 e horário das apostas: Caixa Notícias (nov/2026) e Agência Brasil (03/11/2026). Fala do dono da lotérica de Fortaleza: BNLData (04/06/2026). Stories: imagens reais de uma lotérica cliente da Maia, com dados cobertos. Conversa e resumo: exemplos com dados fictícios.</p>
      </div></footer>

      {/* botão fixo no celular */}
      <div className="lt-fixo"><a className="lt-btn lt-btn-wa" href={WA} target="_blank" rel="noopener" data-origem="fixo"><Zap />Quero ver a Maia na minha lotérica</a></div>
    </main>
  )
}
