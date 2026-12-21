# Checklist Operacional de Produção — Chegar na Palavra

## Pré-Release (Antes de qualquer alteração na VPS01)
- [ ] Confirmar versão/commit atual publicado em `/opt/chegar-na-palavra`.
- [ ] Confirmar IDs das imagens atuais `cnp-api` e `cnp-web`.
- [ ] Confirmar `.env` completo: `DATABASE_URL`, `ADMIN_API_KEY`, `CORS_ALLOWED_ORIGINS=https://palavra.matheusgabsilva.digital`, `ALLOW_IN_MEMORY_FALLBACK=false`, `GEMINI_API_KEY` (opcional para jogo/multiplayer; necessário apenas para curadoria IA no `/admin`).
- [ ] Verificar nome do serviço da API no `docker-compose.vps01.yml` (se `api` ou `cnp-api`, alinhar com `apps/web/nginx.conf`).
- [ ] Executar backup `pg_dump -Fc` do `cnp-postgres` e validar com `pg_restore --list`.
- [ ] Registrar contagens pré-release (`Word`, `WordCuration`, `AdminAuditLog`, `Game`).

## Durante o Release
- [ ] Atualizar repositório em `/opt/chegar-na-palavra` (`git pull origin main`).
- [ ] Executar `docker compose -f docker-compose.vps01.yml --env-file .env build api web`.
- [ ] Executar `prisma migrate deploy` e confirmar as 5 migrations aplicadas sem erros.
- [ ] Recriar apenas `api` e `web` (`up -d --no-deps api web`) mantendo `cnp-postgres` e serviços terceiros intactos.
- [ ] Confirmar healthchecks `healthy` nos 3 containers `cnp-*`.

## Pós-Release (Smoke Tests Reais)
- [ ] `GET /health` retorna `status: "ok"`, `database: "connected"`, `graphWords >= 85000`.
- [ ] Jogo individual: validar palavra inicial, sortear destino (sem `DIPSO`), jogar até vitória.
- [ ] Modo personalizado: testar palavra válida e rejeição de palavra rara/inexistente.
- [ ] Identidade: criar perfil (apelido + avatar), recarregar página e confirmar persistência.
- [ ] Multiplayer: em 2 navegadores, criar sala, entrar por código/link/QR, iniciar partida, alternar jogadas em tempo real via SSE e concluir partida.
- [ ] Painel `/admin`: login com `ADMIN_API_KEY`, confirmar preservação de `WordCuration` e `AdminAuditLog`.
- [ ] Conferir `https://palavra.matheusgabsilva.digital` via Cloudflare Tunnel e logs sem erros 500.
