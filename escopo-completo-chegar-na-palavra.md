# Chegar na Palavra — Escopo e Especificação Geral do Projeto

**Documento de referência para desenvolvimento no Antigravity**  
**Versão:** 1.0  
**Status:** Planejamento / especificação inicial  
**Idioma do produto:** Português brasileiro  
**Nome do projeto:** Chegar na Palavra

> Este documento consolida o escopo e as decisões tomadas para a versão web do jogo. O arquivo original `descritivo-jogo-chegar-na-palavra.md` deve ser preservado no repositório como referência histórica e complementar. Este documento passa a ser a referência consolidada para a nova implementação. Em caso de divergência, seguir as decisões explícitas deste documento e registrar qualquer conflito para revisão, sem alterar silenciosamente as regras.

---

# 1. Visão do produto

Chegar na Palavra é um jogo de palavras do tipo **escada de palavras** (*word ladder*). O jogador recebe uma palavra inicial e uma palavra-alvo, ambas com a mesma quantidade de letras, e precisa transformar a primeira na segunda trocando exatamente uma letra por jogada.

Cada palavra intermediária deve ser válida no dicionário do jogo. O objetivo é alcançar a palavra-alvo usando o menor número de saltos possível, respeitando o limite de saltos definido pela dificuldade.

A aplicação será um jogo web independente, acessível por navegadores em computadores e dispositivos móveis. A primeira versão deve priorizar uma experiência simples: escolher a dificuldade, digitar a palavra inicial, sortear uma palavra-alvo compatível e jogar.

## 1.1 Objetivos do produto

- Oferecer uma experiência de jogo rápida, intuitiva e responsiva.
- Permitir que o jogador escolha a própria palavra inicial.
- Gerar automaticamente um destino válido e alcançável.
- Garantir que os desafios respeitem a dificuldade selecionada.
- Validar todas as jogadas com regras determinísticas.
- Calcular o menor caminho possível entre início e destino.
- Preparar a arquitetura para estatísticas, contas, rankings e modos adicionais.
- Utilizar IA como ferramenta auxiliar de curadoria e enriquecimento lexical, sem tornar o funcionamento do jogo dependente dela.

## 1.2 Princípios do projeto

1. **O motor do jogo é a fonte da verdade.** Regras, validações, caminhos e resultados são calculados pelo backend.
2. **A IA é auxiliar.** Nenhuma palavra pode ser aprovada exclusivamente por uma resposta de IA.
3. **Desafios precisam ser solucionáveis.** O sistema não pode oferecer um destino sem caminho válido dentro do limite de saltos.
4. **A experiência deve ser simples.** O jogador não deve precisar entender os algoritmos ou a infraestrutura.
5. **Arquitetura preparada para evolução.** A primeira versão não precisa implementar todos os recursos futuros, mas deve evitar decisões que impeçam sua inclusão.

---

# 2. Fluxo principal do jogador

O fluxo principal da primeira versão será:

1. O jogador acessa a página inicial.
2. Seleciona uma dificuldade.
3. Digita a primeira palavra.
4. Envia a palavra para validação.
5. O backend verifica se ela é aceita e se há destinos compatíveis naquela dificuldade.
6. Com a palavra inicial validada, o jogador solicita o sorteio da segunda palavra.
7. O sistema sorteia um destino válido, respeitando tamanho, dificuldade e limite de saltos.
8. O jogador pode sortear outra segunda palavra quantas vezes quiser, antes de iniciar.
9. A primeira palavra permanece inalterada durante novos sorteios de destino.
10. O jogador inicia a partida.
11. O jogo valida as jogadas e atualiza a escada e o contador.
12. A partida termina em vitória ou derrota por esgotamento do limite de saltos.

**Não haverá sorteio automático da primeira palavra na experiência definida para a primeira versão.** A primeira palavra será sempre digitada pelo jogador.

---

# 3. Dificuldades e limites

A dificuldade determina, no mínimo:

- Quantidade de letras das palavras.
- Limite máximo de saltos disponíveis na partida.
- Faixa de distância mínima recomendada para selecionar o destino.
- Critérios de qualidade/familiaridade das palavras usadas nos desafios.

## 3.1 Tabela inicial proposta

| Dificuldade | Letras | Limite de saltos |
|---|---:|---:|
| Fácil | 4 | 7 |
| Médio | 5 | 9 |
| Difícil | 6 | 11 |
| Expert | 7 | 13 |

Os limites acima são os valores iniciais aprovados como proposta de configuração. Devem ficar em configuração administrável, não espalhados ou fixados em componentes da interface.

## 3.2 Distância do desafio

O limite de saltos e a distância ótima são conceitos diferentes:

- **Limite de saltos:** máximo de jogadas que o jogador pode realizar antes de perder.
- **Distância ótima:** quantidade mínima de jogadas necessária para alcançar o destino, calculada pelo algoritmo BFS.

O destino sorteado deve ter distância ótima maior que zero e não superior ao limite de saltos da dificuldade.

