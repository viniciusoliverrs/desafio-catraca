# Plano — F06: Cancelamento Irreversível de Eventos

## Etapas
1. **Serviço de Cancelamento**:
   - Criar `src/modules/cancellation/service.ts` com `cancelEvent` transacional (`SELECT ... FOR UPDATE`, conversão `confirmed -> refunded` e `pending -> cancelled`).
2. **Rotas e UI de Cancelamento**:
   - Criar `src/modules/cancellation/routes.ts` com `POST /organizer/events/:id/cancel` (protegido por `requireOrganizer` + ownership).
   - Criar `src/modules/cancellation/views.ts` para o bloco de ação de cancelamento na página de gestão `/organizer/events/:id` e garantir que evento cancelado não exibe controles de edição/publicação.
   - Montar o router em `src/app.ts` e conectar o bloco na página de gestão.
3. **Testes Automatizados**:
   - Criar `tests/f06-cancellation.test.ts` validando:
     - Cancelamento de evento publicado por Organizador A muda status para `cancelled`, remove da vitrine e bloqueia edição/republicação e novas compras;
     - Conversão imediata (<10s) de `confirmed -> refunded` e `pending -> cancelled`;
     - Callback tardio do gateway (simulando cartão `0003` respondendo após cancelamento) NÃO altera o status `cancelled`;
     - Bloqueio de cancelamento por Organizador B, participante e visitante (R13 / XF-10);
     - Cancelamento rejeitado em evento ainda em rascunho ou já cancelado;
     - Consistência com `availableSeats = 0`, receita `0`, contagem de `Estornados` e rejeição de novas compras.
4. **Gates**:
   - Rodar `./scripts/gates.sh`.
