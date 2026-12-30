# Spec — F01: Autenticação, Controle de Acesso e Harness

## 1. Objetivo
Estabelecer a fundação executável do produto **Catraca**: ambiente Docker Compose reproduzível em comando único, banco PostgreSQL 16 com runner de migrations SQL, seed idempotente, autenticação baseada em sessão (`users` e `sessions`), controle de acesso por papel (`organizer`, `participant`, visitante) e autenticação da API de parceiros (`X-Api-Key`).

## 2. Decisões Técnicas
- **Runtime e Framework**: Node.js 22 LTS + TypeScript strict + Express 5 + `pg` (node-postgres).
- **Banco de Dados**: PostgreSQL 16 Alpine em container Docker (`db`), acessado pela aplicação (`app`) na rede interna do compose e exposto em porta local configurável apenas quando necessário.
- **Hash de Senha**: `crypto.scryptSync` (nativo do Node, zero dependência nativa C++) com salt aleatório de 16 bytes por usuário no formato `salt:hash`.
- **Sessão Web**: Tabela `sessions(token PRIMARY KEY, user_id REFERENCES users, expires_at)` com token aleatório de 32 bytes em hex salvo em cookie `catraca_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`).
- **Isolamento de Papéis (R13)**:
  - `attachCurrentUser`: popula `req.user` a partir do cookie, se válido.
  - `requireParticipant`: exige `req.user?.role === 'participant'`; visitante é redirecionado para `/login`, organizador recebe `403`.
  - `requireOrganizer`: exige `req.user?.role === 'organizer'`; visitante é redirecionado para `/login` (ou `401` em rotas não-HTML), participante recebe `403` com página genérica sem dados de eventos.
- **Autenticação de Parceiro**:
  - `requirePartnerApiKey`: compara cabeçalho `X-Api-Key` com `config.partnerApiKey` usando `crypto.timingSafeEqual`. Ausente ou incorreto retorna `401` com `{"error":"unauthorized"}`.
- **Seed Idempotente**:
  - `INSERT INTO users (...) VALUES (...) ON CONFLICT (email) DO NOTHING`.
  - Contas fixas documentadas no README e `AGENTS.md`:
    - Organizador A: `org-a@catraca.local` / `OrgA123!` (`role = 'organizer'`)
    - Organizador B: `org-b@catraca.local` / `OrgB123!` (`role = 'organizer'`)
    - Participante Seed: `participante@catraca.local` / `Part123!` (`role = 'participant'`)
- **Harness**:
  - `./scripts/up.sh`: executa `docker compose -p catraca up -d --build --wait` e aguarda `GET http://localhost:3000/health` responder `200`.
  - `./scripts/down.sh`: executa `docker compose -p catraca down --remove-orphans`.
  - `./scripts/gates.sh`: executa `npm run typecheck`, `npm run lint` e `npm test` usando um container/database de teste isolado (sem destruir dados da instância principal caso esteja rodando).

## 3. Modelo de Dados (Migration `001_auth.sql`)
- `users`: `id TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `email TEXT NOT NULL UNIQUE`, `password_hash TEXT NOT NULL`, `role TEXT NOT NULL CHECK (role IN ('organizer', 'participant'))`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- `sessions`: `token TEXT PRIMARY KEY`, `user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `expires_at TIMESTAMPTZ NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.

## 4. Rotas Entregues
- `GET /health` -> `200 {"status":"ok"}`
- `GET /register`, `POST /register` -> cadastro exclusivo de `participant` (nome, e-mail, senha)
- `GET /login`, `POST /login` -> login para participante e organizador
- `POST /logout` -> invalida sessão e limpa cookie
- `GET /organizer` -> placeholder protegido por `requireOrganizer` (estendido em F02)
- `GET /` -> vitrine base (estendida em F02/F03)