As faixas de distância mínima recomendadas por dificuldade ainda precisam ser calibradas com o dicionário real. Não assumir que os limites de saltos são também as distâncias ótimas. A configuração deverá permitir definir faixas mínimas e máximas de distância por nível após testes.

## 3.3 Condições para aceitar um destino

Um destino só pode ser apresentado se:

- Tiver o mesmo número de letras da palavra inicial.
- For diferente da palavra inicial.
- Existir no dicionário aprovado.
- Estiver conectado à palavra inicial no grafo de palavras.
- Possuir caminho ótimo dentro do limite de saltos.
- Atender à faixa de distância configurada para a dificuldade.
- Não depender de palavras intermediárias excluídas ou bloqueadas.
- Atender aos critérios de qualidade lexical definidos para o nível.

Se não houver destinos suficientes para a palavra inicial e dificuldade escolhidas, informar isso claramente. Não reduzir silenciosamente a dificuldade nem entregar um desafio fora dos critérios.

---

# 4. Seleção e validação da primeira palavra

## 4.1 Entrada

A tela de preparação deve conter:

- Seletor de dificuldade.
- Campo para digitar a primeira palavra.
- Botão para validar/confirmar.
- Área de feedback de validação.
- Área reservada para exibir a palavra-alvo após o sorteio.

O campo deve aceitar entrada sem distinção entre maiúsculas e minúsculas. A interface deve exibir palavras em maiúsculas.

## 4.2 Validações

Ao enviar a primeira palavra, validar no backend:

1. Campo não vazio.
2. Apenas letras permitidas.
3. Quantidade de letras correspondente à dificuldade.
4. Existência no dicionário oficial do jogo.
5. Palavra não classificada como nome próprio, sigla, abreviação ou item bloqueado.
6. Existência de pelo menos um destino compatível com os critérios da dificuldade.

O frontend pode antecipar verificações simples, como campo vazio e tamanho, mas a validação definitiva sempre será do backend.

## 4.3 Mensagens sugeridas

| Situação | Mensagem |
|---|---|
| Campo vazio | Digite uma palavra. |
| Tamanho incorreto | A palavra precisa ter X letras para esta dificuldade. |
| Caracteres inválidos | Utilize somente letras. |
| Palavra inexistente | Essa palavra não está no dicionário do jogo. |
| Palavra não aceita | Essa palavra não é aceita no jogo. |
| Sem destinos compatíveis | Essa palavra é válida, mas não encontramos desafios compatíveis com esta dificuldade. Experimente outra palavra. |
| Palavra aceita | Palavra aceita! Agora você pode sortear o destino. |

O feedback deve aparecer próximo ao campo, sem depender de pop-ups intrusivos.

## 4.4 Normalização

- Comparação sem distinção entre maiúsculas e minúsculas.
- Normalizar Unicode.
- Tratar acentos de forma consistente: acento não deve ser considerado uma troca de letra.
- Aceitar entrada com ou sem acento quando houver correspondência inequívoca no dicionário.
- Preservar a grafia oficial para exibição.
- Não aceitar números, hífens, apóstrofos ou outros caracteres não previstos.
- A regra de acentuação deve ser aplicada igualmente à primeira palavra e às jogadas.

A normalização não pode criar colisões silenciosas entre palavras diferentes. A implementação deve manter uma chave normalizada e a forma lexical canônica.

---

# 5. Sorteio da segunda palavra

## 5.1 Comportamento

Depois que a primeira palavra for validada e houver destinos compatíveis:

- Habilitar o botão **Sortear palavra final**.
- Sortear aleatoriamente um destino elegível.
- Exibir a palavra-alvo.
- Habilitar **Sortear outra**.
- Habilitar **Iniciar jogo** somente quando houver um destino válido selecionado.

O jogador pode repetir o sorteio da segunda palavra quantas vezes desejar antes de iniciar.

## 5.2 Persistência da primeira palavra

- Sortear novamente altera somente a palavra-alvo.
- A palavra inicial não muda.
- A dificuldade não muda durante a seleção.
- Se o jogador editar a primeira palavra ou alterar a dificuldade, invalidar o destino selecionado e exigir nova validação e novo sorteio.
- Depois que a partida começar, a seleção fica bloqueada para aquela partida.

## 5.3 Aleatoriedade com qualidade

O sorteio deve ser aleatório dentro do conjunto de destinos elegíveis, e não aleatório dentro de todas as palavras do dicionário.

O sistema deve evitar, quando possível:

- Repetir imediatamente o mesmo destino ao sortear novamente.
- Sortear o mesmo par consecutivamente para o mesmo jogador/sessão.
- Apresentar palavras muito raras em dificuldades iniciais.
- Apresentar desafios com caminhos formalmente válidos, mas linguisticamente estranhos.

Não é necessário revelar o caminho ótimo antes da vitória.

---

# 6. Regras do jogo

