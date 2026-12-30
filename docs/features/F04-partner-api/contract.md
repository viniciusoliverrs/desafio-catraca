# Contrato de Avaliação — F04: API de Parceiros

## Pré-requisitos de Ambiente
- `F01`, `F02` e `F03` concluídas e aprovadas.
- `./scripts/gates.sh` e servidor HTTP acessível para validar chamadas `curl`.

## Itens Verificáveis

| Item | O que verificar | Comando / Evidência esperada |
| --- | --- | --- |
| **C-F04-01** | Autenticação `X-Api-Key` nas 3 rotas (XF-04) | Sem cabeçalho `X-Api-Key` e com chave errada, `GET /api/partner/events`, `POST /api/partner/events/x/purchases` e `GET /api/partner/tickets/x` respondem todas `401` com `{"error":"unauthorized"}`. |
| **C-F04-02** | Listagem de eventos e integração com F02 (R02, R05, XF-05) | Evento em rascunho não aparece em `GET /api/partner/events` e compra nele retorna `404 {"error":"event_not_available"}`. Evento publicado aparece com `id`, `name`, `startsAt`, `priceCents` e `availableSeats` exatos. |
| **C-F04-03** | Contrato de compra, ordem de erros e integração com F03 (R06, R07, R08, XF-06) | Corpo inválido (`cardNumber: "123"`, e-mail inválido, campo faltando) retorna `422 {"error":"invalid_request"}` mesmo para evento inexistente; evento inexistente/rascunho/cancelado retorna `404 {"error":"event_not_available"}`; evento sem vaga retorna `409 {"error":"sold_out"}` e a vitrine exibe `Ingressos esgotados`; compra válida retorna `202` com `ticketId`, `code`, `status: "pending"` sem esperar o gateway e atualiza conforme o cartão (`0001` -> `confirmed`, `0002`/`0004` -> `declined` liberando vaga). |
| **C-F04-04** | Consulta de ingresso de qualquer canal (R09, XF-06) | `GET /api/partner/tickets/:ticketId` retorna `200` com `ticketId`, `code`, `eventId`, `status` e `checkedIn` tanto para ingresso comprado pela API quanto para ingresso comprado pela vitrine; ID inexistente retorna `404 {"error":"ticket_not_found"}`. |
| **C-F04-05** | Concorrência sob carga em 2 rodadas (R07) | Em duas rodadas independentes com eventos novos de lotação 5, 30 chamadas simultâneas a `POST /api/partner/events/:id/purchases` resultam em exatamente `5` respostas `202` e `25` respostas `409` em ambas as rodadas. |
| **C-F04-06** | Gates passando | `./scripts/gates.sh` retorna exit code 0. |

## Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato |
| --- | --- |
| `AC-F04-1` (R02, R05) | `C-F04-02` |
| `AC-F04-2` (R06, R07) | `C-F04-03` |
| `AC-F04-3` (R07) | `C-F04-05` |
| `AC-F04-4` (R08, R09) | `C-F04-04` |
| `XF-04` (`F01 -> F04`) | `C-F04-01` |
| `XF-05` (`F02 -> F04`) | `C-F04-02` |
| `XF-06` (`F03 -> F04`) | `C-F04-03`, `C-F04-04` |
