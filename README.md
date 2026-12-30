# Catraca

Plataforma de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída em modo agente a partir de especificações conectadas (PRD, specs, planos, contratos), entrega em waves com paralelismo via worktrees/PRs e avaliação independente por feature.

---

## Como rodar

### Pré-requisitos
- **Docker** (com Docker Compose v2)
- **Git**
- **Node.js LTS** (v22+)

### Comandos do harness
Execute sempre na raiz do repositório (a partir de um clone limpo, nenhum passo manual extra é necessário):

- **Subir ambiente** (constrói a imagem, sobe PostgreSQL + app, executa migrations e seed idempotente, e aguarda `/health` ficar pronto):
  ```bash
  ./scripts/up.sh
  ```
- **Derrubar ambiente** (encerra e remove todos os containers e redes iniciados pela subida, liberando a porta `3000`):
  ```bash
  ./scripts/down.sh
  ```
- **Rodar gates** (executa `tsc --noEmit`, `eslint`, suíte completa `vitest` contra um PostgreSQL isolado efêmero — incluindo concorrência — e build TypeScript):
  ```bash
  ./scripts/gates.sh
  ```

O produto inicia em **modo gateway simulado** por padrão, sem exigir nenhuma chave externa de pagamento.

---

## Endereços

| Variável | Endereço |
| --- | --- |
| **Produto (`$WEB`)** | `http://localhost:3000` |
| **API de Parceiros (`$API`)** | `http://localhost:3000` |

### Rotas principais da API de parceiros
- `GET $API/api/partner/events`
- `POST $API/api/partner/events/{eventId}/purchases`
- `GET $API/api/partner/tickets/{ticketId}`

---

## Credenciais (Seed idempotente e API de Parceiros)

| Perfil | E-mail / Cabeçalho | Senha / Valor |
| --- | --- | --- |
| **Organizador A** | `org-a@catraca.local` | `OrgA123!` |
| **Organizador B** | `org-b@catraca.local` | `OrgB123!` |
| **Participante da seed** | `participante@catraca.local` | `Part123!` |
| **Chave de parceiro (`$KEY`)** | Cabeçalho `X-Api-Key` | `catraca-partner-key-2026` |

A seed usa `INSERT ... ON CONFLICT (email) DO NOTHING`, podendo ser executada múltiplas vezes sem erro ou duplicação.

---

## Mapa dos artefatos

### Documentação central e harness
- **PRD (regras R01–R13, Provides/Consumes, grafo, waves, critérios cross-feature e fora de escopo)**: [`docs/PRD.md`](docs/PRD.md)
- **Estado do projeto**: [`docs/project-state.json`](docs/project-state.json)
- **Guia de entrada para agentes**: [`AGENTS.md`](AGENTS.md) (referenciado por [`CLAUDE.md`](CLAUDE.md) e [`.gemini/GEMINI.md`](.gemini/GEMINI.md))

### Features (Spec, Plano, Contrato e Relatórios de Avaliação Independente)

| Feature | Wave | Pasta da Feature | Spec | Plano | Contrato | Avaliação Mais Recente |
| --- | --- | --- | --- | --- | --- | --- |
| **F01** — Auth, acesso e harness | 1 | [`docs/features/F01-auth-access/`](docs/features/F01-auth-access/) | [spec.md](docs/features/F01-auth-access/spec.md) | [plan.md](docs/features/F01-auth-access/plan.md) | [contract.md](docs/features/F01-auth-access/contract.md) | [eval-01.md](docs/features/F01-auth-access/evaluations/eval-01.md) |
| **F02** — Eventos e vitrine | 2 | [`docs/features/F02-events-catalog/`](docs/features/F02-events-catalog/) | [spec.md](docs/features/F02-events-catalog/spec.md) | [plan.md](docs/features/F02-events-catalog/plan.md) | [contract.md](docs/features/F02-events-catalog/contract.md) | [eval-01.md](docs/features/F02-events-catalog/evaluations/eval-01.md) |
| **F03** — Compras, concorrência e gateway | 3 | [`docs/features/F03-purchases-gateway/`](docs/features/F03-purchases-gateway/) | [spec.md](docs/features/F03-purchases-gateway/spec.md) | [plan.md](docs/features/F03-purchases-gateway/plan.md) | [contract.md](docs/features/F03-purchases-gateway/contract.md) | [eval-01.md](docs/features/F03-purchases-gateway/evaluations/eval-01.md) |
| **F04** — API de parceiros | 4 (paralela) | [`docs/features/F04-partner-api/`](docs/features/F04-partner-api/) | [spec.md](docs/features/F04-partner-api/spec.md) | [plan.md](docs/features/F04-partner-api/plan.md) | [contract.md](docs/features/F04-partner-api/contract.md) | [eval-01.md](docs/features/F04-partner-api/evaluations/eval-01.md) |
| **F05** — Check-in e painel | 4 (paralela) | [`docs/features/F05-checkin-dashboard/`](docs/features/F05-checkin-dashboard/) | [spec.md](docs/features/F05-checkin-dashboard/spec.md) | [plan.md](docs/features/F05-checkin-dashboard/plan.md) | [contract.md](docs/features/F05-checkin-dashboard/contract.md) | [eval-01.md](docs/features/F05-checkin-dashboard/evaluations/eval-01.md) |
| **F06** — Cancelamento irreversível | 4 (paralela) | [`docs/features/F06-event-cancellation/`](docs/features/F06-event-cancellation/) | [spec.md](docs/features/F06-event-cancellation/spec.md) | [plan.md](docs/features/F06-event-cancellation/plan.md) | [contract.md](docs/features/F06-event-cancellation/contract.md) | [eval-01.md](docs/features/F06-event-cancellation/evaluations/eval-01.md) |