1. A palavra inicial e a palavra-alvo possuem o mesmo número de letras.
2. Cada jogada deve alterar exatamente uma posição da palavra atual.
3. Todas as demais posições devem permanecer iguais.
4. A palavra resultante precisa existir no dicionário do jogo.
5. São aceitas classes lexicais previstas no dicionário, incluindo substantivos, adjetivos, advérbios e formas verbais conjugadas.
6. Não são aceitos nomes próprios, marcas, cidades, siglas, abreviações ou palavras bloqueadas.
7. Não é permitido adicionar ou remover letras.
8. Não é permitido rearranjar letras como anagrama.
9. Não é permitido repetir uma palavra já utilizada na escada da partida.
10. A partida é vencida quando a palavra atual for exatamente a palavra-alvo.
11. Cada jogada válida consome um salto.
12. A partida é perdida quando o limite de saltos é atingido sem alcançar o destino.
13. Desfazer uma jogada retorna à palavra anterior e não deve consumir um novo salto; a política de contagem deve ser consistente e testada. Recomenda-se que o contador represente o tamanho atual da escada menos a palavra inicial.
14. Reiniciar a partida mantém o mesmo par de palavras e restaura a escada e o contador.
15. O jogador pode desistir da partida.

## 6.1 Validação de jogada — ordem

1. Tamanho correto.
2. Exatamente uma posição diferente.
3. Existência no dicionário.
4. Palavra permitida pela política lexical.
5. Não repetição na escada.
6. Partida ainda ativa e limite de saltos disponível.

Se aprovada, a palavra é adicionada à escada e o contador é atualizado. Se for o destino, registrar vitória imediatamente.

## 6.2 Mensagens de erro sugeridas

- Tamanho errado: “A palavra precisa ter X letras.”
- Mais de uma letra diferente: “Você só pode trocar uma letra por vez.”
- Mesma palavra: “Essa já é a palavra atual.”
- Fora do dicionário: “Essa palavra não está no dicionário do jogo.”
- Palavra repetida: “Você já passou por essa palavra nesta partida.”
- Limite atingido: “Você utilizou todos os saltos disponíveis.”

Manter o texto digitado quando houver erro, para que o jogador possa corrigir sem recomeçar a entrada.

---

# 7. Motor de palavras e algoritmo

O motor do jogo deve ser independente da interface e testável sem navegador.

## 7.1 Grafo de palavras

- Cada palavra canônica do dicionário é um nó.
- Duas palavras são vizinhas quando têm o mesmo tamanho e diferem em exatamente uma posição.
- Construir ou carregar estruturas de vizinhança eficientes por tamanho de palavra.
- Considerar a normalização de acentos sem perder a grafia canônica.

## 7.2 Busca de menor caminho

Utilizar **BFS (busca em largura)** para encontrar a menor quantidade de saltos entre duas palavras em um grafo não ponderado.

O resultado do BFS deve ser utilizado para:

- Verificar se existe caminho.
- Calcular a distância ótima.
- Validar a elegibilidade do destino.
- Fornecer a solução para o sistema de dicas, quando implementado.
- Avaliar o desempenho do jogador.

## 7.3 Desempenho

Não executar uma busca completa e custosa no navegador a cada interação.

Preferências de implementação:

- Pré-processar vizinhanças por tamanho de palavra.
- Armazenar estruturas derivadas quando apropriado.
- Cachear resultados de caminhos recorrentes.
- Pré-gerar ou calcular destinos elegíveis no backend.
- Medir o tempo de geração e estabelecer limites.
- Nunca bloquear a interface enquanto o backend processa uma busca.

---

# 8. Dicionário e curadoria lexical

O dicionário é uma dependência central do produto.

## 8.1 Requisitos

A base deve contemplar português brasileiro e, conforme a fonte permitir:

- Substantivos.
- Adjetivos.
- Advérbios.
- Verbos e formas conjugadas.
- Palavras de uso cotidiano.
- Palavras com acentos e cedilha.
- Metadados de frequência ou familiaridade, se disponíveis.
- Classificação gramatical, se disponível.

Deve permitir excluir:

- Nomes próprios.
- Siglas.
- Abreviações.
- Marcas.
- Nomes de cidades e pessoas.
- Formas inválidas ou indesejadas.
- Palavras ofensivas ou inadequadas, conforme política editorial do produto.
- Palavras raras demais para os níveis mais acessíveis.

## 8.2 Licença e origem

Antes de escolher a fonte lexical:

1. Pesquisar bases abertas de português brasileiro.
2. Verificar licença de uso, redistribuição e uso comercial.
3. Documentar a origem e a licença no repositório.
4. Não copiar uma base sem verificar seus termos.
5. Manter o processo de importação reproduzível.
6. Permitir atualização da base sem alterar o código do motor.

A fonte definitiva do dicionário ainda é uma decisão pendente. Não presumir que qualquer lista encontrada na internet pode ser usada.

## 8.3 Dados lexicais

Cada entrada deve permitir, quando houver informação disponível:

