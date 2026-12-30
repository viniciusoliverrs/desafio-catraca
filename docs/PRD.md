# PRD — Catraca MVP

## 1. Visão Geral

**Catraca** é uma plataforma de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups). O produto atende quatro perfis:

- **Visitante**: consulta a vitrine pública sem login.
- **Participante**: cria conta (nome, e-mail, senha), autentica-se, compra ingressos na vitrine e acompanha seus ingressos em "Meus ingressos".
- **Organizador**: contas criadas exclusivamente pela seed; cria, edita, publica, cancela, acompanha o painel e executa o check-in apenas nos próprios eventos.
- **Parceiro**: sistema externo que consome a API de parceiros autenticada via cabeçalho `X-Api-Key`.

### Status de Ingresso (Domínio Único)

| Rótulo (UI) | Valor (API) | Regra de aplicação |
| --- | --- | --- |
| `pendente` | `pending` | Compra criada, aguardando resposta do gateway |
| `confirmado` | `confirmed` | Gateway aprovou o pagamento |
| `recusado` | `declined` | Gateway recusou o pagamento |
| `cancelado` | `cancelled` | Estava `pending` quando o evento foi cancelado |
| `estornado` | `refunded` | Estava `confirmed` quando o evento foi cancelado |

O check-in (`checkedIn`) é um atributo booleano independente do status do ingresso.

---

## 2. Features, Provides & Consumes

O MVP está dividido em **6 features** (`F01` a `F06`), organizadas em **4 waves**.

### F01 — Autenticação, Controle de Acesso e Harness (`F01-auth-access`)
- **Provides**:
  - Infraestrutura executável via Docker Compose (`app` + `postgres`), scripts `./scripts/up.sh`, `./scripts/down.sh`, `./scripts/gates.sh`, `AGENTS.md`, migrations e seed idempotente (Organizador A, Organizador B e Participante da seed).
  - Tabela `users` e `sessions`, cadastro de participante, login e logout com cookies `HttpOnly`.
  - Middlewares `requireAuth`, `requireOrganizer`, `requireParticipant` e `requirePartnerApiKey` (`401 {"error":"unauthorized"}`).
  - Layout HTML base, navegação por perfil e helpers de formatação/validação.
- **Consumes**: Nenhuma (camada fundacional).
- **Regras cobertas**: R13 (controle de acesso por perfil), autenticação da API de parceiros.

### F02 — Gestão de Eventos e Vitrine Pública (`F02-events-catalog`)
- **Provides**:
  - Tabela `events` (`id`, `organizer_id`, `name`, `starts_at`, `location`, `capacity`, `price_cents`, `status`, timestamps).
  - Serviço de eventos: criação (sempre como `draft`), edição (validando data futura, lotação mínima e proteção contra edição de cancelado), publicação, listagem do organizador com isolamento por dono (`R13`), página de gestão em `/organizer/events/:id` (`R04`) e consulta de eventos publicados com cálculo de `availableSeats` (`R05`).
  - Vitrine pública (`GET /`) exibindo somente eventos `published` (`R02`).
- **Consumes**:
  - `F01`: `requireOrganizer`, sessão de usuário, pool PostgreSQL, layout HTML base.
- **Regras cobertas**: R01, R02, R03, R04, R05, R13.

### F03 — Motor de Compras, Concorrência, Gateway Simulado e Vitrine de Compra (`F03-purchases-gateway`)
- **Provides**:
  - Tabela `tickets` (`id`, `event_id`, `user_id`, `buyer_email`, `code`, `status`, `price_cents_paid`, `checked_in`, `checked_in_at`, timestamps).
  - Motor transacional `purchaseTicket` com bloqueio pessimista por linha do evento (`SELECT ... FOR UPDATE`), garantindo `occupied <= capacity` sob concorrência (`R07`), gravação do preço vigente (`price_cents_paid`, `R03`) e código único (`code`, `R09`).
  - `SimulatedPaymentGateway` assíncrono (validação de 16 dígitos, regras de final `0001`/`0002`/`0003`/`0004`/outros, atrasos de 2–5s e 30–40s configuráveis apenas para testes) com atualização atômica `WHERE id = $1 AND status = 'pending'` (`R08`, proteção para `R11`).
  - Compra na vitrine (exibindo `Ingressos esgotados` sem vaga) e tela "Meus ingressos" (`/my-tickets`) (`R06`, `R07`, `R08`, `R09`).
  - Hook real de vagas ocupadas (`pending + confirmed`) consumido pela validação de redução de lotação de `F02` (`R03`, `R05`).
