# Descritivo do jogo — “Chegar na Palavra”

## 1. Conceito

“Chegar na Palavra” é um jogo de palavras do tipo **escada de palavras** (*word ladder*). O jogador recebe uma **palavra inicial** e uma **palavra-alvo**, com o mesmo número de letras, e precisa transformar a primeira na segunda mudando **uma letra por vez**. Cada palavra intermediária precisa ser uma palavra válida em português. Não há tabuleiro nem peças: o jogo inteiro é a sequência de palavras formada entre o início e o alvo, chamada aqui de **escada**.

A diversão vem de duas fontes: achar o caminho (raciocínio e vocabulário) e as palavras inesperadas que aparecem no meio dele.

## 2. Objetivo

Chegar exatamente à palavra-alvo a partir da palavra inicial, usando o menor número de passos possível.

## 3. Elementos do jogo

- **Palavra inicial**: ponto de partida da escada. É dada pelo jogo.
- **Palavra-alvo**: destino final. É dada pelo jogo e tem o mesmo número de letras da inicial.
- **Escada**: lista ordenada de palavras já jogadas, começando pela inicial. Cada nova palavra válida é acrescentada ao final.
- **Palavra atual**: última palavra da escada. É a partir dela que a próxima jogada é feita.
- **Passo (jogada)**: troca de exatamente uma letra da palavra atual, gerando uma nova palavra.
- **Contador de passos**: quantas trocas já foram feitas na partida.
- **Dicionário**: conjunto de palavras válidas em português usado para validar cada jogada.

## 4. Regras formais

1. A palavra inicial e a palavra-alvo têm sempre o **mesmo número de letras**.
2. Em cada jogada, o jogador propõe uma nova palavra que deve diferir da palavra atual em **exatamente uma posição** (uma letra trocada por outra letra diferente). Todas as demais posições permanecem iguais.
3. A nova palavra precisa **existir no dicionário** do jogo. Valem substantivos, adjetivos, advérbios e **formas de verbo conjugado** (ex.: SOMO, SOME, COME, LIGO), como acontece no reel.
4. **Não valem**: palavras inventadas, nomes próprios (pessoas, cidades, marcas), siglas e abreviações.
5. Não é permitido **adicionar ou remover letras** (o tamanho da palavra nunca muda), nem apenas **rearranjar** as letras existentes (anagrama não é jogada válida, a menos que resulte de uma única troca de letra e seja palavra válida — na prática, rearranjo puro muda mais de uma posição e é rejeitado pela regra 2).
6. Não é permitido repetir uma palavra que **já esteja na escada** da partida atual (evita loops infinitos).
7. A partida termina em **vitória** quando a palavra atual for exatamente a palavra-alvo.
8. Quanto **menos passos**, melhor o desempenho. Não existe número máximo de passos por padrão; o limite só aparece em modos específicos (contra o relógio, limite de passos).
9. O jogador pode **desfazer** a última jogada (voltar um passo na escada) quantas vezes quiser, sem penalidade no modo livre. Desfazer não conta como passo.
10. Se o jogador travar, pode pedir **dica** (ver seção 10) ou **reiniciar** a partida com o mesmo par de palavras.

## 5. Validação de uma jogada

Ao propor uma palavra, o jogo verifica, nesta ordem:

1. **Tamanho**: tem o mesmo número de letras da palavra atual? Se não, rejeita.
2. **Diferença de uma letra**: comparando posição a posição com a palavra atual, exatamente **uma** posição é diferente? Se forem zero (mesma palavra) ou duas ou mais, rejeita.
3. **Existência**: a palavra está no dicionário? Se não, rejeita.
4. **Repetição**: a palavra já aparece na escada? Se sim, rejeita.

Se passar nas quatro verificações, a palavra entra na escada, o contador de passos aumenta em 1 e, se ela for a palavra-alvo, a partida é vencida.

### Mensagens de erro sugeridas

- Tamanho errado: “A palavra precisa ter {n} letras.”
- Mais de uma letra diferente: “Você só pode trocar uma letra por vez.”
- Mesma palavra: “Essa já é a palavra atual.”
- Fora do dicionário: “{PALAVRA} não está no dicionário do jogo.”
- Repetida na escada: “Você já passou por {PALAVRA} nesta partida.”

## 6. Acentos, caixa e caracteres