- Forma canônica.
- Forma normalizada.
- Quantidade de letras.
- Classe gramatical.
- Frequência/familiaridade.
- Indicador de nome próprio.
- Indicador de bloqueio.
- Origem da entrada.
- Versão da base.

---

# 9. Uso de inteligência artificial

A IA será um serviço auxiliar de curadoria e enriquecimento do dicionário e dos desafios. Ela não será o motor de validação da partida.

## 9.1 Provedor inicial

Proposta inicial: **Google Gemini API**.

Alternativa futura: **NVIDIA NIM**, caso exista motivo técnico, financeiro ou operacional para migrar ou oferecer outro provedor.

A integração deve ficar atrás de uma camada de abstração de provedor, para que o restante do sistema não dependa diretamente do SDK de um fornecedor.

## 9.2 Usos permitidos para IA

- Sugerir classificação de palavras por familiaridade.
- Auxiliar na identificação de palavras raras ou obscuras.
- Sugerir categorias e metadados lexicais.
- Auxiliar na curadoria de listas.
- Sugerir combinações de desafios para análise posterior.
- Identificar possíveis problemas de qualidade para revisão administrativa.

## 9.3 Limites obrigatórios

A IA não pode:

- Aprovar uma palavra para jogada sem validação no dicionário oficial.
- Inventar palavras válidas.
- Decidir se uma jogada respeita a regra de uma letra.
- Calcular ou substituir o resultado oficial do BFS.
- Criar um desafio que não tenha sido validado pelo motor determinístico.
- Ser chamada obrigatoriamente durante cada jogada.

Toda sugestão da IA deve ser validada por código e, quando necessário, passar por revisão humana antes de entrar na base oficial.

## 9.4 Disponibilidade e custos

- A aplicação deve continuar funcionando se a API de IA estiver indisponível.
- Chamadas de IA devem ocorrer preferencialmente em processos administrativos ou de preparação, não no fluxo crítico de uma partida.
- Implementar limites de uso, logs e tratamento de erros.
- Não expor a chave da API no frontend.
- Armazenar credenciais apenas no backend, por variáveis de ambiente ou mecanismo seguro equivalente.
- Não enviar dados pessoais de jogadores ao provedor sem necessidade.
- Documentar consumo estimado e limites do provedor antes de ativar chamadas em produção.

---

# 10. Interface e experiência do usuário

A interface deve ter identidade visual própria e aparência de produto final.

## 10.1 Direção visual

Referências conceituais: Wordle, Termo e jogos modernos de palavras.

Características desejadas:

- Interface limpa, moderna e intuitiva.
- Tipografia legível.
- Palavras apresentadas em blocos/letras.
- Hierarquia clara entre palavra inicial, destino e escada.
- Feedback visual imediato.
- Animações discretas ao aceitar uma palavra.
- Tema claro e escuro, se viável sem comprometer o escopo principal.
- Layout responsivo para celular, tablet e desktop.
- Acessibilidade: contraste adequado, foco visível, navegação por teclado e rótulos acessíveis.

Não copiar marcas, logotipos ou identidade visual de outros jogos.

## 10.2 Tela inicial/preparação

Deve apresentar:

- Nome e identidade do jogo.
- Seleção de dificuldade.
- Explicação breve da quantidade de letras e saltos.
- Campo para digitar a primeira palavra.
- Botão de validar/confirmar.
- Feedback da validação.
- Botão para sortear a palavra-alvo, inicialmente desabilitado.
- Exibição do destino sorteado.
- Botão para sortear outro destino.
- Botão iniciar jogo, habilitado somente quando houver par válido.

## 10.3 Tela da partida

Deve apresentar:

- Palavra-alvo em destaque.
- Palavra inicial e escada completa.
- Palavra atual destacada.
- Campo para próxima palavra ou interação equivalente por letras.
- Contador de saltos utilizados e restantes.
- Indicador visual do limite.
- Botões: Enviar, Desfazer, Reiniciar e Desistir.
- Dica apenas se implementada e habilitada.
- Mensagens de validação sem apagar a entrada.
- Destaque da letra alterada na jogada aceita.

## 10.4 Tela de vitória

Deve apresentar:

- Mensagem de vitória.
- Escada completa.
- Quantidade de saltos utilizados.
- Distância ótima.
- Avaliação por estrelas.
- Botão para jogar novamente/novo desafio.
- Compartilhamento de resultado, quando implementado.

## 10.5 Tela de derrota

Deve apresentar:

- Mensagem de fim de jogo.
- Escada percorrida.
- Limite utilizado.
- Possibilidade de revelar a solução ótima, conforme decisão de produto.
- Opção para iniciar novo desafio.

---

# 11. Pontuação e avaliação

Avaliação inicial proposta:

- **3 estrelas:** quantidade de saltos igual à distância ótima.
- **2 estrelas:** vitória com até dois saltos acima da distância ótima.
- **1 estrela:** qualquer outra vitória dentro do limite permitido.

