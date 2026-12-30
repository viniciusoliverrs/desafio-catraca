# Spec — F05: Check-in e Painel do Organizador

## 1. Objetivo
Integrar na página de gestão do evento (`/organizer/events/:id`) o painel de métricas em tempo real (a cada carregamento da página) e o fluxo de check-in por código de ingresso, obedecendo rigorosamente às regras R10, R12 e R13 para compras tanto da vitrine quanto da API de parceiros.

## 2. Decisões Técnicas
- **Serviço de Painel (`src/modules/checkin/dashboard.ts`) — R12**:
  - Consulta única agregada sobre `events` + `tickets` para o `eventId` (sem filtrar por canal, somando `storefront` e `partner`):
    - `confirmed`: `COUNT(*) FILTER (WHERE status = 'confirmed')` — inclui confirmados que já passaram pelo check-in.
    - `pending`: `COUNT(*) FILTER (WHERE status = 'pending')`.
    - `checkedIn`: `COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)`.
    - `refunded`: `COUNT(*) FILTER (WHERE status = 'refunded')`.
    - `revenueCents`: `COALESCE(SUM(price_cents_paid) FILTER (WHERE status = 'confirmed'), 0)` — usa o preço histórico pago em cada compra confirmada (R03, R12); ingressos estornados, cancelados, pendentes e recusados NÃO entram na receita.
    - `availableSeats`: `event.status === 'cancelled' ? 0 : Math.max(0, event.capacity - (confirmed + pending))` (R05).
  - Formatação da receita na UI: `R$ 350,00`, `R$ 0,00` (BRL com 2 casas decimais e vírgula).
- **Serviço de Check-in (`src/modules/checkin/service.ts`) — R10**:
  - Executa dentro de `withTransaction`:
    1. Carrega o evento com `WHERE id = $1 AND organizer_id = $2` (garante R13).
    2. Normaliza o código (`code.trim().toUpperCase()`).
    3. Busca o ingresso exclusivamente para este evento com lock: `SELECT id, status, checked_in FROM tickets WHERE event_id = $1 AND UPPER(code) = $2 FOR UPDATE`.
    4. Avalia na **ordem estrita** definida em R10:
       - **1º** Ingresso não encontrado (não existe OU pertence a outro evento): retorna `{ ok: false, message: 'Ingresso inválido para este evento' }`.
       - **2º** `event.status === 'cancelled'`: retorna `{ ok: false, message: 'Evento cancelado' }`.
       - **3º** `ticket.status !== 'confirmed'`: retorna `{ ok: false, message: 'Ingresso não confirmado' }`.
       - **4º** `ticket.checked_in === true`: retorna `{ ok: false, message: 'Ingresso já utilizado' }`.
       - **5º** Caso contrário: `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1` e retorna `{ ok: true, message: 'Entrada liberada' }`.
- **UI na Página de Gestão (`/organizer/events/:id`)**:
  - Renderiza seção **Painel do Evento** com rótulos exatos: `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita`, `Estornados`.
  - Renderiza seção **Check-in** com formulário `POST /organizer/events/:id/checkin` (campo `code`) e banner exibindo exatamente a mensagem retornada. Quando o evento está `cancelled`, também informa `Evento cancelado` mantendo o comportamento exato da lista de R10 caso um código seja submetido.
- **Rotas**:
  - `POST /organizer/events/:id/checkin` (protegida por `requireOrganizer` + validação de ownership R13).
  - Função plugável `renderEventDashboardSection` e `renderCheckinSection` consumida pela página de gestão `/organizer/events/:id`.
