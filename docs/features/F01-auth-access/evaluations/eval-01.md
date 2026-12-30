# Relatório de Avaliação — F01 (`F01-auth-access`)

- **Data (ISO 8601)**: `2026-12-30T14:59:44Z`
- **Commit avaliado**: `6df64e0b6604b756cf6c60f46859a66cf62864a5`
- **Feature**: `F01-auth-access`
- **Ferramenta**: `Antigravity — Subagente Avaliador Independente`
- **Modelo**: `Gemini`
- **Veredito Geral**: **APROVADO**

---

## 1. Resumo dos Itens do Contrato

| Item | Descrição | Status |
| --- | --- | --- |
| **C-F01-01** | Subida limpa, encerramento completo e idempotência da seed | **APROVADO** |
| **C-F01-02** | Gates (`typecheck`, `lint`, testes automatizados e build) passando com exit code 0 | **APROVADO** |
| **C-F01-03** | Cadastro de participante, login, logout e ausência de cadastro de organizador | **APROVADO** |
| **C-F01-04** | Isolamento da área de organizador (`R13`) | **APROVADO** |
| **C-F01-05** | Middleware de autenticação de parceiros (`requirePartnerApiKey`) | **APROVADO** |

## 2. Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato | Status |
| --- | --- | --- |
| `AC-F01-1` | `C-F01-01` | **APROVADO** |
| `AC-F01-2` | `C-F01-02` | **APROVADO** |
| `AC-F01-3` | `C-F01-03` | **APROVADO** |
| `AC-F01-4` (R13) | `C-F01-04` | **APROVADO** |
| `AC-F01-5` | `C-F01-05` | **APROVADO** |

---

## 3. Evidências Detalhadas por Item

### C-F01-01 — Subida limpa, encerramento completo e idempotência da seed

**Comandos executados**:
```bash
# 1. Primeira subida
./scripts/up.sh
curl -sf http://localhost:3000/health

# 2. Derrubada e checagem de containers e porta 3000
./scripts/down.sh
docker ps --filter name=catraca --format '{{.Names}} {{.Status}}'
curl -sf http://localhost:3000/health

# 3. Segunda subida (idempotência da seed) e login nas 3 contas da seed
./scripts/up.sh
curl -sf http://localhost:3000/health
curl -sS -D - -o /dev/null -X POST http://localhost:3000/login --data-urlencode "email=org-a@catraca.local" --data-urlencode "password=OrgA123!"
curl -sS -D - -o /dev/null -X POST http://localhost:3000/login --data-urlencode "email=org-b@catraca.local" --data-urlencode "password=OrgB123!"
curl -sS -D - -o /dev/null -X POST http://localhost:3000/login --data-urlencode "email=participante@catraca.local" --data-urlencode "password=Part123!"
```

**Evidência observada**:
- **1ª subida**: `./scripts/up.sh` retornou `exit code 0` após `catraca-db-1` e `catraca-app-1` atingirem estado `Healthy`:
  ```text
  Catraca pronto em http://localhost:3000
  ```
- **Healthcheck**: `curl -sf http://localhost:3000/health` retornou `200`:
  ```json
  {"status":"ok"}
  ```
- **Derrubada**: `./scripts/down.sh` retornou `exit code 0`, removendo `catraca-app-1`, `catraca-db-1` e a rede `catraca_default`:
  ```text
  Catraca derrubado com sucesso.
  ```
- **Verificação pós-down**:
  - `docker ps --filter name=catraca` retornou saída vazia.
  - `curl -sf http://localhost:3000/health` falhou com `CURL_EXIT=7` (porta `3000` fechada).
- **2ª subida (idempotência)**: `./scripts/up.sh` retornou `exit code 0` (`Catraca pronto em http://localhost:3000`), `GET /health` retornou `{"status":"ok"}`, e as 3 contas da seed autenticaram normalmente:
  ```text
  -- Login Org A (2nd up) --
  HTTP/1.1 302 Found
  Location: /organizer
  -- Login Org B (2nd up) --
  HTTP/1.1 302 Found
  Location: /organizer
  -- Login Part Seed (2nd up) --
  HTTP/1.1 302 Found
  Location: /
  ```