A avaliação deve ser calculada pelo backend, usando a distância ótima armazenada ou calculada pelo motor.

Não revelar a distância ótima ou caminho ótimo antes da vitória, salvo se uma mecânica de dica explicitamente conceder essa informação.

---

# 12. Modos e funcionalidades futuras

A primeira versão deve priorizar o fluxo principal de preparação e o modo de partida com limite de saltos.

A arquitetura deve permitir evolução para:

1. **Modo livre/cooperativo:** sem limite de tempo ou saltos, para jogar em conjunto no mesmo aparelho.
2. **Desafio diário:** par igual para todos os jogadores em determinada data.
3. **Contra o relógio:** limite de tempo.
4. **Versus local:** dois jogadores disputam o mesmo desafio.
5. **Multiplayer online:** salas e partidas entre jogadores.
6. **Contas de usuário:** cadastro, login e perfil.
7. **Histórico e estatísticas:** partidas, vitórias, médias e recordes.
8. **Ranking:** global, por período ou entre amigos.
9. **Conquistas:** metas e recompensas.
10. **Compartilhamento:** resultado sem revelar necessariamente a solução.

Esses recursos são expansões planejadas, não devem ser considerados implementados na primeira entrega.

---

# 13. Dicas — evolução futura

Possibilidades previstas:

- **Dica de próximo passo:** revela a próxima palavra de um caminho ótimo.
- **Dica de posição:** informa qual posição deve ser alterada, sem revelar a letra.
- **Dica lexical:** oferece uma pista sobre o significado ou classe gramatical de uma palavra intermediária.

O uso de dicas poderá reduzir estrelas ou ter limite por partida. A regra final deve ser definida antes da implementação desse módulo.

---

# 14. Painel administrativo — evolução planejada

Preparar a arquitetura para um painel de administração com:

- Consulta e busca de palavras.
- Ativação e bloqueio de palavras.
- Revisão de classificações sugeridas pela IA.
- Consulta de desafios.
- Criação ou desativação de desafios.
- Visualização de caminhos ótimos.
- Configuração das dificuldades.
- Configuração dos limites de saltos e faixas de distância.
- Consulta de estatísticas gerais.
- Gerenciamento de usuários, quando houver contas.

Ações administrativas devem exigir autenticação e autorização adequadas.

---

# 15. Arquitetura técnica proposta

## 15.1 Stack inicial

| Camada | Tecnologia proposta | Responsabilidade |
|---|---|---|
| Frontend | React + TypeScript | Interface web |
| Build | Vite | Desenvolvimento e build |
| Estilização | Tailwind CSS | Design responsivo |
| Componentes | shadcn/ui, quando adequado | Componentes reutilizáveis |
| Backend | Node.js + TypeScript + Fastify | API e regras de negócio |
| Banco | PostgreSQL | Dados persistentes |
| ORM | Prisma | Acesso e migrações do banco |
| Motor | Módulo TypeScript independente | Regras, grafo e BFS |
| IA | Gemini API inicialmente | Curadoria auxiliar |
| Containers | Docker + Docker Compose | Execução e implantação |
| Proxy/acesso | Cloudflare Tunnel | Acesso HTTPS externo |
| Código | GitHub | Versionamento |

As tecnologias são a proposta inicial. O Antigravity deve verificar compatibilidade, versões estáveis e requisitos atuais antes de configurar o projeto. Qualquer substituição deve ser justificada e documentada.

## 15.2 Separação de responsabilidades

- Frontend: apresentação e interação.
- Backend/API: validação autoritativa, partidas, seleção de destinos e resultados.
- Motor de jogo: lógica pura e testável, sem dependência de banco ou interface.
- Repositório lexical: consulta ao dicionário.
- Gerador de desafios: seleção de destinos elegíveis.
- Serviço de IA: integração desacoplada e não crítica.
- Banco: persistência de usuários, desafios e partidas, conforme a etapa de implantação.

## 15.3 Estrutura inicial sugerida do repositório

```text
chegar-na-palavra/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── features/
│   │   │   ├── pages/
│   │   │   ├── hooks/
│   │   │   └── services/
│   │   └── Dockerfile
│   │
│   └── api/
│       ├── src/
│       │   ├── modules/
│       │   │   ├── game/
│       │   │   ├── dictionary/
│       │   │   ├── challenges/
│       │   │   ├── ai/
│       │   │   ├── users/
│       │   │   └── statistics/
│       │   ├── core/
│       │   └── server.ts
│       └── Dockerfile
│
├── packages/
│   └── game-engine/
│       ├── src/
│       │   ├── validation/
│       │   ├── graph/
│       │   ├── pathfinding/
│       │   └── scoring/
│       └── tests/
│
├── database/
│   ├── migrations/
│   └── seeds/
│
├── dictionary/
│   ├── source/
│   ├── processed/
│   └── README.md
│
├── infrastructure/
│   ├── docker-compose.yml
│   └── nginx/
│
├── docs/
│   ├── SCOPE.md
│   ├── ARCHITECTURE.md
│   ├── GAME_RULES.md
│   ├── DICTIONARY.md
│   ├── DATABASE.md
│   └── DEPLOYMENT.md
│
├── .env.example
├── .gitignore
└── README.md
```

