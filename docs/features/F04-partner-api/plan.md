# Plano — F04: API de Parceiros

## Etapas
1. **Serviço e Validação de Parceiros**:
   - Criar `src/modules/partner/service.ts` com validação estrita de `buyerEmail` e `cardNumber`, serialização de eventos e consulta de ticket por ID (qualquer canal).
2. **Router `/api/partner`**:
   - Criar `src/modules/partner/routes.ts` aplicando `requirePartnerApiKey` primeiro e implementando as 3 rotas do contrato fixo com a ordem exata de erros (`401 -> 422 -> 404 -> 409`).
   - Registrar o router em `src/app.ts`.
3. **Testes Automatizados e Carga Concorrente**:
   - Criar `tests/f04-partner-api.test.ts` validando:
     - `401 unauthorized` sem cabeçalho e com chave errada nas 3 rotas;
     - `GET /api/partner/events` omitindo rascunhos/cancelados e exibindo `availableSeats` e `priceCents`;
     - Ordem de erros (`422` antes de `404`, `404` antes de `409`);
     - `202 pending` -> `confirmed` (`0001`) e `declined` (`0002`) liberando vaga;
     - Consulta de ingresso comprado pela vitrine em `GET /api/partner/tickets/:id` e `404 ticket_not_found`;
     - Duas rodadas independentes de 30 compras simultâneas (lotação 5) verificando exatamente `5x 202` e `25x 409`.
4. **Gates**:
   - Rodar `./scripts/gates.sh`.
