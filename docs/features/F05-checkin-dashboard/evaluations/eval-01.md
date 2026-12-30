# Relatório de Avaliação — F05 (`F05-checkin-dashboard`)

- **Data (ISO 8601)**: `2026-12-30T15:19:38Z`
- **Commit avaliado**: `3e1c69c3919d4e3b5d3440f9ccd99540a1c474e6`
- **Feature**: `F05-checkin-dashboard`
- **Ferramenta**: `Antigravity — Subagente Avaliador Independente`
- **Modelo**: `Gemini`
- **Veredito Geral**: **APROVADO**

---

## 1. Resumo dos Itens do Contrato

| Item | Descrição | Status |
| --- | --- | --- |
| **C-F05-01** | Check-in com todas as 5 situações de R10 na ordem exata | **APROVADO** |
| **C-F05-02** | Painel de métricas e receita com preço histórico (`R03`, `R05`, `R12`, `XF-08`, `XF-09`) | **APROVADO** |
| **C-F05-03** | Controle de acesso de painel e check-in (`R04`, `R13`, `XF-07`) | **APROVADO** |
| **C-F05-04** | Gates passando (`./scripts/gates.sh`) | **APROVADO** |

## 2. Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato | Status |
| --- | --- | --- |
| `AC-F05-1` (`R10`) | `C-F05-01` | **APROVADO** |
| `AC-F05-2` (`R12`, `R05`, `R03`) | `C-F05-02` | **APROVADO** |
| `AC-F05-3` (`R04`, `R13`) | `C-F05-03` | **APROVADO** |
| `XF-07` (`F01 -> F05`) | `C-F05-03` | **APROVADO** |
| `XF-08` (`F02 -> F05`) | `C-F05-02` | **APROVADO** |
| `XF-09` (`F03 -> F05`) | `C-F05-01`, `C-F05-02` | **APROVADO** |

---

## 3. Evidências Detalhadas por Item

> Testes HTTP reais executados em ambiente isolado com PostgreSQL temporário `catraca-eval-f05-db` (`127.0.0.1:55405`) e servidor `PORT=3015 DATABASE_URL=postgres://catraca:catraca@127.0.0.1:55405/catraca GATEWAY_FAST_MIN_MS=100 GATEWAY_FAST_MAX_MS=150 GATEWAY_SLOW_MIN_MS=500 GATEWAY_SLOW_MAX_MS=600 node dist/server.js`, sem colidir com a porta `3000`.

### C-F05-01 — Check-in com todas as 5 situações de R10 na ordem exata (`AC-F05-1`, `XF-09`)

**Setup HTTP ao vivo (`http://127.0.0.1:3015`)**:
- Organizador A criou e publicou evento `E1` (`evt_1081a39a`, lotação `2`, `R$ 100,00`), editado depois para lotação `3` e `R$ 150,00`.
- Organizador B criou e publicou evento `E2` (`evt_80fe79a6`, lotação `2`, `R$ 80,00`).
- Ingressos gerados via vitrine (`POST /events/:id/purchase`):
  - `evt_1081a39a|XRDT4XRG|confirmed|10000|f` (cartão `4000000000000001`)
  - `evt_1081a39a|WCSQW9DQ|confirmed|15000|f` (cartão `4000000000000001`)
  - `evt_1081a39a|6DVZAJ8Q|declined|15000|f` (cartão `4000000000000002`)
  - `evt_80fe79a6|GV9F943W|confirmed|8000|f` (cartão `4000000000000001`)
  - `evt_1081a39a|JDAUDNCE|pending|15000|f` (cartão lento `4000000000000003`)

**Evidência observada em `POST /organizer/events/evt_1081a39a/checkin`**:
```text
7.1 Código válido (XRDT4XRG):
  HTTP 200
  Banner: Entrada liberada
7.2 Repetir código válido (XRDT4XRG):
  HTTP 200
  Banner: Ingresso já utilizado
7.3 Código recusado (6DVZAJ8Q):
  HTTP 200
  Banner: Ingresso não confirmado
7.4 Código inexistente (ZZZZZZZZ):
  HTTP 200
  Banner: Ingresso inválido para este evento
7.5 Código válido de outro evento E2 (GV9F943W):
  HTTP 200
  Banner: Ingresso inválido para este evento

Compra 4 E1 (0003 lento/pendente): HTTP 302
Código pendente: JDAUDNCE
  Check-in pendente HTTP 200
  Banner: Ingresso não confirmado

Após marcar E1 como cancelled e ingressos confirmados como refunded no banco:
9.1 Check-in de código de E1 após cancelamento (XRDT4XRG):
  HTTP 200
  Banner: Evento cancelado
9.2 Check-in de código inexistente em E1 cancelado (ZZZZZZZZ - prioridade 1):
  HTTP 200
  Banner: Ingresso inválido para este evento
```

**Auditoria de código (`src/modules/checkin/service.ts`)**:
- Executa em `withTransaction` com `SELECT id, status FROM events WHERE id = $1 AND organizer_id = $2 FOR SHARE` e `SELECT id, status, checked_in FROM tickets WHERE event_id = $1 AND UPPER(code) = $2 FOR UPDATE`.
- Normaliza o código (`rawCode.trim().toUpperCase()`).
- Avalia rigorosamente a ordem de prioridade de R10:
  1. `!ticket` -> `Ingresso inválido para este evento`
  2. `event.status === 'cancelled'` -> `Evento cancelado`
  3. `ticket.status !== 'confirmed'` -> `Ingresso não confirmado`
  4. `ticket.checked_in` -> `Ingresso já utilizado`
  5. `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1` -> `Entrada liberada`.

**Conclusão**: **APROVADO**.