- **Consumes**:
  - `F01`: `requireParticipant`, sessão de usuário, pool PostgreSQL, layout base.
  - `F02`: tabela `events`, verificação de status `published`, capacidade/preço do evento e vitrine pública.
- **Regras cobertas**: R03, R05, R06, R07, R08, R09.

### F04 — API de Parceiros (`F04-partner-api`)
- **Provides**:
  - `GET /api/partner/events` — listagem de eventos publicados e não cancelados com `id`, `name`, `startsAt`, `priceCents`, `availableSeats`.
  - `POST /api/partner/events/:eventId/purchases` — compra assíncrona (`202` com `ticketId`, `code`, `status: "pending"`), validando erros na ordem estrita: `401 unauthorized` -> `422 invalid_request` -> `404 event_not_available` -> `409 sold_out`.
  - `GET /api/partner/tickets/:ticketId` — consulta de ingresso de qualquer canal (`200` com `ticketId`, `code`, `eventId`, `status`, `checkedIn`; `404 ticket_not_found`).
  - Suíte automatizada de contrato e teste de carga concorrente (30 compras simultâneas para lotação 5 -> 5x `202` e 25x `409`).
- **Consumes**:
  - `F01`: middleware `requirePartnerApiKey`.
  - `F02`: consulta de eventos publicados e cálculo de `availableSeats`.
  - `F03`: `purchaseTicket`, tabela `tickets` e processamento assíncrono do gateway.
- **Regras cobertas**: R02, R05, R06, R07, R08, R09 + contrato fixo da API de parceiros.

### F05 — Check-in e Painel do Organizador (`F05-checkin-dashboard`)
- **Provides**:
  - Serviço de check-in aplicando a ordem estrita de prioridade de `R10` (`Ingresso inválido para este evento` -> `Evento cancelado` -> `Ingresso não confirmado` -> `Ingresso já utilizado` -> `Entrada liberada`) com gravação atômica de `checked_in = true`.
  - Serviço de métricas do painel (`R12`) agregando vitrine e API: `Confirmados` (incluindo check-ins), `Pendentes`, `Check-ins`, `Vagas disponíveis` (`R05`), `Receita` (soma de `price_cents_paid` dos confirmados) e `Estornados`.
  - UI de Painel e Check-in integrada à página de gestão `/organizer/events/:id`.
- **Consumes**:
  - `F01`: `requireOrganizer` e isolamento de perfil.
  - `F02`: página de gestão `/organizer/events/:id`, ownership do evento (`R13`) e capacidade/status.
  - `F03`: tabela `tickets` (`status`, `price_cents_paid`, `code`, `checked_in`) de compras da vitrine e da API.
- **Regras cobertas**: R03, R04, R05, R10, R12, R13.

### F06 — Cancelamento Irreversível de Eventos (`F06-event-cancellation`)
- **Provides**:
  - Operação transacional `cancelEvent` (restrita a eventos `published` do organizador dono): trava o evento (`SELECT ... FOR UPDATE`), altera status para `cancelled`, converte `confirmed -> refunded` e `pending -> cancelled` atomicamente em menos de 10 segundos.
  - Garantia de irreversibilidade: impede edição, republicação e novas vendas; resposta tardia do gateway não altera ingressos já cancelados ou estornados (`R11`).
  - Ação de cancelamento na página de gestão `/organizer/events/:id` e bloqueio de edição/publicação na UI e no servidor.
- **Consumes**:
  - `F01`: `requireOrganizer` e sessão do organizador.
  - `F02`: tabela `events`, página de gestão `/organizer/events/:id`, regra de exibição da vitrine e bloqueio de edição/publicação.
  - `F03`: tabela `tickets` e transição condicional `WHERE status = 'pending'` do gateway assíncrono.
- **Regras cobertas**: R02, R04, R05, R10, R11, R12, R13.

---

## 3. Grafo de Dependências e Waves

```mermaid
graph TD
  F01["F01: Auth, Acesso e Harness"]
  F02["F02: Eventos e Vitrine"]
  F03["F03: Compras, Concorrência e Gateway"]
  F04["F04: API de Parceiros"]
  F05["F05: Check-in e Painel"]
  F06["F06: Cancelamento Irreversível"]

  F01 --> F02
  F01 --> F03
  F02 --> F03

  F01 --> F04
  F02 --> F04
  F03 --> F04

  F01 --> F05
  F02 --> F05
  F03 --> F05

  F01 --> F06
  F02 --> F06
  F03 --> F06
```

