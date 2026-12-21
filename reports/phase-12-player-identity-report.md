# Relatório — Fase 12: Identidade dos Jogadores e Preparação Multiplayer

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras`)  
**Status:** Concluída (modelagem `Player` e migration local, módulo de identidade com token criptográfico e hash SHA-256, rotas REST isoladas do painel admin, integração completa no frontend, documentação de salas para Fases 13–14, testes reais no PostgreSQL + Playwright Desktop/Mobile e build aprovados).

---

## 1. Auditoria da Arquitetura

A auditoria sobre `apps/api/src/server.ts`, `apps/api/src/app.ts`, `apps/api/src/modules/ai/adminAuth.ts` e `apps/api/prisma/schema.prisma` confirmou:

- As partidas individuais (`Game`, `Challenge`, `GameMove`) são persistidas via `PrismaGameStore` sem vínculo de usuário, permitindo preservar 100% do comportamento individual sem alterações destrutivas.
- A autenticação administrativa usa `ADMIN_API_KEY` + cookie `HttpOnly` (`chegar_admin_session`), devendo permanecer completamente isolada da identidade de jogadores.
- O navegador já utiliza `localStorage` para preferências de tutorial e áudio, sendo o local adequado para armazenar o token opaco de identidade do jogador.

---

## 2. Decisões de Identidade

- **Sem cadastro tradicional:** não exige e-mail, senha ou dados pessoais.
- **Identificador único (`id`):** UUID v4 persistente gerado no banco (`@default(uuid())`).
- **Perfil simples:** `nickname` (2 a 24 caracteres, normalizado com `trim` e colapso de espaços internos, aceitando letras Unicode, números, espaço, `-` e `_`) e `avatarId` (8 opções padronizadas: `owl`, `fox`, `cat`, `dog`, `rabbit`, `bear`, `panda`, `star`).
- **Independência de sessão/rede:** não depende de `socket.id`, IP ou cookies temporários.

---

## 3. Segurança dos Tokens

- **Geração:** `crypto.randomBytes(32).toString('base64url')` (256 bits de entropia criptográfica).
- **Armazenamento no banco:** apenas `tokenHash` (`SHA-256` hex via `hashPlayerToken`), indexado com `@unique`. O token original nunca é persistido no PostgreSQL nem retornado após o registro (`GET /me` e `PATCH /me` retornam apenas `PublicPlayer`).
- **Logs:** `req.headers["x-player-token"]` e `req.headers.authorization` são redigidos no logger do Fastify.
- **Proteção contra impersonação:** `PATCH /api/v1/players/me` identifica o jogador exclusivamente pelo hash do token autenticado, ignorando qualquer `id` enviado no corpo da requisição.
- **Isolamento administrativo:** tokens de jogador não autenticam rotas `/api/v1/admin/*`.
- **Limitação e estratégia futura de recuperação:** como o token reside apenas no dispositivo do usuário, a perda definitiva do `localStorage` implica criação de nova identidade; em fases futuras pode-se adicionar código opcional de transferência entre dispositivos sem alterar o modelo atual.

---

## 4. Modelagem Prisma

Adicionado em `apps/api/prisma/schema.prisma`:

- `Player` (`id`, `tokenHash @unique`, `nickname`, `avatarId`, `createdAt`, `updatedAt`, `lastSeenAt` com índice `@@index([lastSeenAt])`).
- Mantido sem relacionamento com `Game` nesta fase, preservando integralmente o fluxo individual existente.

---

## 5. Migration Criada

- Criada localmente: `apps/api/prisma/migrations/20261221010000_add_player_identity/migration.sql`.
- Aplicada **apenas no PostgreSQL local (`localhost:5432`)** para validação real da persistência; **não** aplicada na VPS/produção.

---

## 6. Endpoints Implementados

Módulo `apps/api/src/modules/players/` (`playerAuth.ts`, `playerStore.ts`, `playerRoutes.ts`):

- `POST /api/v1/players/register` (rate limit de 30 req/min por IP): valida apelido e avatar, cria `Player`, retorna `201` com `{ player, token }` (token exibido uma única vez).
- `GET /api/v1/players/me`: exige `Authorization: Bearer <token>` ou `x-player-token`, atualiza `lastSeenAt` e retorna `{ player }` (401 `PLAYER_TOKEN_MISSING` / `PLAYER_TOKEN_INVALID` quando ausente/inválido).
- `PATCH /api/v1/players/me`: atualiza `nickname` e/ou `avatarId` do titular do token e retorna `{ player }`.

---

## 7. Alterações no Frontend

- `apps/web/src/services/playerApi.ts`: cliente REST e persistência do token em `localStorage` (`chegar_player_token`).
- `apps/web/src/components/PlayerAvatar.tsx`: 8 avatares padronizados com ícones `lucide-react` e paletas distintas.
- `apps/web/src/components/PlayerProfileModal.tsx`: modal de primeiro acesso (criação de perfil) e edição de perfil.
- `apps/web/src/App.tsx`: recuperação automática no carregamento, chip de avatar + apelido no cabeçalho para edição rápida e sequenciamento limpo com o `TutorialModal`.

---

## 8. Estratégia Futura de Salas

Documentada em `docs/multiplayer-rooms-architecture.md` para orientar as Fases 13 e 14:

- Proposta de modelagem Prisma para `Room`, `RoomPlayer` e `RoomMove`.
- Código de sala com 5 caracteres não ambíguos (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), link de convite e QR Code SVG local.
- Host com controle de configurações, estado autoritativo no backend, `turnVersion` para concorrência, reconexão via `Player.id` + token, e arquitetura **REST + SSE** (mantendo WebSocket como alternativa futura).

---

## 9. Testes Realizados

- **`npm test`:**
  - `@chegar/game-engine`: **20/20** aprovados.
  - `@chegar/api`: **25/25** aprovados, incluindo `tests/players.test.ts` com validação de regras, proteção contra impersonação, isolamento de rotas admin e **persistência real no PostgreSQL (`localhost:5432`) com reinicialização de `PrismaClient`**.
- **`npx playwright test` (12/12 aprovados em `30,6s`):**
  - `e2e/game-flow.spec.ts` (5 cenários × Desktop e Mobile): fluxo completo, vitória contra PostgreSQL, modo personalizado, tutorial/áudio/contraste/overflow e **identidade do jogador (primeiro acesso, reload, edição de perfil, persistência e continuidade do jogo individual)**.
  - `e2e/admin-flow.spec.ts` (Desktop e Mobile).

---

## 10. Resultados Desktop e Mobile

- `chromium-desktop`: **6/6 testes E2E aprovados** (5 jogo + 1 admin).
- `chromium-mobile` (`Pixel 5`): **6/6 testes E2E aprovados** (5 jogo + 1 admin).

---

## 11. Build

- `npm run build`: aprovado com código de saída `0` (`@chegar/game-engine`, `@chegar/api`, `@chegar/web`).

---

## 12. Pendências

- Nenhuma pendência funcional para a Fase 12. As funcionalidades de criação de salas, convites e partidas por turnos ficam reservadas às Fases 13 e 14 conforme o escopo.

---

## 13. Confirmação de Preservação de Produção

Confirma-se explicitamente que:
- **Nenhuma** funcionalidade multiplayer, sala ou turno foi implementada nesta fase.
- O dicionário, o `game-engine` e o fluxo individual permanecem preservados.
- **Nenhuma** migration foi aplicada na VPS ou banco de produção, e **nenhum** deploy foi executado.