- O jogo exibe as palavras em **maiúsculas**, sem distinção de caixa na entrada.
- **Decisão recomendada para acentos**: aceitar a palavra com ou sem acento, normalizando a comparação (Á = A, É = E, Ç = C etc.), mas exibir a forma oficial do dicionário. Isso evita frustração com teclado e mantém a regra de “uma letra por vez” simples: trocar A por Á não conta como troca de letra.
- Apenas letras de A a Z (com acentos normalizados) são aceitas; hífen, apóstrofo e números não entram.

## 7. Exemplos completos

Nos exemplos, a letra trocada em cada passo está em **negrito** na palavra resultante.

### 7.1 Exemplos do reel

**Desafio 1 — SINO → FOME (5 passos)**

| Passo | Palavra | O que mudou |
|---|---|---|
| Início | SINO | — |
| 1 | S**O**NO | I → O na 2ª posição |
| 2 | SO**M**O | N → M na 3ª posição |
| 3 | SOM**E** | O → E na 4ª posição |
| 4 | **C**OME | S → C na 1ª posição |
| 5 | **F**OME | C → F na 1ª posição (alvo alcançado) |

Repare que o caminho passa por verbos conjugados (SOMO, SOME, COME) e que, no passo 4, a palavra COME ainda está “longe” do alvo na primeira letra — nem todo passo aproxima visualmente do destino.

**Desafio 2 — LADO → FIGO (3 passos)**

| Passo | Palavra | O que mudou |
|---|---|---|
| Início | LADO | — |
| 1 | L**I**DO | A → I na 2ª posição |
| 2 | LI**G**O | D → G na 3ª posição |
| 3 | **F**IGO | L → F na 1ª posição (alvo alcançado) |

LIDO e LIGO são as “palavras-ponte” que destravam o caminho.

**Desafio 3 — FONTE → VINHO (5 passos)**

| Passo | Palavra | O que mudou |
|---|---|---|
| Início | FONTE | — |
| 1 | **P**ONTE | F → P na 1ª posição |
| 2 | PONT**O** | E → O na 5ª posição |
| 3 | P**I**NTO | O → I na 2ª posição |
| 4 | PIN**H**O | T → H na 4ª posição |
| 5 | **V**INHO | P → V na 1ª posição (alvo alcançado) |

### 7.2 Exemplos adicionais (4 letras)

**CASA → SOPA (4 passos)**
CASA → CA**M**A → CA**P**A → C**O**PA → **S**OPA

**BOLA → FACA (3 passos)**
BOLA → B**A**LA → **F**ALA → FA**C**A

**FACA → NADO (3 passos)**
FACA → FA**D**A → **N**ADA → NAD**O**

**MATO → DATA (3 passos)**
MATO → **P**ATO → PAT**A** → **D**ATA

### 7.3 Exemplos adicionais (5 e 6 letras)

**CARRO → BARCO (2 passos)**
CARRO → **B**ARRO → BAR**C**O

**PORTA → PONTE (2 passos)**
PORTA → PO**N**TA → PONT**E**

**JANELA → CANETA (2 passos)**
JANELA → **C**ANELA → CANE**T**A

### 7.4 Jogadas inválidas (a partir de SINO, alvo FOME)

| Tentativa | Por que é inválida |
|---|---|
| SINO → FOME | Mudou 4 letras de uma vez (regra 2) |
| SINO → SONOS | Adicionou uma letra; tamanho mudou (regra 5) |
| SINO → NISO | Rearranjo de letras e palavra inexistente (regras 3 e 5) |
| SINO → SINO | Nenhuma letra mudou (regra 2) |
| SONO → SINO (voltando) | SINO já está na escada; use “desfazer” em vez disso (regra 6) |
| SINO → SIMO | Palavra inexistente no dicionário (regra 3) |

## 8. Fim de partida e pontuação

- **Vitória**: ao alcançar a palavra-alvo, o jogo mostra o total de passos, o caminho percorrido (a escada completa) e a avaliação.
- **Caminho ótimo**: menor número de passos possível entre inicial e alvo, calculado pelo jogo (ver seção 11). Serve de referência para a avaliação, mas não precisa ser revelado antes da vitória.
- **Avaliação sugerida** (estrelas):
  - 3 estrelas: passos = caminho ótimo.
  - 2 estrelas: passos até ótimo + 2.
  - 1 estrela: qualquer vitória acima disso.
- **Derrota**: só existe nos modos com limite (tempo esgotado ou limite de passos estourado). No modo livre, a partida só termina em vitória ou desistência.

## 9. Modos de jogo