### Plano de Waves

| Wave | Features | Modo de execução | Motivação |
| --- | --- | --- | --- |
| **Wave 1** | `F01` | Sequencial | Estabelece Docker, banco, migrations, seed, autenticação, controle de acesso e harness |
| **Wave 2** | `F02` | Sequencial | Cria o domínio de eventos, página de gestão e vitrine pública |
| **Wave 3** | `F03` | Sequencial | Cria o motor transacional de ingressos, lock de concorrência e gateway simulado |
| **Wave 4** | `F04`, `F05`, `F06` | **Paralelo (3 worktrees + 3 PRs)** | Todas dependem apenas de `F01`–`F03` e operam em módulos ortogonais integrados por PRs |

---

## 4. Critérios de Aceite por Feature

### F01 — Autenticação, Controle de Acesso e Harness
- **AC-F01-1**: `./scripts/up.sh` sobe o ambiente completo a partir de um clone limpo com migrations e seed idempotente (Organizador A, Organizador B e Participante da seed); `./scripts/down.sh` encerra todos os containers e portas; subir novamente funciona sem erro.
- **AC-F01-2**: `./scripts/gates.sh` executa typecheck, lint e testes automatizados e passa com exit code 0.
- **AC-F01-3**: Visitante consegue criar conta de participante (nome, e-mail, senha), entrar e sair; não existe cadastro de organizador pela interface.
- **AC-F01-4 (R13)**: Visitante (deslogado) e Participante são bloqueados ao tentar acessar qualquer rota da área de organizador (`/organizer...`).
- **AC-F01-5**: O middleware de parceiros rejeita requisições sem `X-Api-Key` ou com chave inválida retornando `401` e `{"error":"unauthorized"}`.

### F02 — Gestão de Eventos e Vitrine Pública
- **AC-F02-1 (R01)**: Criar ou editar evento exige nome, data/hora de início no futuro, local, lotação inteira >= 1 e preço > 0; datas no passado são rejeitadas.
- **AC-F02-2 (R02)**: Todo evento nasce como rascunho (`draft`) e não aparece na vitrine pública; ao publicar (`published`), passa a aparecer na vitrine com vagas disponíveis (`R05`).
- **AC-F02-3 (R03)**: Editar evento permite aumentar lotação e alterar preço; tentar reduzir lotação abaixo das vagas ocupadas é rejeitado.
- **AC-F02-4 (R04)**: Cada evento possui URL própria de gestão (`/organizer/events/:id`) com ações de edição e publicação.
- **AC-F02-5 (R13)**: Organizador B não visualiza eventos do Organizador A na listagem nem ao abrir diretamente `/organizer/events/:id` de um evento de A (nenhum dado do evento é exposto).

### F03 — Motor de Compras, Concorrência, Gateway Simulado e Vitrine de Compra
- **AC-F03-1 (R06, R08)**: Compra pela vitrine valida cartão com exatamente 16 dígitos antes de criar ingresso, nasce `pendente`, ocupa vaga imediatamente sem aguardar o gateway e muda para `confirmado` (final `0001`, 2–5s) ou `recusado` (final `0002`/outros em 2–5s; `0004` em 30–40s; `0003` aprovado em 30–40s).
- **AC-F03-2 (R05, R08)**: Enquanto `pendente`, o ingresso reduz `vagas disponíveis`; se o gateway recusar (`recusado`), a vaga é liberada automaticamente.
- **AC-F03-3 (R07)**: Sem vaga disponível, a vitrine exibe `Ingressos esgotados` e recusa novas compras; sob compras simultâneas, `occupied` nunca ultrapassa `capacity`.
- **AC-F03-4 (R09)**: Cada ingresso gera um código único e aparece em "Meus ingressos" (`/my-tickets`) com nome do evento, status em português e código.
- **AC-F03-5 (R03)**: Cada ingresso grava o preço vigente no momento da compra (`price_cents_paid`), não sendo afetado por edições futuras de preço do evento.

