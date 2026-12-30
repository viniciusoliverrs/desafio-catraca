# AGENTS.md — Guia de Entrada para Agentes (Catraca)

Este arquivo é a porta de entrada obrigatória para qualquer agente (implementador ou avaliador) que trabalhe no repositório **Catraca**.

---

## 1. Comandos do Harness

Execute sempre a partir da raiz do repositório:

| Ação | Comando | Descrição |
| --- | --- | --- |
| **Subir ambiente** | `./scripts/up.sh` | Sobe PostgreSQL + aplicação via Docker Compose (`-p catraca`), executa migrations + seed idempotente e aguarda `/health` ficar pronto em `http://localhost:3000`. |
| **Derrubar ambiente** | `./scripts/down.sh` | Encerra e remove todos os containers e redes iniciados por `up.sh`, liberando a porta `3000`. |
| **Rodar gates** | `./scripts/gates.sh` | Roda `typecheck` (`tsc --noEmit`), `lint` (`eslint`) e toda a suíte de testes automatizados (`vitest`, incluindo integração e concorrência) contra um banco PostgreSQL de teste isolado. |

### Endereços Padrão
- **Produto (`$WEB`)**: `http://localhost:3000`
- **API de Parceiros (`$API`)**: `http://localhost:3000`
- **Chave de Parceiro Padrão (`$KEY`)**: `catraca-partner-key-2026`

### Credenciais da Seed (idempotente)
- **Organizador A**: `org-a@catraca.local` / `OrgA123!`
- **Organizador B**: `org-b@catraca.local` / `OrgB123!`
- **Participante da Seed**: `participante@catraca.local` / `Part123!`

---

## 2. Mapa dos Artefatos

| Artefato | Caminho |
| --- | --- |
| PRD (regras R01–R13, grafo, waves, critérios) | `docs/PRD.md` |
| Estado do projeto (memória entre sessões) | `docs/project-state.json` |
| Feature F01 (Auth, acesso e harness) | `docs/features/F01-auth-access/` (`spec.md`, `plan.md`, `contract.md`, `evaluations/`) |
| Feature F02 (Eventos e vitrine) | `docs/features/F02-events-catalog/` (`spec.md`, `plan.md`, `contract.md`, `evaluations/`) |
| Feature F03 (Compras, concorrência e gateway) | `docs/features/F03-purchases-gateway/` (`spec.md`, `plan.md`, `contract.md`, `evaluations/`) |
| Feature F04 (API de parceiros) | `docs/features/F04-partner-api/` (`spec.md`, `plan.md`, `contract.md`, `evaluations/`) |
| Feature F05 (Check-in e painel) | `docs/features/F05-checkin-dashboard/` (`spec.md`, `plan.md`, `contract.md`, `evaluations/`) |
| Feature F06 (Cancelamento irreversível) | `docs/features/F06-event-cancellation/` (`spec.md`, `plan.md`, `contract.md`, `evaluations/`) |

---

## 3. Regras Invioláveis do Projeto

1. **Fonte de verdade**: Leia `docs/PRD.md`, `docs/project-state.json` e a `spec.md`, `plan.md` e `contract.md` da feature antes de codar ou avaliar.
2. **Avaliação independente**: Quem implementou a feature **nunca** a avalia. A avaliação roda em um agente de contexto limpo e gera um relatório novo em `docs/features/<feature>/evaluations/eval-NN.md`.
3. **Imutabilidade dos relatórios**: **NUNCA** edite um relatório de avaliação depois de commitado. Em caso de reprovação, corrija o código e crie um novo arquivo (`eval-02.md`, etc.).
4. **Concorrência (R07)**: Toda criação de ingresso e alteração de lotação/cancelamento deve adquirir `SELECT ... FOR UPDATE` na linha do evento dentro de transação PostgreSQL. Nunca valide lotação fora da transação bloqueada.
5. **Gateway assíncrono (R08/R11)**: O modo padrão usa o gateway simulado sem nenhuma chave real, respeitando os atrasos do brief (`0001`/`0002`/outros: 2–5s; `0003`/`0004`: 30–40s). A transição de resposta do gateway DEVE usar `WHERE id = $1 AND status = 'pending'` para jamais sobrescrever ingressos já cancelados ou estornados.
6. **Isolamento de organizador (R13)**: Toda rota `/organizer...` exige role `organizer` e valida `event.organizer_id === req.user.id` antes de renderizar qualquer dado. Em caso de mismatch, retorne `403`/`404` genérico sem vazar nenhum campo do evento.
7. **Mensagens literais**: Respeite exatamente as strings do brief:
   - Vitrine sem vaga: `Ingressos esgotados`
   - Status na UI: `pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`
   - Status na API: `pending`, `confirmed`, `declined`, `cancelled`, `refunded`
   - Check-in (ordem estrita): `Ingresso inválido para este evento`, `Evento cancelado`, `Ingresso não confirmado`, `Ingresso já utilizado`, `Entrada liberada`
   - Erros API de parceiros: `unauthorized` (401), `invalid_request` (422), `event_not_available` (404), `sold_out` (409), `ticket_not_found` (404).
8. **Gates antes de concluir**: Sempre rode `./scripts/gates.sh` antes de finalizar uma implementação ou abrir PR.

---

## 4. Estrutura do Código

```text
src/
  config.ts              # Variáveis de ambiente e defaults (gateway simulado, API key, DB)
  server.ts              # Entrypoint HTTP + recovery de jobs pendentes
  app.ts                 # Montagem do Express (middlewares, rotas web e API)
  db/
    pool.ts              # Pool PostgreSQL e helper withTransaction
    migrate.ts           # Runner de migrations SQL idempotentes
    seed.ts              # Seed idempotente (Organizador A, Organizador B, Participante)
    migrations/          # Arquivos SQL ordenados (001_*.sql, ...)
  modules/
    auth/                # F01: cadastro, login, logout, sessões, guards, API key
    events/              # F02: CRUD de eventos, publicação, vitrine, gestão
    purchases/           # F03: motor transacional de compra, gateway simulado, Meus Ingressos
    partner/             # F04: API de parceiros (contrato fixo)
    checkin/             # F05: check-in (R10) e painel de métricas (R12)
    cancellation/        # F06: cancelamento irreversível (R11)
  views/
    layout.ts            # Layout HTML base e helpers de escape/formatação BRL
tests/
  helpers/               # Setup de banco de teste isolado e helpers HTTP
  *.test.ts              # Testes unitários, integração, contrato e concorrência
scripts/
  up.sh                  # Subida única via Docker Compose + healthcheck
  down.sh                # Derrubada limpa de containers e redes
  gates.sh               # Typecheck + lint + vitest
```