1. **Livre / cooperativo** (como no reel): sem cronômetro nem limite; ideal para jogar em dupla no mesmo aparelho, pensando junto. Desfazer e dicas liberados.
2. **Desafio diário**: um par de palavras por dia, igual para todos os jogadores; resultado compartilhável (passos usados e estrelas).
3. **Contra o relógio**: cronômetro de 2 ou 3 minutos por desafio; vitória antes do tempo acabar, derrota se o tempo zerar.
4. **Limite de passos**: vencer em no máximo X passos (ex.: caminho ótimo + 2). Estourou, perdeu.
5. **Versus local**: dois jogadores resolvem o mesmo par alternadamente ou em paralelo; ganha quem usar menos passos (desempate pelo tempo).

## 10. Dicas

- **Dica de próximo passo**: revela a próxima palavra de um caminho ótimo a partir da palavra atual. Custo sugerido: +1 passo no contador ou perda de uma estrela.
- **Dica de posição**: indica qual posição trocar, sem dizer a letra. Custo menor ou gratuito, com limite por partida (ex.: 3).
- Dicas nunca são obrigatórias e não aparecem sozinhas; o jogador pede quando travar.

## 11. Geração e escolha dos desafios

Para o jogo funcionar bem, cada par (inicial, alvo) precisa ter pelo menos um caminho válido. Forma recomendada de gerar:

1. Montar um **grafo de palavras**: cada palavra do dicionário é um nó; duas palavras são ligadas se diferem em exatamente uma letra.
2. Escolher a palavra inicial e sortear o alvo entre as palavras alcançáveis a uma **distância mínima** definida pela dificuldade (ver seção 12), usando busca em largura (BFS) para conhecer o caminho ótimo.
3. Evitar pares cuja única solução passe por palavras muito raras ou obscuras — preferir caminhos em que todas as palavras intermediárias sejam de uso comum.
4. Guardar, para cada desafio, o caminho ótimo encontrado: ele alimenta a avaliação por estrelas e o sistema de dicas.

## 12. Níveis de dificuldade

| Nível | Letras | Distância ótima sugerida | Perfil |
|---|---|---|---|
| Fácil | 4 | 3 a 4 passos | Palavras muito comuns |
| Médio | 4 ou 5 | 4 a 6 passos | Vocabulário cotidiano |
| Difícil | 5 | 6 a 8 passos | Exige verbos conjugados e pontes menos óbvias |
| Expert | 6 | 5+ passos | Palavras longas, menos vizinhos no grafo |

Observação: palavras de 4 letras têm muitos vizinhos e são bem mais fáceis; com 5 letras o vocabulário necessário cresce bastante, como se vê no desafio FONTE → VINHO do reel.

## 13. Fluxo de telas (descritivo funcional)

1. **Tela inicial**: nome do jogo, escolha de modo e dificuldade, botão “Jogar”. No desafio diário, mostra a data e se já foi concluído.
2. **Tela de partida**:
   - Palavra-alvo em destaque no topo.
   - Escada com todas as palavras já jogadas, em ordem, com a palavra atual destacada.
   - Campo de entrada para a próxima palavra (ou edição direta tocando nas letras da palavra atual).
   - Contador de passos e, conforme o modo, cronômetro ou limite restante.
   - Botões: **Enviar**, **Desfazer**, **Dica**, **Reiniciar**, **Desistir**.
   - Feedback imediato de erro (mensagens da seção 5) sem apagar o que foi digitado.
   - Destaque visual da letra trocada a cada passo aceito.
3. **Tela de vitória**: escada completa, passos usados, caminho ótimo, estrelas, botões “Próximo desafio” e “Compartilhar resultado”.
4. **Tela de derrota** (modos com limite): mostra até onde o jogador chegou e, opcionalmente, um caminho possível até o alvo.

## 14. Casos de borda

- Jogador propõe a palavra-alvo antes de ela ser alcançável em um passo: é apenas uma jogada comum; vale se passar nas validações, e nesse caso vence na hora.
- Palavra atual sem nenhum vizinho válido além dos já usados: o jogador deve desfazer passos ou pedir dica; o jogo não encerra a partida automaticamente.
- Dicionário sem a palavra que o jogador conhece: mensagem de erro padrão; considerar um dicionário amplo de português brasileiro, incluindo conjugações verbais comuns.
- Desfazer até a palavra inicial: permitido; a escada volta a ter só a inicial e o contador zera.
- Reiniciar mantém o mesmo par inicial/alvo e limpa escada, contador e dicas usadas.

## 15. Resumo das regras em uma frase

Transforme a palavra inicial na palavra-alvo trocando **uma letra por vez**, sempre formando **palavras reais** do mesmo tamanho, no **menor número de passos** que conseguir.
