# Relatório — Fase 17: Publicação no GitHub e Deploy em Produção na VPS01

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras` → `/opt/chegar-na-palavra`)  
**Domínio Público:** `https://palavra.matheusgabsilva.digital`  
**Status:** **CONCLUÍDA COM SUCESSO**

---

## 1. Sequência Executada (GitHub → VPS01)

1. **Auditoria Local e Correção de `.gitignore` / `.dockerignore`:**
   - Em `.gitignore`, adicionada a exceção `!dictionary/source/frequency-words/pt_br_50k.txt` para garantir que o corpus de frequência pt-BR fosse versionado (antes bloqueado por `dictionary/source/**/*.txt`).
   - Verificado que nenhum `.env`, secret, backup, `.dump` ou `test-results/` estava rastreado.
2. **Testes e Build Locais Pré-Commit:**
   - `npm test`: `@chegar/game-engine` **20/20** aprovados; `@chegar/api` **28/28** aprovados.
   - `npm run build`: aprovado (`game-engine`, `api`, `web`).
3. **Commit e Push para o GitHub (`https://github.com/matheusgabsilva/palavra.git`):**
   - Commit principal das Fases 8–16: `bc4e3ab8e319c4b9b22e131b528645247b0d5cbd` (`bc4e3ab`).
   - Correção em `.dockerignore` (`!dictionary/source/frequency-words`) detectada no primeiro build da imagem API: **`532ac736bd72f6f4e54dec2252fd5514195501c7`** (`532ac73`).
   - **Commit exato publicado e ativo na VPS01:** `532ac736bd72f6f4e54dec2252fd5514195501c7`.
4. **Backup Integral e Validação na VPS01 (Antes das Migrations):**
   - Diretório: `/opt/chegar-na-palavra/backups/2026-12-21_1435/`
   - Arquivos: `cnp_pre_f17.dump` (`4,8 MB`, formato custom `pg_dump -Fc`, validado com `pg_restore --list` listando 74 entradas TOC), `.env.bak` e `docker-compose.vps01.yml.bak`.
   - Contagens pré-release registradas no `cnp-postgres`: `Word = 507.535`, `WordCuration = 0`, `AdminAuditLog = 0`, `Game = 16`.
5. **Atualização do Código e Build na VPS01:**
   - `git pull origin main` em `/opt/chegar-na-palavra` confirmado em `532ac736bd72f6f4e54dec2252fd5514195501c7`, sem sobrescrever `.env` nem `infrastructure/docker-compose.vps01.yml`.
   - Build das imagens `chegar-na-palavra-api` e `chegar-na-palavra-web` concluído com sucesso (`COPY dictionary/source/frequency-words` validado).
6. **Migrations Incrementais (`prisma migrate deploy`):**
   - Aplicadas as 4 migrations pendentes sem `prisma db push` e sem `docker compose down -v`:
     - `20261221000000_add_word_familiarity_tier`
     - `20261221010000_add_player_identity`
     - `20261221020000_add_multiplayer_rooms`
     - `20261221030000_add_multiplayer_turns`
   - Contagens pós-migration confirmadas: `Word = 507.535`, `WordCuration = 0`, `AdminAuditLog = 0`, `Game = 16`, `_prisma_migrations = 5`.
7. **Atualização dos Containers e Healthchecks:**
   - Recriados apenas `cnp-api` e `cnp-web` (`up -d --no-deps api web`), mantendo `cnp-postgres` e demais serviços da VPS01 intactos.
   - Todos os 3 containers (`cnp-api`, `cnp-web`, `cnp-postgres`) reportaram status `healthy`.

---

## 2. Validações em Produção (`https://palavra.matheusgabsilva.digital`)

- `GET /healthz`: `200 ok`.
- `GET /`: `200` (HTML servido com `"Chegar na Palavra"`).
- `GET /api/v1/difficulties`: `200` com as 4 dificuldades oficiais.
- `POST /api/v1/challenges/validate-custom`:
  - `LADO -> FIGO` (`facil`): `200`, `valid: true`.
  - `CARRO -> DIPSO` (`medio`): `422`, `WORD_TOO_RARE` (confirmando o corpus `pt_br_50k.txt` ativo em produção).
- **Smoke Test Multiplayer + SSE pelo Domínio Público HTTPS:**
  - Registro de 2 jogadores, criação de sala (`ZX98Y`), entrada do 2º jogador, início de partida (`CAMA -> MACA`) e recebimento imediato de `event: game_snapshot` (`HTTP 200`) via Cloudflare Tunnel + Nginx sem buffering.
  - Registros temporários de smoke test removidos do PostgreSQL ao final da verificação.

---

## 3. Preservação e Rollback

- `.env` da VPS01, volume `cnp-postgres-data` e serviços preexistentes (Evolution API, n8n, PostgreSQL do n8n, Nginx global, Headscale, Tailscale, Hermes e Cloudflare Tunnel) permaneceram inalterados.
- Backup validado preservado em `/opt/chegar-na-palavra/backups/2026-12-21_1435/` para rollback se necessário.