A estrutura pode ser ajustada se o agente encontrar uma organização melhor, desde que preserve a separação entre interface, API, motor e infraestrutura.

---

# 16. Banco de dados — modelo inicial

O esquema definitivo deve ser elaborado após validar o fluxo da primeira versão. Entidades previstas:

| Entidade/tabela | Finalidade |
|---|---|
| words | Palavras e metadados lexicais |
| word_neighbors ou estrutura derivada | Relações entre palavras, se persistidas |
| challenges | Pares de palavras e parâmetros do desafio |
| challenge_paths | Caminhos ótimos ou dados derivados, se necessário |
| games | Partidas realizadas |
| game_moves | Jogadas de cada partida |
| users | Contas de jogadores, em etapa futura |
| profiles | Dados de perfil, em etapa futura |
| daily_challenges | Desafios diários, em etapa futura |
| achievements | Catálogo de conquistas, em etapa futura |
| user_achievements | Conquistas por jogador, em etapa futura |

Não criar tabelas desnecessárias antecipadamente. Modelar a primeira versão de forma simples, com migrações versionadas e integridade referencial.

---

# 17. Hospedagem e infraestrutura

## 17.1 Modelo proposto

Hospedagem inicial em VPS própria, com serviços em containers Docker Compose.

Fluxo externo:

```text
Jogador
   |
   v
Domínio / DNS
   |
   v
Cloudflare
   |
   v
Cloudflare Tunnel na VPS
   |
   v
Frontend web
   |
   v
Backend/API
   |
   v
PostgreSQL + dados lexicais
```

O serviço de IA será acessado pelo backend por conexão de saída HTTPS. A chave nunca será enviada ao navegador.

## 17.2 Recursos de VPS — referência inicial

Para frontend, backend e PostgreSQL juntos, considerar como referência:

- 2 a 4 vCPU.
- 4 GB de RAM recomendados para uma instalação inicial confortável.
- 40 GB de SSD como referência inicial, ajustável ao tamanho do dicionário, logs e backups.
- Ubuntu 22.04 LTS ou versão LTS posterior suportada.
- Docker Engine e Docker Compose.
- Cloudflare Tunnel.

Esses números são estimativas de planejamento, não requisitos finais. Antes de escolher a VPS, medir recursos disponíveis, serviços já instalados, armazenamento, tráfego esperado e política de backup. Não contratar infraestrutura sem essa verificação.

## 17.3 Containers previstos

- `web`: aplicação frontend servida por servidor web adequado.
- `api`: backend Fastify.
- `postgres`: banco de dados.
- `cloudflared`: túnel Cloudflare, caso seja gerenciado nesse Compose.

Não adicionar Redis, filas, observabilidade complexa ou serviços extras sem necessidade demonstrada.

## 17.4 Segurança e operação

- Segredos em `.env` ou mecanismo seguro equivalente, nunca no Git.
- Arquivo `.env.example` sem credenciais reais.
- Banco não exposto diretamente à internet.
- API protegida por validação de entrada e limites de requisição.
- HTTPS externo via Cloudflare.
- Backups regulares do PostgreSQL e dos dados lexicais.
- Teste periódico de restauração.
- Logs sem chaves ou dados sensíveis.
- Atualizações de dependências e imagens Docker.
- Health checks dos serviços.

---

# 18. Segurança e integridade do jogo

- Toda validação relevante deve ocorrer no backend.
- Não confiar em contadores, palavras ou resultados enviados pelo frontend.
- A API deve verificar se a partida existe e está ativa.
- A API deve verificar se a palavra enviada é uma jogada legal a partir da palavra atual.
- A API deve impedir repetição de palavras na mesma partida.
- A API deve aplicar o limite de saltos no servidor.
- A API deve impedir alterações em partidas encerradas.
- Implementar rate limiting em endpoints públicos.
- Validar e limitar tamanho de todas as entradas.
- Proteger endpoints administrativos.
- Guardar a chave Gemini somente no servidor.
- Evitar que chamadas de IA alterem diretamente o dicionário de produção sem validação/revisão.

---

# 19. Testes e critérios de qualidade

## 19.1 Motor do jogo

Criar testes automatizados para:

- Palavra com tamanho incorreto.
- Nenhuma letra alterada.
- Exatamente uma letra alterada.
- Duas ou mais letras alteradas.
- Palavra inexistente.
- Palavra bloqueada.
- Palavra repetida.
- Vitória ao alcançar o destino.
- Limite de saltos atingido.
- Desfazer até a palavra inicial.
- Reiniciar mantendo o mesmo par.
- Normalização de caixa e acentos.
- BFS retornando o menor caminho.
- Ausência de caminho.
- Destino fora do limite da dificuldade.

## 19.2 Gerador de desafios