---

### C-F05-02 — Painel de métricas e receita com preço histórico (`R03`, `R05`, `R12`, `XF-08`, `XF-09`)

**Evidência observada via `GET /organizer/events/evt_1081a39a`**:
```text
--- Painel E1 ANTES do check-in (1 confirmado a R$ 100,00 + 1 confirmado a R$ 150,00 + 1 recusado, lotação 3) ---
  confirmed | Confirmados: 2
  pending | Pendentes: 0
  checkedIn | Check-ins: 0
  availableSeats | Vagas disponíveis: 1
  revenue | Receita: R$ 250,00
  refunded | Estornados: 0

--- Painel E1 APÓS 1 check-in (Confirmados permanece 2, Check-ins sobe para 1) ---
  confirmed | Confirmados: 2
  pending | Pendentes: 0
  checkedIn | Check-ins: 1
  availableSeats | Vagas disponíveis: 1
  revenue | Receita: R$ 250,00
  refunded | Estornados: 0

--- Painel E1 com 1 ingresso pendente adicional (cartão 0003) ---
  confirmed | Confirmados: 2
  pending | Pendentes: 1
  checkedIn | Check-ins: 1
  availableSeats | Vagas disponíveis: 0
  revenue | Receita: R$ 250,00
  refunded | Estornados: 0

--- Painel E1 APÓS cancelamento e estorno dos 3 confirmados ---
  confirmed | Confirmados: 0
  pending | Pendentes: 0
  checkedIn | Check-ins: 0
  availableSeats | Vagas disponíveis: 0
  revenue | Receita: R$ 0,00
  refunded | Estornados: 3
```

**Evidência adicional de unificação vitrine + canal `partner` e estorno parcial**:
- `src/modules/checkin/dashboard.ts` agrega `tickets` por `event_id` sem filtro por canal (`storefront` e `partner` são somados igualmente), somando `price_cents_paid` apenas onde `status = 'confirmed'` e zerando `availableSeats` quando `event.status === 'cancelled'`.
- `tests/f05-checkin-dashboard.test.ts` validou 2 compras a `R$ 100,00` (1 vitrine + 1 `partner`) + 1 compra `partner` a `R$ 150,00` + 1 check-in -> `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 1`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0`, bem como estorno parcial (`Confirmados: 2`, `Receita: R$ 250,00`, `Estornados: 1`, `Vagas disponíveis: 1`) e cancelamento total (`Receita: R$ 0,00`, `Vagas disponíveis: 0`).

**Conclusão**: **APROVADO**.

---

### C-F05-03 — Controle de acesso de painel e check-in (`R04`, `R13`, `XF-07`)

**Evidência observada via `curl` contra `http://127.0.0.1:3015` tentando acessar `evt_1081a39a` (evento do Organizador A) e fazer check-in do código válido `WCSQW9DQ`**:
```text
8.1 Organizador B GET /organizer/events/evt_1081a39a:
  HTTP 403
  [OrgB GET] Sem vazamento de dados.
8.2 Organizador B POST /organizer/events/evt_1081a39a/checkin (WCSQW9DQ):
  HTTP 403
  [OrgB POST] Sem vazamento de dados.
8.3 Participante GET /organizer/events/evt_1081a39a:
  HTTP 403
  [Part GET] Sem vazamento de dados.
8.4 Participante POST /organizer/events/evt_1081a39a/checkin (WCSQW9DQ):
  HTTP 403
  [Part POST] Sem vazamento de dados.
8.5 Visitante GET /organizer/events/evt_1081a39a:
  HTTP 302 | Location: http://127.0.0.1:3015/login
  [Guest GET] Sem vazamento de dados.
8.6 Visitante POST /organizer/events/evt_1081a39a/checkin (WCSQW9DQ):
  HTTP 302 | Location: http://127.0.0.1:3015/login
  [Guest POST] Sem vazamento de dados.
8.7 Verificando checked_in de WCSQW9DQ no banco após bloqueios:
WCSQW9DQ|checked_in=false
```
- Nenhuma resposta vazou nome do evento (`Show Auditoria F05 E1`), `Painel do Evento`, `R$ 250,00` ou `Entrada liberada`.
- O ingresso `WCSQW9DQ` manteve `checked_in = false` no banco após todas as tentativas não autorizadas.

**Conclusão**: **APROVADO**.

---

### C-F05-04 — Gates passando

**Comando executado**:
```bash
cd /Users/vinicius/Documents/desafio-catraca/.worktrees/F05 && ./scripts/gates.sh
```

**Evidência observada (`exit code 0`)**:
```text
==> Typecheck
> tsc --noEmit

==> Lint
> eslint src tests

==> Subindo banco PostgreSQL isolado para testes
==> Executando testes automatizados
> vitest run

 ✓ tests/f03-purchases.test.ts (4 tests) 1709ms
 ✓ tests/f05-checkin-dashboard.test.ts (3 tests) 1254ms
 ✓ tests/f01-auth.test.ts (5 tests) 1155ms
 ✓ tests/f02-events.test.ts (4 tests) 941ms

 Test Files  4 passed (4)
      Tests  16 passed (16)

==> Build TypeScript
> tsc -p tsconfig.build.json

Todos os gates passaram.
```

**Conclusão**: **APROVADO**.

---

## 4. Limpeza Pós-Avaliação

- Servidor temporário na porta `3015` encerrado.
- Container Postgres temporário `catraca-eval-f05-db` removido (`docker ps -a --filter name=catraca-eval-f05-db` vazio).
- Arquivos temporários `/tmp/eval-f05-*` removidos.
- Nenhum arquivo de código do produto foi modificado durante a avaliação.
