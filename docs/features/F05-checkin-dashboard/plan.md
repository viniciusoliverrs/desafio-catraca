# Plano — F05: Check-in e Painel do Organizador

## Etapas
1. **Serviço de Painel e Check-in**:
   - Criar `src/modules/checkin/dashboard.ts` (`getEventDashboardMetrics`).
   - Criar `src/modules/checkin/service.ts` (`performCheckin`) seguindo a ordem estrita de R10 com lock `FOR UPDATE`.
2. **Views e Rotas**:
   - Criar `src/modules/checkin/views.ts` para renderizar o Painel (R12) e a seção de Check-in (R10).
   - Criar `src/modules/checkin/routes.ts` com `POST /organizer/events/:id/checkin`.
   - Integrar o painel e o check-in no handler da página `/organizer/events/:id` (usando o ponto de extensão limpo definido em F02) e montar o router em `src/app.ts`.
3. **Testes Automatizados**:
   - Criar `tests/f05-checkin-dashboard.test.ts` cobrindo:
     - Todas as 5 mensagens literais de R10 (código inexistente, código de outro evento, evento cancelado, ingresso pendente/recusado/estornado, ingresso já utilizado, entrada liberada);
     - Incremento de `Check-ins` mantendo `Confirmados` constante após check-in;
     - Receita respeitando alteração de preço entre compras (ex.: 2 ingressos a R$ 100,00 + 1 ingresso a R$ 150,00 = `R$ 350,00`);
     - Contagem unificada de compras da vitrine e de canal `partner`;
     - Estornados contados em `Estornados` e excluídos de `Receita` e `Confirmados`;
     - Bloqueio de Organizador B, participante e visitante no `POST /organizer/events/:id/checkin` (R13 / XF-07).
4. **Gates**:
   - Rodar `./scripts/gates.sh`.
