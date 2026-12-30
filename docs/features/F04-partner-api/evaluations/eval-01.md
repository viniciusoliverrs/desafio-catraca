# Relatório de Avaliação — F04 (`F04-partner-api`)

- **Data (ISO 8601)**: `2026-12-30T15:19:59Z`
- **Commit avaliado**: `1caeeff44fe59bd7301836b53fd9c1e49e5db7c1`
- **Feature**: `F04-partner-api`
- **Ferramenta**: `Antigravity — Subagente Avaliador Independente`
- **Modelo**: `Gemini`
- **Veredito Geral**: **APROVADO**

---

## 1. Resumo dos Itens do Contrato

| Item | Descrição | Status |
| --- | --- | --- |
| **C-F04-01** | Autenticação `X-Api-Key` nas 3 rotas (`XF-04`) | **APROVADO** |
| **C-F04-02** | Listagem de eventos e integração com F02 (`R02`, `R05`, `XF-05`) | **APROVADO** |
| **C-F04-03** | Contrato de compra, ordem de erros e integração com F03 (`R06`, `R07`, `R08`, `XF-06`) | **APROVADO** |
| **C-F04-04** | Consulta de ingresso de qualquer canal (`R09`, `XF-06`) | **APROVADO** |
| **C-F04-05** | Concorrência sob carga em 2 rodadas (`R07`) | **APROVADO** |
| **C-F04-06** | Gates passando (`./scripts/gates.sh`) | **APROVADO** |

## 2. Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato | Status |
| --- | --- | --- |
| `AC-F04-1` (`R02`, `R05`) | `C-F04-02` | **APROVADO** |
| `AC-F04-2` (`R06`, `R07`) | `C-F04-03` | **APROVADO** |
| `AC-F04-3` (`R07`) | `C-F04-05` | **APROVADO** |
| `AC-F04-4` (`R08`, `R09`) | `C-F04-04` | **APROVADO** |
| `XF-04` (`F01 -> F04`) | `C-F04-01` | **APROVADO** |
| `XF-05` (`F02 -> F04`) | `C-F04-02` | **APROVADO** |
| `XF-06` (`F03 -> F04`) | `C-F04-03`, `C-F04-04` | **APROVADO** |

---

## 3. Evidências Detalhadas por Item

> Ambiente HTTP real isolado executado a partir do worktree `.worktrees/F04` (branch `feat/F04-partner-api`, commit `1caeeff44fe59bd7301836b53fd9c1e49e5db7c1`) com PostgreSQL temporário `catraca-eval-f04-db` (`127.0.0.1:55404`) e servidor `node dist/server.js` em `http://127.0.0.1:3014` (`PARTNER_API_KEY=catraca-partner-key-2026`, `GATEWAY_FAST_MIN_MS=100`, `GATEWAY_FAST_MAX_MS=150`, `GATEWAY_SLOW_MIN_MS=500`, `GATEWAY_SLOW_MAX_MS=600`). Healthcheck inicial: `{"status":"ok"}`. Ao final da bateria, servidor encerrado e container `catraca-eval-f04-db` + arquivos temporários removidos.

### C-F04-01 — Autenticação `X-Api-Key` nas 3 rotas (`XF-04`)

**Verificação de código**:
- `src/app.ts` registra `app.use('/api/partner', requirePartnerApiKey)` antes dos parsers (`express.json()`), garantindo rejeição `401` inclusive em JSON malformado.
- `src/modules/partner/routes.ts` também aplica `router.use(requirePartnerApiKey)` no router de parceiros.

**Evidência HTTP real (`curl`)**:
```text
GET /events (sem chave)                    => {"error":"unauthorized"} | HTTP_STATUS:401
GET /events (chave errada)                 => {"error":"unauthorized"} | HTTP_STATUS:401
POST /purchases (sem chave)                => {"error":"unauthorized"} | HTTP_STATUS:401
POST /purchases (chave errada)             => {"error":"unauthorized"} | HTTP_STATUS:401
POST /purchases (JSON malformado sem chave)=> {"error":"unauthorized"} | HTTP_STATUS:401
GET /tickets (sem chave)                   => {"error":"unauthorized"} | HTTP_STATUS:401
GET /tickets (chave errada)                => {"error":"unauthorized"} | HTTP_STATUS:401
```

**Resultado**: **APROVADO**.

---

### C-F04-02 — Listagem de eventos e integração com F02 (`R02`, `R05`, `XF-05`)

**Verificação**:
- Evento `Jazz Rascunho` (`evt_dbb0dd99`, lotação `10`, preço `R$ 80,00`) criado como rascunho pelo Organizador A (`org-a@catraca.local`) não apareceu em `GET /api/partner/events` e recusou compra com `404 {"error":"event_not_available"}`.
- Após publicação, passou a aparecer em `GET /api/partner/events` com os 5 campos exatos (`id`, `name`, `startsAt`, `priceCents`, `availableSeats`).
- Evento cancelado (`evt_f4673807`) foi omitido da listagem e retornou `404 {"error":"event_not_available"}` na tentativa de compra.

