# Spec — F06: Cancelamento Irreversível de Eventos

## 1. Objetivo
Permitir que o organizador dono cancele de forma irreversível um evento publicado, removendo-o da vitrine e da API de parceiros, bloqueando edição/republicação/vendas, convertendo ingressos confirmados em estornados e pendentes em cancelados em menos de 10 segundos e impedindo que respostas tardias do gateway alterem esses ingressos (R11).

## 2. Decisões Técnicas
- **Transação Atômica `cancelEvent(organizerId, eventId)` (`src/modules/cancellation/service.ts`)**:
  - Executa dentro de `withTransaction`:
    1. `SELECT id, organizer_id, status FROM events WHERE id = $1 FOR UPDATE` — trava a linha do evento, serializando contra qualquer compra concorrente (F03/F04) ou edição concorrente (F02).
    2. Se não existir ou `organizer_id !== organizerId`: lança `ForbiddenEventError` (R13).
    3. Se `status !== 'published'`: rejeita (apenas evento publicado pode ser cancelado; rascunho não é cancelado e evento já cancelado não é re-processado).
    4. `UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`.
    5. `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`.
    6. `UPDATE tickets SET status = 'cancelled', updated_at = NOW() WHERE event_id = $1 AND status = 'pending'`.
    7. Faz `COMMIT`.
- **Imunidade a Callback Tardio do Gateway (R08 + R11)**:
  - Como o `SimulatedPaymentGateway` (F03) finaliza pagamentos exclusivamente via `UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'`, qualquer resposta que chegue depois do cancelamento (ex.: cartão `0003` após 30–40s) encontra o ingresso já com `status = 'cancelled'`, afeta 0 linhas e preserva o status `cancelled` definitivamente.
  - Em complemento, o serviço de cancelamento também dispara cancelamento de timers em memória quando desejável ou deixa o callback tardio bater no guard do banco — manter o guard no banco garante correção mesmo em condições de corrida extremas.
- **Irreversibilidade e UI**:
  - Rota `POST /organizer/events/:id/cancel` protegida por `requireOrganizer` + validação de ownership.
  - Na página de gestão `/organizer/events/:id`:
    - Quando `event.status === 'published'`, exibe o botão/formulário **Cancelar evento**.
    - Quando `event.status === 'cancelled'`, oculta/remove os formulários de edição e publicação, exibe status `Cancelado` e aviso explícito de que o evento cancelado não pode ser editado nem republicado.
  - No servidor (`F02`): `POST /organizer/events/:id/edit` e `POST /organizer/events/:id/publish` já rejeitam eventos `cancelled` com erro `409`.
- **Integração Cross-Feature**:
  - Vitrine (`F02`) e `GET /api/partner/events` (`F04`) filtram `WHERE status = 'published'` -> evento cancelado some imediatamente.
  - Compras (`F03` e `F04`) validam `status === 'published'` -> API retorna `404 {"error":"event_not_available"}` e vitrine rejeita.
  - `availableSeats` (`R05`) retorna `0` quando `status === 'cancelled'`.
  - Painel (`F05`) exibe `Confirmados: 0`, `Pendentes: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00`, `Estornados: N`.
  - Check-in (`F05`) retorna `Evento cancelado` para ingressos do evento cancelado.
