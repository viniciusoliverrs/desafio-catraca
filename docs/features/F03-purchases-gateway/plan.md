# Plano — F03: Motor de Compras, Concorrência, Gateway Simulado e Vitrine de Compra

## Etapas
1. **Migration de Ingressos**:
   - Criar `src/db/migrations/003_tickets.sql` com a tabela `tickets` e índices.
   - Atualizar `src/modules/events/occupancy.ts` para consultar `tickets` reais (`status IN ('pending', 'confirmed')`).
2. **Gateway Simulado Assíncrono**:
   - Criar `src/modules/purchases/gateway.ts` com validação de 16 dígitos, cálculo de resultado/atraso por sufixo, agendamento assíncrono e atualização condicional `WHERE id = $1 AND status = 'pending'`.
3. **Serviço Transacional de Compras**:
   - Criar `src/modules/purchases/service.ts` com `purchaseTicket` (`SELECT ... FOR UPDATE`), `listParticipantTickets`, geração de código único e classes de erro tipadas (`InvalidCardError`, `EventNotAvailableError`, `SoldOutError`).
4. **Integração com Vitrine e Tela "Meus ingressos"**:
   - Atualizar a vitrine em `src/modules/events/views.ts` para exibir o formulário de compra (com cartão) ou `Ingressos esgotados` quando `availableSeats === 0`.
   - Criar `src/modules/purchases/routes.ts` (`POST /events/:eventId/purchase`, `GET /my-tickets`) e registrar em `src/app.ts`.
5. **Testes Automatizados**:
   - Criar `tests/f03-purchases.test.ts` testando: validação de 16 dígitos, compra pendente imediata, aprovação (`0001`), recusa liberando vaga (`0002`/`0004`), vitrine exibindo `Ingressos esgotados`, "Meus ingressos", snapshot de preço (R03), bloqueio de redução de lotação abaixo de vagas ocupadas (XF-03), e teste de rajada concorrente (30 chamadas simultâneas para lotação 5 -> 5 sucessos e 25 `SoldOutError`).
6. **Gates**:
   - Rodar `./scripts/gates.sh`.
