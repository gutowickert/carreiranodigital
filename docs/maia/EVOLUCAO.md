# Evolução da Maia

Registro do que a Maia aprendeu a fazer, em português simples. A entrada mais nova fica em cima.

---

## 30/11/2026 · A Maia passa a puxar o material (manhã da lotérica)

Pedido do Guto para a Lotérica do Zart, feito de um jeito que serve pra qualquer negócio da Maia. Tudo vem **desligado** e liga por negócio, no cadastro: `meta.manha = { bolao: true, pauta: true }`.

### 1. Stories com aprovação (já estava pronto desde 28/11, ligado na lotérica em 30/11)
- Todo dia às 8h a Maia monta os stories de resultados e de próximos sorteios (dados do site da Caixa), nas cores oficiais de cada jogo, com o selo 18+.
- Quando a equipe manda a lista ou a foto dos bolões do dia, vira também o story do bolão do dia.
- Nada vai pro ar sozinho: a Maia manda as imagens pro dono com os botões "Postar" e "Agora não".

### 2. Pedido diário dos bolões (`lib/maia/pedido-boloes.ts`, liga com `manha.bolao`)
- Antes a Maia só esperava a equipe mandar a lista do dia. Agora ela **pede**.
- Nos dias em que o negócio abre (sem esse dado no cadastro: de segunda a sábado), às **7h45** ela manda pra equipe (sem equipe cadastrada, pro dono):
  "Bom dia! Me manda aqui a lista ou as fotos dos bolões de hoje? Com ela eu já atendo os clientes e monto o story do bolão do dia."
  (o final muda conforme o que está ligado: só promete o que faz.)
- Se a lista já chegou antes, não pede. Se até as **10h** ninguém mandou, lembra **uma vez**. Nunca repete no mesmo dia.
- Fora da janela de 24 h do WhatsApp, a mensagem espera na fila e sai o modelo aprovado `maia_novidades` ("novidades... o pedido da lista dos bolões de hoje"). Se a pessoa manda a lista antes de abrir a fila, o pedido guardado não sai mais.
- Pra acertar as 7h45 em ponto, o agendador do banco precisa do `db/maia-manha-cron.sql` (rota leve `/api/maia/manha`, aos 45 min). Sem ele, o pedido sai às 8h05 na rotina de hora em hora.

### 3. Pauta semanal de gravação (`lib/maia/pauta-semana.ts`, liga com `manha.pauta`)
- O feed tem 3 posts por semana (terça, quinta e sábado) e só usa foto e vídeo **reais** do negócio. Sem material, não tem post. Agora a Maia diz o que gravar.
- **Quinta às 9h** ela manda pro dono e pra equipe a pauta da **semana seguinte**: pra cada post, o dia, o formato (vídeo curto, foto ou 4 fotos pra carrossel), **o que gravar**, **como** (duração, celular em pé, luz, som) e **por quê**.
- Quando chega foto ou vídeo pelo WhatsApp ou pelo painel, a Maia marca o item da pauta como recebido (o carrossel fecha com 4 fotos).
- **Segunda às 10h** lembra uma vez o que ainda falta.
- Cada post é montado **na véspera** (segunda pro de terça, quarta pro de quinta, sexta pro de sábado), às 9h, com o material que chegou pra ele. Se não chegou nada, usa o melhor que tem e avisa a equipe. Continua passando pela revisão da equipe e pelo 👍 do dono antes de publicar.
- Com a pauta ligada, a grade de quinta às 10h deixa de montar a semana inteira daquele negócio de uma vez.
- Antes de mandar, uma trava confere: nada de valor em reais que não esteja no cadastro, nada de promessa ("garantido", "vai ganhar") e, em negócio de jogo, nada de "o que mais sai", chance maior ou "a gente avisa quem ganhou". Se a IA errar duas vezes, a pauta não sai e a equipe é avisada.
- Na mão, pelo painel de operação: ação `pauta_semana` (`semana: "proxima"` ou `"esta"`, `previa: true` pra só ver o texto). A de "esta" é a pauta curta extra, só com os dias que ainda vêm.

### 4. Estudo do histórico do Instagram (`lib/maia/ig-historico.ts`)
- Antes de sugerir, a Maia lê os últimos ~60 posts do Instagram do negócio (curtidas e comentários; alcance, salvos e compartilhamentos quando a permissão deixa) e guarda um resumo por 7 dias.
- O resumo traz: os formatos usados e quanto cada um engaja, os 5 posts que mais engajaram, o que saiu nas últimas 3 semanas, o assunto que se repete e engaja pouco, o formato nunca usado e se terminar a legenda com pergunta gera comentário.
- **O que aprendemos com o Instagram da lotérica (18 posts de 11/11 a 30/11)**, e que virou regra geral da pauta pra todo negócio:
  - O melhor de longe foi o **Rodrigo explicando** (a tabela da Caixa, 70 curtidas e 8 comentários). Gente explicando ou mostrando rende mais que oferta pura. Regra: pelo menos 1 dos 3 posts usa o formato e o jeito que mais engajou, **num ângulo novo**, e o "por quê" diz em qual post se apoia.
  - "Saiu aqui!" (prêmio pago) saiu 5 vezes em 15 dias com 3 a 10 curtidas, e a oferta de bolão em foto com lista de cotas ficou entre 3 e 5. Regra: **assunto repetido e fraco fica fora do feed**; foto de oferta com lista de preço é coisa de story.
  - A lotérica nunca usou carrossel. Regra: **formato nunca usado é testado** uma vez por semana quando couber.
  - O post que terminou com pergunta ("E tu, já escolheu o teu?") teve mais comentários. Regra: **terminar com uma pergunta simples** quando couber.
  - E sempre: **não repetir tema nem ângulo das últimas 3 semanas**.

### Ajustes que vieram junto
- A conversa de cada pessoa da equipe no número da Maia agora abre a janela de 24 h quando ela escreve, e recebe o que estava guardado pra ela. Antes só a conversa do dono abria.
- O modelo `maia_novidades` que chama alguém fora da janela passou a contar o limite de 6 h **por conversa** (antes um aviso pra equipe segurava o do dono) e chama a pessoa pelo nome dela.
