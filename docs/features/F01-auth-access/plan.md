# Plano — F01: Autenticação, Controle de Acesso e Harness

## Etapas
1. **Scaffold Node/TypeScript e Docker**:
   - Criar `package.json`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `Dockerfile` e `docker-compose.yml`.
   - Instalar dependências (`express`, `pg`, `cookie-parser`, `typescript`, `tsx`, `vitest`, `supertest`, `eslint`, tipos).
2. **Camada de Configuração e Banco**:
   - Implementar `src/config.ts`, `src/db/pool.ts` (`withTransaction`), `src/db/migrate.ts`, `src/db/migrations/001_auth.sql` e `src/db/seed.ts`.
3. **Módulo `auth` e Layout Base**:
   - Implementar `src/modules/auth/password.ts`, `src/modules/auth/service.ts`, `src/modules/auth/middleware.ts`, `src/modules/auth/routes.ts` e `src/views/layout.ts`.
   - Montar `src/app.ts` e `src/server.ts` com execução automática de migrations + seed no startup.
4. **Scripts do Harness**:
   - Criar `./scripts/up.sh`, `./scripts/down.sh`, `./scripts/gates.sh` com permissão de execução (`chmod +x`).
5. **Testes Automatizados**:
   - Criar `tests/helpers/db.ts` e `tests/f01-auth.test.ts` cobrindo cadastro de participante, login/logout, seed idempotente, bloqueio de visitante/participante em `/organizer` e middleware `X-Api-Key`.
6. **Validação Local**:
   - Rodar `./scripts/gates.sh`, `./scripts/up.sh`, validar endpoints e `./scripts/down.sh`.