### F04 — API de Parceiros
- **AC-F04-1 (R02, R05)**: `GET /api/partner/events` retorna `200` com lista de eventos publicados e não cancelados contendo `id`, `name`, `startsAt`, `priceCents` e `availableSeats`.
- **AC-F04-2 (R06, R07)**: `POST /api/partner/events/{eventId}/purchases` retorna `202` com `ticketId`, `code`, `status: "pending"` sem esperar o gateway, e valida erros na ordem exata: `401 unauthorized` -> `422 invalid_request` -> `404 event_not_available` -> `409 sold_out`.
- **AC-F04-3 (R07)**: Em duas rodadas independentes com evento de lotação 5, 30 compras simultâneas pela API resultam em exatamente 5 respostas `202` e 25 respostas `409`.
- **AC-F04-4 (R08, R09)**: `GET /api/partner/tickets/{ticketId}` retorna `200` com `ticketId`, `code`, `eventId`, `status` e `checkedIn` para ingressos de qualquer canal, ou `404 {"error":"ticket_not_found"}` quando inexistente.

### F05 — Check-in e Painel do Organizador
- **AC-F05-1 (R10)**: Na página de gestão (`/organizer/events/:id`), o check-in avalia rigorosamente nesta ordem e exibe a mensagem exata:
  1. Código inexistente ou de outro evento: `Ingresso inválido para este evento`
  2. Evento cancelado: `Evento cancelado`
  3. Ingresso não confirmado: `Ingresso não confirmado`
  4. Ingresso já utilizado: `Ingresso já utilizado`
  5. Válido: `Entrada liberada` (marcando `checkedIn = true`).
