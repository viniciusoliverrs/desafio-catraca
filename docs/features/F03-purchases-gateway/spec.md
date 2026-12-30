# Spec — F03: Motor de Compras, Concorrência, Gateway Simulado e Vitrine de Compra

## 1. Objetivo
Implementar a tabela `tickets`, o serviço transacional de compra com controle rigoroso de concorrência (R07), o gateway de pagamento simulado assíncrono (R08), o fluxo de compra na vitrine pública (exibindo `Ingressos esgotados` quando sem vaga) e a página "Meus ingressos" (R09), além de conectar a contagem real de vagas ocupadas à edição de lotação em F02 (R03).

## 2. Decisões Técnicas
- **Modelo de Dados (Migration `003_tickets.sql`)**:
  - `tickets`:
    - `id TEXT PRIMARY KEY` (formato `tkt_<8 hex>`)
    - `event_id TEXT NOT NULL REFERENCES events(id)`
    - `user_id TEXT NULL REFERENCES users(id)` (preenchido na vitrine; `NULL` em compras da API de parceiros)
    - `buyer_email TEXT NOT NULL`
    - `code TEXT NOT NULL UNIQUE` (8 caracteres alfanuméricos maiúsculos `[A-Z2-9]`)
    - `status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded'))`
    - `price_cents_paid INTEGER NOT NULL` (snapshot do `events.price_cents` no momento da compra — R03/R12)
    - `checked_in BOOLEAN NOT NULL DEFAULT FALSE`
    - `checked_in_at TIMESTAMPTZ NULL`
    - `channel TEXT NOT NULL CHECK (channel IN ('storefront', 'partner'))`
    - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
    - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - Índice em `tickets(event_id, status)` e `tickets(user_id, created_at DESC)`.
- **Garantia de Concorrência (R07)**:
  - Toda compra executa dentro de `withTransaction`:
    1. Valida `cardNumber` (`/^\d{16}$/`) antes de abrir transação ou criar ingresso.
    2. `SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE` — bloqueia exclusivamente a linha do evento no PostgreSQL, serializando compras simultâneas no mesmo evento sem bloquear outros eventos.
    3. Se o evento não existir ou `status !== 'published'`, lança `EventNotAvailableError`.
    4. `SELECT COUNT(*)::int AS occupied FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
    5. Se `occupied >= event.capacity`, lança `SoldOutError`.
    6. Insere o ingresso com `status = 'pending'`, `price_cents_paid = event.price_cents` e `code` único.
    7. Faz `COMMIT` da transação.
    8. Somente APÓS o commit, agenda o processamento assíncrono no `SimulatedPaymentGateway` (não aguarda o gateway — R06).
- **Gateway de Pagamento Simulado (R08 / R11)**:
  - Regras de resposta pelo sufixo do cartão de 16 dígitos:
    - Final `0001`: `approved`, atraso entre `2000` e `3500` ms (dentro de 2–5s).
    - Final `0002`: `declined`, atraso entre `2000` e `3500` ms (dentro de 2–5s).
    - Final `0003`: `approved`, atraso entre `31000` e `36000` ms (dentro de 30–40s).
    - Final `0004`: `declined`, atraso entre `31000` e `36000` ms (dentro de 30–40s).
    - Qualquer outro final: `declined`, atraso entre `2000` e `3500` ms (dentro de 2–5s).
  - Variáveis opcionais apenas para testes automatizados (`GATEWAY_FAST_MIN_MS`, `GATEWAY_FAST_MAX_MS`, `GATEWAY_SLOW_MIN_MS`, `GATEWAY_SLOW_MAX_MS`). No modo padrão (Docker/produção local), os valores padrão respeitam estritamente o brief e não exigem nenhuma chave externa.
  - Callback do gateway executa transição atômica:
    `UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'`
    Garantindo que, se o evento tiver sido cancelado antes da resposta (F06), o ingresso já em `cancelled` ou `refunded` jamais seja sobrescrito.
- **Rótulos de Status na UI**:
  - `pending` -> `pendente`, `confirmed` -> `confirmado`, `declined` -> `recusado`, `cancelled` -> `cancelado`, `refunded` -> `estornado`.
- **Vitrine e "Meus ingressos"**:
  - Na vitrine (`GET /`): eventos com `availableSeats === 0` exibem `Ingressos esgotados` no lugar do formulário de compra; eventos com vaga permitem compra para participante logado (ou exibem link para entrar/criar conta).
  - `POST /events/:eventId/purchase`: exige `requireParticipant`, valida cartão 16 dígitos, chama `purchaseTicket`. Se esgotar simultaneamente, exibe `Ingressos esgotados`. Em sucesso, redireciona para `/my-tickets` onde o ingresso já aparece como `pendente`.
  - `GET /my-tickets`: exige `requireParticipant`, lista cada ingresso comprado pelo usuário com nome do evento, rótulo do status em português e código único.