Testar:

- Destinos com mesmo tamanho.
- Destinos diferentes da origem.
- Destinos alcançáveis.
- Distância dentro dos limites configurados.
- Nenhum destino acima do limite de saltos.
- Re-sorteio sem alterar a origem.
- Ausência de destinos compatíveis.
- Distribuição e repetição de resultados.
- Comportamento com palavras de poucos vizinhos.

## 19.3 Interface

Utilizar Playwright para validar:

- Seleção de dificuldade.
- Digitação e validação da primeira palavra.
- Mensagens de erro.
- Liberação do sorteio somente após validação.
- Sorteio da segunda palavra.
- Re-sorteio apenas do destino.
- Bloqueio de iniciar sem par válido.
- Início e conclusão de partida.
- Layout mobile e desktop.
- Navegação por teclado e estados de foco.

## 19.4 Qualidade de entrega

Uma funcionalidade só deve ser marcada como concluída quando:

- Estiver implementada.
- Tiver testes relevantes.
- Estiver integrada ao fluxo real.
- Não possuir botões sem ação.
- Não apresentar erros conhecidos sem documentação.
- Tiver documentação atualizada quando necessário.

---

# 20. Fases de desenvolvimento

Executar em etapas pequenas, revisáveis e testáveis. Não tentar implementar o produto inteiro em uma única solicitação.

## Fase 0 — Planejamento técnico e validação de dependências

- Inspecionar o repositório e o ambiente.
- Preservar o documento original.
- Confirmar stack e versões.
- Pesquisar fontes lexicais e licenças.
- Avaliar recursos de hospedagem.
- Definir modelo inicial de dados.
- Documentar decisões e pendências.

**Critério de conclusão:** arquitetura e dependências documentadas, sem iniciar implantação irreversível.

## Fase 1 — Fundação do projeto e interface

- Criar estrutura do repositório.
- Configurar frontend e backend.
- Criar identidade visual.
- Criar tela de preparação.
- Criar tela de partida com estados demonstrativos claramente identificados.
- Implementar responsividade.
- Validar com Playwright.

**Critério de conclusão:** navegação visual funcional e arquitetura executável localmente.

## Fase 2 — Dicionário

- Selecionar fonte lexical após análise de licença.
- Criar processo de importação.
- Normalizar entradas.
- Classificar e bloquear palavras conforme política.
- Criar consultas por tamanho e palavra.
- Documentar atualização da base.

**Critério de conclusão:** dicionário local consultável e coberto por testes.

## Fase 3 — Motor do jogo

- Implementar validação de palavras.
- Implementar comparação de uma letra.
- Implementar controle de repetição.
- Implementar escada e contador.
- Implementar desfazer, reiniciar, vitória e derrota.
- Implementar grafo e BFS.
- Criar testes unitários e de integração.

**Critério de conclusão:** motor validado sem depender da interface ou de IA.

## Fase 4 — Gerador e seleção de desafios

- Implementar validação da primeira palavra.
- Encontrar destinos compatíveis.
- Aplicar tamanho, distância e limite de saltos.
- Implementar sorteio do destino.
- Implementar re-sorteio sem alterar a origem.
- Impedir início sem desafio válido.
- Tratar ausência de destinos.

**Critério de conclusão:** fluxo de preparação completo e confiável.

## Fase 5 — Integração da IA

- Criar interface de provedor de IA.
- Integrar Gemini em ambiente controlado.
- Implementar tarefas de curadoria.
- Validar saídas por regras determinísticas.
- Registrar consumo, erros e resultados.
- Garantir funcionamento sem IA.
- Manter possibilidade futura de NVIDIA NIM.

**Critério de conclusão:** IA auxiliar isolada e sem dependência no fluxo crítico.

## Fase 6 — Persistência e funcionalidades de jogador

- Persistir partidas.
- Salvar histórico e estatísticas.
- Avaliar modo sem cadastro.
- Preparar cadastro e perfis como evolução.
- Implementar avaliação por estrelas.

## Fase 7 — Recursos sociais e administrativos

- Painel administrativo.
- Desafio diário.
- Ranking.
- Conquistas.
- Compartilhamento.
- Versus local e, futuramente, multiplayer online.

## Fase 8 — Implantação

- Preparar Docker Compose de produção.
- Configurar variáveis de ambiente.
- Configurar domínio e Cloudflare Tunnel.
- Configurar PostgreSQL e volumes persistentes.
- Configurar backup e restauração.
- Executar testes de produção.
- Documentar operação e atualização.

---

# 21. Decisões já estabelecidas