**Evidência HTTP real (`curl`)**:
```text
Evento rascunho criado: evt_dbb0dd99
GET /api/partner/events (com apenas rascunho) => [] | HTTP_STATUS:200
POST /purchases em rascunho => {"error":"event_not_available"} | HTTP_STATUS:404
GET /api/partner/events (após publicar) => [{"id":"evt_dbb0dd99","name":"Jazz Rascunho","startsAt":"2027-06-16T00:00:00.000Z","priceCents":8000,"availableSeats":10}] | HTTP_STATUS:200
GET /api/partner/events (após cancelar evt_f4673807) => [{"id":"evt_dbb0dd99","name":"Jazz Rascunho","startsAt":"2027-06-16T00:00:00.000Z","priceCents":8000,"availableSeats":10}]
POST /purchases em cancelado => {"error":"event_not_available"} | HTTP_STATUS:404
```

**Resultado**: **APROVADO**.

---

### C-F04-03 — Contrato de compra, ordem de erros e integração com F03 (`R06`, `R07`, `R08`, `XF-06`)

**Verificação**:
- Ordem estrita de erro confirmada: `401 unauthorized` -> `422 invalid_request` -> `404 event_not_available` -> `409 sold_out`.
- Payloads inválidos (`cardNumber: "123"`, e-mail inválido, campo faltando, JSON malformado com chave válida) em evento inexistente retornaram `422 {"error":"invalid_request"}`.
- Payload válido para evento inexistente retornou `404 {"error":"event_not_available"}`.
- Em evento publicado de lotação 1 (`evt_20fe241e`, preço `R$ 120,00`):
  - Compra com cartão `4000000000000004` (recusa lenta `500–600ms`) respondeu `202` em `6.6ms` (sem aguardar o gateway) com `{"ticketId","code","status":"pending"}`.
  - Enquanto `pending`, segunda compra retornou `409 {"error":"sold_out"}` e a vitrine `GET /` exibiu `Ingressos esgotados`.
  - Após `800ms`, o ingresso mudou para `declined` e `availableSeats` voltou a `1`.
  - Compra com cartão `4000000000000002` (recusa rápida) retornou `202 pending`, mudou para `declined` após `300ms` e liberou a vaga (`availableSeats: 1`).
  - Compra com cartão `4000000000000001` (aprovação rápida) retornou `202 pending`, mudou para `confirmed` após `300ms`, manteve o evento lotado (`409 {"error":"sold_out"}`) e vitrine exibindo `Ingressos esgotados`.

**Evidência HTTP real (`curl`)**:
```text
422 cardNumber=123 em evento inexistente     => {"error":"invalid_request"} | HTTP_STATUS:422
422 email invalido em evento inexistente     => {"error":"invalid_request"} | HTTP_STATUS:422
422 campo faltando em evento inexistente     => {"error":"invalid_request"} | HTTP_STATUS:422
422 JSON malformado com chave valida         => {"error":"invalid_request"} | HTTP_STATUS:422
404 evento inexistente com payload valido    => {"error":"event_not_available"} | HTTP_STATUS:404

Evento lotação 1 criado: evt_20fe241e
POST cartão 0004 => {"ticketId":"tkt_38109eeb","code":"LKJ95WNL","status":"pending"} | HTTP_STATUS:202 | TIME:0.006620
POST enquanto pendente (lotado) => {"error":"sold_out"} | HTTP_STATUS:409
Vitrine contém 'Ingressos esgotados' enquanto lotado? => 'Ingressos esgotados'
GET ticket 0004 após 800ms => {"ticketId":"tkt_38109eeb","code":"LKJ95WNL","eventId":"evt_20fe241e","status":"declined","checkedIn":false} | HTTP_STATUS:200
Evento após recusa 0004 => {"id":"evt_20fe241e","name":"Show Lotacao 1","startsAt":"2027-07-02T00:00:00.000Z","priceCents":12000,"availableSeats":1}

POST cartão 0002 => {"ticketId":"tkt_748fc6fb","code":"YLPL7HUU","status":"pending"} | HTTP_STATUS:202
GET ticket 0002 após 300ms => {"ticketId":"tkt_748fc6fb","code":"YLPL7HUU","eventId":"evt_20fe241e","status":"declined","checkedIn":false} | HTTP_STATUS:200
Evento após recusa 0002 => {"id":"evt_20fe241e","name":"Show Lotacao 1","startsAt":"2027-07-02T00:00:00.000Z","priceCents":12000,"availableSeats":1}

POST cartão 0001 => {"ticketId":"tkt_ed9e115b","code":"KBAQCGJN","status":"pending"} | HTTP_STATUS:202
GET ticket 0001 após 300ms => {"ticketId":"tkt_ed9e115b","code":"KBAQCGJN","eventId":"evt_20fe241e","status":"confirmed","checkedIn":false} | HTTP_STATUS:200
POST após confirmação (lotado) => {"error":"sold_out"} | HTTP_STATUS:409
Vitrine após confirmação contém 'Ingressos esgotados'? => 'Ingressos esgotados'
```

