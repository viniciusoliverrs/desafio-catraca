# Spec — F04: API de Parceiros

## 1. Objetivo
Expor a API HTTP JSON fixa para parceiros externos autenticados via `X-Api-Key`, compartilhando integralmente o estoque, o motor transacional de concorrência e o gateway simulado com a vitrine pública.

## 2. Contrato HTTP Fixo
Todas as rotas sob `/api/partner` exigem o cabeçalho `X-Api-Key`. Sem o cabeçalho ou com chave inválida, respondem `401` com `{"error":"unauthorized"}`.

### 2.1 `GET /api/partner/events`
- Retorna `200` com array JSON contendo somente eventos `published` (não rascunho e não cancelado), ordenados por `starts_at ASC`:
  ```json
  [
    {
      "id": "evt_8f2k",
      "name": "Jazz no Porão",
      "startsAt": "2026-12-05T21:00:00.000Z",
      "priceCents": 10000,
      "availableSeats": 2
    }
  ]
  ```

### 2.2 `POST /api/partner/events/:eventId/purchases`
- Corpo JSON esperado: `{ "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }`.
- Ordem estrita de validação após a autenticação (`401 unauthorized`):
  1. **Corpo inválido (`422 {"error":"invalid_request"}`)**: `buyerEmail` ausente, não-string ou e-mail mal formado (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`); OU `cardNumber` ausente, não-string ou sem exatamente 16 dígitos (`/^\d{16}$/`).
  2. **Evento indisponível (`404 {"error":"event_not_available"}`)**: evento inexistente, em rascunho (`draft`) ou cancelado (`cancelled`).
  3. **Sem vaga (`409 {"error":"sold_out"}`)**: `occupied >= capacity` dentro da transação com `SELECT ... FOR UPDATE`.
- Sucesso: retorna `202` imediatamente sem aguardar o gateway:
  ```json
  { "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "status": "pending" }
  ```
- Compras via API gravam `user_id = NULL` e `channel = 'partner'`, mas contam normalmente na lotação, painel, check-in e cancelamento.

### 2.3 `GET /api/partner/tickets/:ticketId`
- Consulta ingresso de qualquer canal (`storefront` ou `partner`).
- Inexistente: `404 {"error":"ticket_not_found"}`.
- Encontrado: `200`:
  ```json
  {
    "ticketId": "tkt_51xq",
    "code": "K7Q2M9XA",
    "eventId": "evt_8f2k",
    "status": "confirmed",
    "checkedIn": false
  }
  ```

## 3. Decisões Técnicas
- Módulo isolado em `src/modules/partner/routes.ts` e `src/modules/partner/service.ts` para minimizar conflito na wave paralela.
- Reutiliza `requirePartnerApiKey` (F01), `listPublishedEvents` (F02) e `purchaseTicket` (F03).
- Tratamento de JSON malformado no body parser para `/api/partner/*` devolve `422 {"error":"invalid_request"}` (após autenticação da chave).