- **Limpeza final**: `./scripts/down.sh` executado ao término da auditoria com `exit code 0` e `docker ps --filter name=catraca` vazio.

**Conclusão**: **APROVADO**.

---

### C-F01-02 — Gates passando

**Comando executado**:
```bash
./scripts/gates.sh
```

**Evidência observada**:
Executado inclusive com a instância principal rodando (confirmando isolamento do banco de testes em container temporário `catraca-test-db-$$`), retornando `exit code 0`:
```text
==> Typecheck

> catraca@1.0.0 typecheck
> tsc --noEmit

==> Lint

> catraca@1.0.0 lint
> eslint src tests

==> Subindo banco PostgreSQL isolado para testes
==> Executando testes automatizados

> catraca@1.0.0 test
> vitest run

 ✓ tests/f01-auth.test.ts (5 tests) 1138ms
   ✓ F01 - Autenticação, Controle de Acesso e Harness > health endpoint responde 200 ok 176ms
   ✓ F01 - Autenticação, Controle de Acesso e Harness > seed é idempotente e cria 2 organizadores e 1 participante  443ms
   ✓ F01 - Autenticação, Controle de Acesso e Harness > participante consegue criar conta, entrar e sair 178ms
   ✓ F01 - Autenticação, Controle de Acesso e Harness > visitante e participante não acessam área de organizador (R13) 213ms
   ✓ F01 - Autenticação, Controle de Acesso e Harness > middleware requirePartnerApiKey exige X-Api-Key válido 126ms

 Test Files  1 passed (1)
      Tests  5 passed (5)

==> Build TypeScript

> catraca@1.0.0 build
> tsc -p tsconfig.build.json

Todos os gates passaram.
```

**Conclusão**: **APROVADO**.

---

### C-F01-03 — Cadastro de participante, login e logout

**Comandos executados**:
```bash
# Formulário de cadastro (conferir ausência de seleção de organizador)
curl -s http://localhost:3000/register | grep -iE "h1|role|organizador|participante"

# Cadastro de novo participante
curl -sS -D - -o /dev/null -c /tmp/eval_newpart.jar -X POST http://localhost:3000/register \
  --data-urlencode "name=Avaliador Teste" \
  --data-urlencode "email=avaliador-f01@example.com" \
  --data-urlencode "password=SenhaForte123!"

# Verificação de sessão autenticada na home
curl -s -b /tmp/eval_newpart.jar http://localhost:3000/ | grep -oE "Avaliador Teste|Meus ingressos|Sair"

# Logout e verificação de invalidação
curl -sS -D - -o /dev/null -b /tmp/eval_newpart.jar -c /tmp/eval_newpart.jar -X POST http://localhost:3000/logout
curl -s -b /tmp/eval_newpart.jar http://localhost:3000/ | grep -oE "Avaliador Teste|Entrar|Criar conta"

# Tentativa de injetar role=organizer no POST /register
curl -sS -D - -o /dev/null -c /tmp/eval_esc.jar -X POST http://localhost:3000/register \
  --data-urlencode "name=Tentativa Org" \
  --data-urlencode "email=tentativa-org@example.com" \
  --data-urlencode "password=SenhaForte123!" \
  --data-urlencode "role=organizer"
curl -sS -D - -o /dev/null -b /tmp/eval_esc.jar http://localhost:3000/organizer

# Invalidação server-side da sessão no POST /logout (reuso do cookie após logout)
ORGA_COOKIE=$(awk '$6=="catraca_session"{print $7}' /tmp/eval_orga.jar)
curl -sS -o /dev/null -b /tmp/eval_orga.jar -X POST http://localhost:3000/logout
curl -sS -D - -o /dev/null -H "Cookie: catraca_session=${ORGA_COOKIE}" http://localhost:3000/organizer
```

