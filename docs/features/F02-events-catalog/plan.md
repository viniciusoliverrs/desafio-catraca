# Plano — F02: Gestão de Eventos e Vitrine Pública

## Etapas
1. **Migration de Eventos**:
   - Criar `src/db/migrations/002_events.sql` definindo a tabela `events` e índice por `organizer_id` e `status`.
2. **Serviço e Validação de Eventos**:
   - Criar `src/modules/events/occupancy.ts` (cálculo de `occupied` e `availableSeats`).
   - Criar `src/modules/events/service.ts` (`createEvent`, `listOrganizerEvents`, `getOrganizerEvent`, `updateEvent`, `publishEvent`, `listPublishedEvents`) com `SELECT ... FOR UPDATE` na edição.
   - Criar helpers de parsing/formatação de preço BRL (`parseBrlToCents`, `formatCentsToBrl`) e datas.
3. **Rotas e Views**:
   - Criar `src/modules/events/routes.ts` e `src/modules/events/views.ts` para vitrine (`GET /`), listagem do organizador (`GET /organizer`), criação e página de gestão (`/organizer/events/:id`).
   - Registrar rotas em `src/app.ts` com pontos de extensão limpos para F03, F05 e F06.
4. **Testes Automatizados**:
   - Criar `tests/f02-events.test.ts` validando R01 (data futura, lotação >= 1, preço > 0), R02 (rascunho oculto, publicado visível), R03 (edição de preço e lotação), R04 (página de gestão própria) e R13 (isolamento entre Organizador A, Organizador B, Participante e Visitante).
5. **Gates**:
   - Rodar `./scripts/gates.sh` e verificar 100% verde.