- **AC-F05-2 (R12, R05, R03)**: O painel da página de gestão exibe `Confirmados` (incluindo check-ins), `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (soma do preço pago em cada compra confirmada, em reais) e `Estornados`, somando vendas da vitrine e da API.
- **AC-F05-3 (R04, R13)**: Painel e check-in só são acessíveis pelo organizador dono do evento.

### F06 — Cancelamento Irreversível de Eventos
- **AC-F06-1 (R11, R02, R04)**: Organizador dono cancela evento publicado na página de gestão; o evento sai imediatamente da vitrine e não pode ser editado nem republicado.
- **AC-F06-2 (R11, R05)**: Em até 10 segundos do cancelamento, ingressos `confirmed` viram `refunded` (`estornado`), ingressos `pending` viram `cancelled` (`cancelado`), e vagas disponíveis viram `0`.
- **AC-F06-3 (R11, R08)**: Se o gateway responder depois do cancelamento (ex.: cartão `0003` respondendo após 30–40s), o ingresso permanece `cancelled` e nunca muda para `confirmed` ou `declined`.

---

## 5. Critérios Cross-Feature (Mapeamento Completo de Dependências)

Cada dependência do grafo possui ao menos um critério verificável que comprova a integração entre provedor e consumidor:

| Dependência | ID | Critério Cross-Feature | Regras |
| --- | --- | --- | --- |
| `F01 -> F02` | **XF-01** | Organizador autenticado via sessão de `F01` cria, edita e publica evento em `F02`; visitante/participante ou Organizador B autenticado por `F01` recebe bloqueio sem vazamento de dados ao acessar `/organizer/events/:id` de `F02`. | R04, R13 |
| `F01 -> F03` | **XF-02** | Participante criado e autenticado via `F01` efetua compra na vitrine em `F03` e visualiza seus ingressos em "Meus ingressos" vinculados à sua conta. | R06, R09 |
| `F02 -> F03` | **XF-03** | Apenas evento publicado em `F02` aceita compra em `F03`; ingressos pendentes/confirmados criados em `F03` ocupam vagas exibidas na vitrine de `F02` e bloqueiam a redução da lotação abaixo de `occupied` na edição de `F02`. | R02, R03, R05, R07 |
| `F01 -> F04` | **XF-04** | Todas as três rotas de `F04` usam o middleware `X-Api-Key` de `F01` e retornam `401 {"error":"unauthorized"}` quando a chave está ausente ou incorreta. | API Auth |
| `F02 -> F04` | **XF-05** | Evento criado em rascunho em `F02` não aparece em `GET /api/partner/events` e retorna `404 event_not_available` em `POST /purchases`; após publicado em `F02`, aparece com `priceCents` e `availableSeats` corretos. | R02, R05 |
| `F03 -> F04` | **XF-06** | Compra via `POST /api/partner/events/:id/purchases` (`F04`) aciona `purchaseTicket` e o gateway simulado de `F03`, reduzindo vagas na vitrine de `F03` (exibindo `Ingressos esgotados` ao atingir 0) e atualizando status via `GET /api/partner/tickets/:id` conforme resposta do gateway; ingressos da vitrine (`F03`) também são consultáveis na API (`F04`). | R05, R06, R07, R08, R09 |
| `F01 -> F05` | **XF-07** | Somente o organizador dono autenticado por `F01` consegue ler o painel e executar POST de check-in em `F05`; outro organizador, participante ou visitante são bloqueados. | R13 |
| `F02 -> F05` | **XF-08** | A página de gestão `/organizer/events/:id` de `F02` incorpora o painel e o check-in de `F05`, usando a lotação e alterações de preço feitas em `F02` para calcular vagas disponíveis e receita. | R03, R04, R05, R12 |
| `F03 -> F05` | **XF-09** | Compras feitas pela vitrine (`F03`) e pela API (`F04`) aparecem unificadas no painel (`Confirmados`, `Pendentes`, `Check-ins`, `Receita` com preço vigente por compra) e passam no check-in (`F05`) respeitando status do gateway e código único (inclusive rejeitando código de outro evento). | R03, R09, R10, R12 |
| `F01 -> F06` | **XF-10** | Apenas o organizador dono autenticado por `F01` pode invocar o cancelamento em `F06`; outro organizador, participante ou visitante são bloqueados. | R11, R13 |
| `F02 -> F06` | **XF-11** | Ao cancelar um evento em `F06`, ele some da vitrine de `F02` (e de `GET /api/partner/events` em `F04`, retornando `404 event_not_available` na compra) e a edição/republicação em `F02` fica bloqueada. | R02, R11 |
| `F03 -> F06` | **XF-12** | Ao cancelar evento em `F06` com ingresso confirmado e ingresso pendente (cartão `0003`), os status mudam para `refunded` e `cancelled` em até 10s, a resposta tardia do gateway de `F03` não altera os status, o painel de `F05` passa a mostrar `Confirmados 0`, `Receita R$ 0,00`, `Vagas disponíveis 0`, `Estornados 1`, e o check-in de `F05` retorna `Evento cancelado`. | R05, R08, R10, R11, R12 |

---

## 6. Matriz de Rastreabilidade (R01–R13)

| Regra | Critérios no PRD |
| --- | --- |
| **R01** | `AC-F02-1` |
| **R02** | `AC-F02-2`, `AC-F04-1`, `AC-F06-1`, `XF-03`, `XF-05`, `XF-11` |
| **R03** | `AC-F02-3`, `AC-F03-5`, `AC-F05-2`, `XF-03`, `XF-08`, `XF-09` |
| **R04** | `AC-F02-4`, `AC-F05-3`, `AC-F06-1`, `XF-01`, `XF-08` |
| **R05** | `AC-F02-2`, `AC-F03-2`, `AC-F04-1`, `AC-F05-2`, `AC-F06-2`, `XF-03`, `XF-05`, `XF-06`, `XF-08`, `XF-12` |
| **R06** | `AC-F03-1`, `AC-F04-2`, `XF-02`, `XF-06` |
| **R07** | `AC-F03-3`, `AC-F04-2`, `AC-F04-3`, `XF-03`, `XF-06` |
| **R08** | `AC-F03-1`, `AC-F03-2`, `AC-F04-4`, `AC-F06-3`, `XF-06`, `XF-12` |
| **R09** | `AC-F03-4`, `AC-F04-4`, `XF-02`, `XF-06`, `XF-09` |
| **R10** | `AC-F05-1`, `XF-09`, `XF-12` |
| **R11** | `AC-F06-1`, `AC-F06-2`, `AC-F06-3`, `XF-10`, `XF-11`, `XF-12` |
| **R12** | `AC-F05-2`, `XF-08`, `XF-09`, `XF-12` |
| **R13** | `AC-F01-4`, `AC-F02-5`, `AC-F05-3`, `XF-01`, `XF-07`, `XF-10` |

---

## 7. Fora de Escopo

Conforme o brief do produto, ficam explicitamente fora do escopo deste MVP:

- Deploy em produção ou qualquer ambiente além da execução local via Docker.
- Integração com gateway de pagamento real, envio de e-mails ou notificações push/SMS.
- Aplicativo mobile e refinamento visual/design (a interface prioriza clareza funcional e aderência literal às mensagens das regras).
- Cadastro de organizadores pela aplicação (contas de organizadores vêm exclusivamente da seed).
- Compra de múltiplos ingressos em uma única transação, mapa/escolha de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real via WebSockets/SSE (recarregar a página para consultar status atualizado atende o requisito).
- Conversão avançada de fusos horários (o produto armazena `TIMESTAMPTZ` em UTC/ISO-8601 com offset consistente).