**Evidência observada**:
- `GET /register` renderiza apenas cadastro de participante (`<h1>Criar conta de participante</h1>`), sem campo de papel/organizador.
- `POST /register` criou o participante, emitiu cookie `HttpOnly; SameSite=Lax; Path=/` e redirecionou para `/`:
  ```text
  HTTP/1.1 302 Found
  Set-Cookie: catraca_session=aedee75de365a9607eda9d28a2f2f1ff3ef8c2ecb6a8ab6a6f0e0f6d34ddb7b7; Path=/; HttpOnly; SameSite=Lax
  Location: /
  ```
- `GET /` autenticado exibiu `Meus ingressos`, `Avaliador Teste` e `Sair`.
- `POST /logout` limpou o cookie (`Expires=Thu, 01 Jan 1970 00:00:00 GMT`) e redirecionou para `/`; `GET /` voltou a exibir `Entrar` e `Criar conta`.
- Reuso do token de sessão após `POST /logout` (enviando o header `Cookie: catraca_session=...` manualmente) retornou `302 Found` para `/login`, comprovando remoção da sessão na tabela `sessions`.
- Tentativa de enviar `role=organizer` em `POST /register` foi ignorada (`src/modules/auth/routes.ts` fixa criação via `registerParticipant`) e o acesso subsequente a `/organizer` retornou `403 Forbidden`.
- Login com as 3 contas da seed (`org-a@catraca.local`, `org-b@catraca.local` e `participante@catraca.local`) retornou `302 Found` com cookie `catraca_session` (`HttpOnly; SameSite=Lax`).

**Conclusão**: **APROVADO**.

---

### C-F01-04 — Isolamento da área de organizador (`R13`)

**Comandos executados**:
```bash
# Visitante sem sessão -> /organizer
curl -sS -D - -o /tmp/eval_guest_org.html http://localhost:3000/organizer

# Participante autenticado -> /organizer
curl -sS -D - -o /tmp/eval_part_org.html -b /tmp/eval_seedpart.jar http://localhost:3000/organizer

# Organizador A autenticado -> /organizer
curl -sS -D - -o /tmp/eval_orga_org.html -b /tmp/eval_orga.jar http://localhost:3000/organizer
```

**Evidência observada**:
- **Visitante sem sessão**:
  ```text
  HTTP/1.1 302 Found
  Location: /login
  Found. Redirecting to /login
  ```
  (Sem qualquer conteúdo de organizador.)
- **Participante autenticado (`participante@catraca.local`)**:
  ```text
  HTTP/1.1 403 Forbidden
  <h1>Acesso negado</h1>
  <p>Você não tem permissão para acessar a área de organizador.</p>
  ```
  (Página genérica sem dados de eventos/organizador.)
- **Organizador A autenticado (`org-a@catraca.local`)**:
  ```text
  HTTP/1.1 200 OK
  Organizador A
  <h1>Área do Organizador</h1>
  ```

**Conclusão**: **APROVADO**.

---

### C-F01-05 — Middleware de autenticação de parceiros (`requirePartnerApiKey`)

**Inspeção e comando executado**:
- Inspeção de `src/modules/auth/middleware.ts`: `requirePartnerApiKey` lê `req.header('X-Api-Key')`, compara com `getConfig().partnerApiKey` usando `crypto.timingSafeEqual` (após checar igualdade de comprimento dos buffers) e retorna `401` com `{"error":"unauthorized"}` quando ausente ou incorreto.
- Teste automatizado executado em `./scripts/gates.sh` (`tests/f01-auth.test.ts`):
  - Sem cabeçalho `X-Api-Key` -> `401` com `{"error":"unauthorized"}`.
  - Com `X-Api-Key: wrong-key` -> `401` com `{"error":"unauthorized"}`.
  - Com `X-Api-Key: catraca-partner-key-2026` -> `200` com `{"ok":true}`.

**Evidência observada**:
```text
✓ F01 - Autenticação, Controle de Acesso e Harness > middleware requirePartnerApiKey exige X-Api-Key válido 126ms
```

**Conclusão**: **APROVADO**.