**Resultado**: **APROVADO**.

---

### C-F04-04 — Consulta de ingresso de qualquer canal (`R09`, `XF-06`)

**Verificação**:
- Ingresso comprado pela vitrine (`participante@catraca.local`, `POST /events/evt_dbb0dd99/purchase`, `tkt_931b9aee`) foi consultado com sucesso via `GET /api/partner/tickets/tkt_931b9aee` retornando `200` com `ticketId`, `code`, `eventId`, `status` e `checkedIn`.
- Ingresso comprado pela API (`tkt_ed9e115b`) retornou `200` com o mesmo contrato.
- ID inexistente (`tkt_nao_existe`) retornou `404 {"error":"ticket_not_found"}`.

**Evidência HTTP real (`curl`)**:
```text
Ingresso criado via vitrine: tkt_931b9aee
GET /api/partner/tickets/tkt_931b9aee (vitrine) => {"ticketId":"tkt_931b9aee","code":"HLE87MVD","eventId":"evt_dbb0dd99","status":"confirmed","checkedIn":false} | HTTP_STATUS:200
GET /api/partner/tickets/tkt_ed9e115b (API)     => {"ticketId":"tkt_ed9e115b","code":"KBAQCGJN","eventId":"evt_20fe241e","status":"confirmed","checkedIn":false} | HTTP_STATUS:200
GET /api/partner/tickets/tkt_nao_existe         => {"error":"ticket_not_found"} | HTTP_STATUS:404
```

**Resultado**: **APROVADO**.

---

### C-F04-05 — Concorrência sob carga em 2 rodadas (`R07`)

**Verificação**:
- Em 2 rodadas independentes com eventos novos de lotação `5`, disparando `30` requisições `curl` simultâneas (`seq 30 | xargs -P 30 -n 1 ...`):
  - Exatamente `5` respostas `202` e `25` respostas `409` com corpo exato `{"error":"sold_out"}` em cada rodada.
  - Exatamente `5` registros gravados na tabela `tickets` por evento, `5` códigos distintos e `availableSeats = 0`.
- Verificado também no código (`src/modules/purchases/service.ts`): `purchaseTicket` adquire `SELECT ... FROM events WHERE id = $1 FOR UPDATE` dentro de `withTransaction`, serializando todas as compras concorrentes do mesmo evento.

**Evidência HTTP real (`curl` + SQL)**:
```text
Rodada 1 (evt_7a58a403): 202=5, 409=25 (sold_out_exact=25), DB_tickets=5, unique_codes=5, availableSeats=0
Rodada 2 (evt_ccc39216): 202=5, 409=25 (sold_out_exact=25), DB_tickets=5, unique_codes=5, availableSeats=0
```

**Resultado**: **APROVADO**.

---

### C-F04-06 — Gates passando (`./scripts/gates.sh`)

**Comando executado**:
```bash
cd /Users/vinicius/Documents/desafio-catraca/.worktrees/F04 && ./scripts/gates.sh
```

**Saída resumida (exit code 0)**:
```text
==> Typecheck
> tsc --noEmit
==> Lint
> eslint src tests
==> Subindo banco PostgreSQL isolado para testes
==> Executando testes automatizados
 ✓ tests/f04-partner-api.test.ts (6 tests) 2790ms
 ✓ tests/f03-purchases.test.ts (4 tests) 1842ms
 ✓ tests/f01-auth.test.ts (5 tests) 1190ms
 ✓ tests/f02-events.test.ts (4 tests) 859ms

 Test Files  4 passed (4)
      Tests  19 passed (19)

==> Build TypeScript
> tsc -p tsconfig.build.json

Todos os gates passaram.
```

**Resultado**: **APROVADO**.

---

## 4. Conclusão

A implementação de **F04 (`F04-partner-api`)** no commit `1caeeff44fe59bd7301836b53fd9c1e49e5db7c1` atende integralmente ao contrato (`C-F04-01` a `C-F04-06`), aos critérios do PRD (`AC-F04-1` a `AC-F04-4`) e aos critérios cross-feature (`XF-04`, `XF-05`, `XF-06`), sem desvios. **Veredito: APROVADO.**