### PRs da Wave Paralela (Wave 4)
As features `F04`, `F05` e `F06` foram implementadas simultaneamente em `git worktree` separados (`feat/F04-partner-api`, `feat/F05-checkin-dashboard`, `feat/F06-event-cancellation`) com commits sobrepostos no tempo e integradas à `main` por Pull Requests (incluindo resolução de conflito de merge em `src/app.ts`):

- **PR #1 (F04 — API de Parceiros)**: https://github.com/viniciusoliverrs/desafio-catraca/pull/1
- **PR #2 (F05 — Check-in e Painel do Organizador)**: https://github.com/viniciusoliverrs/desafio-catraca/pull/2
- **PR #3 (F06 — Cancelamento Irreversível de Eventos)**: https://github.com/viniciusoliverrs/desafio-catraca/pull/3

---

## Decisões

### 1. Stack e por quê
- **Node.js 22 LTS + TypeScript strict + Express 5 (SSR HTML + API JSON) + PostgreSQL 16 (Docker)**:
  - Atende à restrição de ambiente (Docker, Git e Node.js LTS) sem dependências nativas frágeis (hash de senha com `crypto.scryptSync`, sessões persistidas em PostgreSQL com cookie `HttpOnly`).
  - **SSR HTML** elimina complexidade de bundler/SPA, garante que cada recarregamento reflita o estado real do banco e evita qualquer vazamento de JSON/estado em rotas protegidas de organizador (`R13`).
  - **PostgreSQL 16** oferece transações ACID reais e bloqueio pessimista por linha (`FOR UPDATE`), essencial para `R03`, `R07`, `R10` e `R11`.
  - Módulos ortogonais (`auth`, `events`, `purchases`, `partner`, `checkin`, `cancellation`) com pontos de extensão explícitos (`src/modules/events/managementHooks.ts`) permitiram desenvolver a Wave 4 em paralelo com conflito mínimo e bem delimitado em `src/app.ts`.

### 2. Como R07 foi garantida sob concorrência
- Toda operação de compra (`src/modules/purchases/service.ts` — compartilhada entre vitrine e API de parceiros) executa em uma transação PostgreSQL (`withTransaction`) adquirindo bloqueio pessimista exclusivo na linha do evento:
  ```sql
  SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE
  ```
- Com a linha travada, a transação valida `status = 'published'`, conta `occupied` (`status IN ('pending', 'confirmed')`) e só insere o novo ingresso se `occupied < capacity`; caso contrário, faz rollback e lança `SoldOutError` (`409 {"error":"sold_out"}` na API / `Ingressos esgotados` na vitrine).
- O mesmo bloqueio `SELECT ... FOR UPDATE` é adquirido na edição de lotação (`R03`) e no cancelamento (`R11`), evitando corridas entre vendas simultâneas, redução de lotação e cancelamento.
- A garantia é validada tanto na suíte automatizada (`tests/f03-purchases.test.ts` e `tests/f04-partner-api.test.ts` com 2 rodadas de 30 requisições simultâneas) quanto via `seq 30 | xargs -P 30 curl ...` no fluxo do avaliador.

### 3. Como a resposta assíncrona do gateway foi implementada
- Após o `COMMIT` da transação que cria o ingresso em `pending` (já ocupando vaga e respondendo imediatamente `202` na API ou redirecionando para `/my-tickets` na vitrine, `R06`), o módulo `src/modules/purchases/gateway.ts` agenda a resolução assíncrona conforme o final do cartão de 16 dígitos:
  - `0001`: aprovado (`confirmed`) entre 2 e 5s (faixa configurada padrão `2000–3500ms`)
  - `0002` ou qualquer outro final: recusado (`declined`) entre 2 e 5s (`2000–3500ms`)
  - `0003`: aprovado (`confirmed`) entre 30 e 40s (`31000–36000ms`)
  - `0004`: recusado (`declined`) entre 30 e 40s (`31000–36000ms`)
- Cartões fora do padrão `/^\d{16}$/` são rejeitados antes da transação (`422`), sem criar ingresso.
- Para garantir **R11** contra respostas tardias do gateway após cancelamento, a transição de conclusão executa um `UPDATE` condicional estrito:
  ```sql
  UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'
  ```
  Como o cancelamento converte `confirmed -> refunded` e `pending -> cancelled` atomicamente em milissegundos, qualquer callback tardio do gateway encontra `status <> 'pending'`, atualiza 0 linhas e nunca sobrescreve ingressos `cancelled` ou `refunded`.
- As faixas de atraso aceitam override por variáveis de ambiente apenas nos testes automatizados (`scripts/gates.sh`); o modo padrão (`./scripts/up.sh`) usa estritamente os tempos do brief.

### 4. Como a avaliação foi isolada do implementador
- Nenhuma feature foi avaliada pelo agente que a implementou.
- Ao concluir cada feature (`F01`–`F06`), um **subagente avaliador independente com contexto vazio** foi instanciado exclusivamente para auditar o commit entregue contra `docs/features/<feature>/contract.md`.
- O avaliador executou comandos reais (`./scripts/gates.sh`, `./scripts/up.sh`/`down.sh`, `curl`, rajadas concorrentes), não alterou nenhum arquivo de código do produto e gravou um relatório novo (`eval-01.md`) com data, commit SHA, ferramenta/modelo, veredito por item e evidências brutas.
- Cada relatório foi commitado uma única vez e jamais modificado depois (verificável via `git log --format="%h %ad" --date=iso -- <relatorio>`).
