# Spec — F02: Gestão de Eventos e Vitrine Pública

## 1. Objetivo
Permitir que organizadores autenticados criem, listem, editem e publiquem seus próprios eventos em páginas de gestão dedicadas (`/organizer/events/:id`), com isolamento rigoroso por dono (R13), e disponibilizar a vitrine pública (`GET /`) exibindo exclusivamente eventos publicados e não cancelados (R02).

## 2. Decisões Técnicas
- **Identificadores**: IDs legíveis prefixados `evt_<8 hex aleatórios>` (ex.: `evt_a1b2c3d4`).
- **Modelo de Dados (Migration `002_events.sql`)**:
  - `events`:
    - `id TEXT PRIMARY KEY`
    - `organizer_id TEXT NOT NULL REFERENCES users(id)`
    - `name TEXT NOT NULL`
    - `starts_at TIMESTAMPTZ NOT NULL`
    - `location TEXT NOT NULL`
    - `capacity INTEGER NOT NULL CHECK (capacity >= 1)`
    - `price_cents INTEGER NOT NULL CHECK (price_cents > 0)`
    - `status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled'))`
    - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
    - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Validações (R01, R03, R11)**:
  - `name` e `location`: obrigatórios (não vazios após `trim()`).
  - `starts_at`: data válida e estritamente no futuro (`startsAt.getTime() > Date.now()`) tanto na criação quanto na edição.
  - `capacity`: inteiro >= 1. Na edição, executa `SELECT ... FOR UPDATE` na linha do evento, consulta `getOccupiedSeats(client, eventId)` e rejeita se `newCapacity < occupied`.
  - `price`: informado em reais na UI (aceita `100`, `100.00` ou `100,00`), convertido para centavos inteiros (`price_cents > 0`).
  - Edição e publicação bloqueadas se `event.status === 'cancelled'` (preparado para F06).
- **Hook de Vagas Ocupadas (R05)**:
  - `src/modules/events/occupancy.ts` exporta `getOccupiedSeats(client, eventId)` que retorna `0` enquanto a tabela `tickets` não existe (ou consulta `COUNT(*) FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')` assim que F03 cria a tabela). Assim `availableSeats = status === 'cancelled' ? 0 : Math.max(0, capacity - occupied)`.
- **Isolamento de Organizador (R13)**:
  - `GET /organizer`: lista apenas `WHERE organizer_id = $1`.
  - `GET /organizer/events/:id`, `POST /organizer/events/:id/edit`, `POST /organizer/events/:id/publish`: consultam `WHERE id = $1 AND organizer_id = $2`. Se não encontrar, retornam `403` com página genérica `"Acesso negado"` sem incluir nome, números, ingressos ou qualquer atributo do evento.

## 3. Rotas Entregues
- `GET /` -> Vitrine pública (somente eventos `published`, ordenados por `starts_at ASC`, exibindo nome, data, local, preço em `R$`, vagas disponíveis).
- `GET /organizer` -> Lista de eventos do organizador logado + link para criar novo evento.
- `GET /organizer/events/new`, `POST /organizer/events` -> Criação de evento (sempre `draft`).
- `GET /organizer/events/:id` -> Página de gestão do evento (R04) com formulário de edição, ação de publicar (quando `draft`) e slots de extensão para Painel, Check-in (F05) e Cancelamento (F06).
- `POST /organizer/events/:id/edit` -> Edição de evento.
- `POST /organizer/events/:id/publish` -> Publicação de evento (`draft -> published`).