| Tema | Decisão |
|---|---|
| Produto | Jogo web independente |
| Nome | Chegar na Palavra |
| Idioma | Português brasileiro |
| Primeira palavra | Sempre digitada pelo jogador |
| Sorteio da primeira palavra | Não haverá na experiência definida |
| Segunda palavra | Sorteada pelo sistema |
| Novo sorteio | Permitido somente para a segunda palavra |
| Primeira palavra em re-sorteio | Permanece inalterada |
| Validação inicial | Obrigatória, consultando o dicionário |
| Destino | Deve ser alcançável e compatível com a dificuldade |
| Motor de caminho | BFS |
| Fácil | 4 letras, limite de 7 saltos |
| Médio | 5 letras, limite de 9 saltos |
| Difícil | 6 letras, limite de 11 saltos |
| Expert | 7 letras, limite de 13 saltos |
| IA | Auxiliar, não autoritativa |
| IA inicial proposta | Gemini API |
| Alternativa futura | NVIDIA NIM |
| Funcionamento sem IA | Obrigatório |
| Hospedagem proposta | VPS própria |
| Containers | Docker Compose |
| Acesso externo | Cloudflare Tunnel |
| Banco proposto | PostgreSQL |
| Cadastro | Não obrigatório para o fluxo inicial; evolução futura |
| Multiplayer | Evolução futura, arquitetura preparada quando viável |

---

# 22. Pendências que exigem decisão ou validação

O Antigravity não deve inventar respostas para os itens abaixo. Deve pesquisar, apresentar opções e documentar recomendação antes de implementar decisões que afetem o produto.

1. **Fonte e licença do dicionário:** selecionar uma base adequada a português brasileiro e verificar redistribuição/uso comercial.
2. **Faixas de distância ótima:** definir, por dificuldade, distância mínima e máxima desejadas após medir a conectividade do dicionário real.
3. **Política lexical:** definir palavras ofensivas, regionalismos, flexões raras e critérios de frequência.
4. **Infraestrutura definitiva:** escolher a VPS somente após inventário dos recursos disponíveis e serviços existentes.
5. **Domínio:** definir o domínio/subdomínio definitivo.
6. **Persistência da primeira versão:** decidir quais dados serão salvos para jogadores sem cadastro e por quanto tempo.
7. **Política de dicas:** definir disponibilidade e impacto na pontuação antes de implementar.
8. **NVIDIA NIM:** avaliar somente se houver necessidade concreta; não é dependência da primeira versão.
9. **Desafio diário e multiplayer:** detalhar regras quando essas fases forem priorizadas.

---

# 23. Orientações de trabalho para o Antigravity

O Antigravity será utilizado como agente de execução do desenvolvimento.

## 23.1 Forma de trabalho

- Ler este documento integralmente antes de alterar o projeto.
- Ler também o documento original `descritivo-jogo-chegar-na-palavra.md`.
- Preservar ambos os documentos.
- Não começar a codificação antes de concluir a inspeção técnica e identificar pendências que bloqueiem decisões.
- Trabalhar por fases e entregas pequenas.
- Não implementar recursos futuros antecipadamente sem necessidade.
- Não substituir decisões deste documento sem registrar justificativa.
- Não afirmar que algo foi testado se não executou o teste.
- Não deixar funcionalidades fictícias ou botões sem ação.
- Priorizar soluções simples, sustentáveis e compatíveis com a infraestrutura proposta.
- Manter documentação e `.env.example` atualizados.
- Não versionar segredos, tokens, chaves de API ou arquivos de ambiente reais.

## 23.2 Skills disponíveis no ambiente de desenvolvimento

Quando disponíveis no ambiente do projeto, utilizar:

- `design-taste-frontend`: direção visual e qualidade de interface.
- `web-design-guidelines`: consistência, acessibilidade e boas práticas de interface.
- `Playwright CLI`: testes funcionais, navegação e validação responsiva.

Não presumir que uma skill está instalada se não puder ser encontrada no ambiente. Registrar indisponibilidade em vez de simular seu uso.

## 23.3 Relatório ao final de cada fase

Apresentar:

- O que foi implementado.
- Arquivos criados ou alterados.
- Decisões técnicas tomadas.
- Testes executados e resultados reais.
- Pendências e riscos.
- Próxima fase recomendada.

Não avançar automaticamente para uma fase que dependa de decisão do responsável pelo projeto.

---

# 24. Definição de sucesso da primeira versão jogável

A primeira versão jogável estará pronta quando um usuário conseguir:

1. Acessar o jogo pelo navegador.
2. Escolher uma dificuldade.
3. Digitar uma palavra inicial com a quantidade correta de letras.
4. Receber validação clara se a palavra não existir ou não for aceita.
5. Ser informado caso a palavra seja válida, mas não tenha destinos compatíveis.
6. Sortear uma palavra-alvo válida.
7. Sortear novamente somente a palavra-alvo, mantendo a origem.
8. Iniciar a partida apenas com um par válido.
9. Enviar palavras intermediárias e receber validação correta.
10. Desfazer e reiniciar conforme as regras.
11. Vencer ao alcançar o destino.
12. Perder ao esgotar o limite de saltos.
13. Ver o resultado, a escada percorrida e a avaliação.
14. Jogar em desktop e dispositivos móveis.
15. Continuar jogável mesmo se o serviço de IA estiver indisponível.

**Fim do documento.**
