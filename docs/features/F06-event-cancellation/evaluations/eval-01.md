# Relatório de Avaliação — F06 (`F06-event-cancellation`)

- **Data (ISO 8601)**: `2026-12-30T15:18:56Z`
- **Commit avaliado**: `cb35fd22dcf5efe3ca228904bd07a535187c0bf9`
- **Feature**: `F06-event-cancellation`
- **Ferramenta**: `Antigravity — Subagente Avaliador Independente`
- **Modelo**: `Gemini`
- **Veredito Geral**: **APROVADO**

---

## 1. Resumo dos Itens do Contrato

| Item | Descrição | Status |
| --- | --- | --- |
| **C-F06-01** | Cancelamento irreversível, remoção da vitrine e bloqueio de edição (`R02`, `R04`, `R11`, `XF-11`) | **APROVADO** |
| **C-F06-02** | Estorno de confirmados, cancelamento de pendentes e imunidade ao gateway tardio (`R05`, `R08`, `R11`, `XF-12`) | **APROVADO** |
| **C-F06-03** | Controle de acesso ao cancelamento (`R11`, `R13`, `XF-10`) | **APROVADO** |
| **C-F06-04** | Gates passando (`./scripts/gates.sh`) | **APROVADO** |

## 2. Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato | Status |
| --- | --- | --- |
| `AC-F06-1` (`R11`, `R02`, `R04`) | `C-F06-01` | **APROVADO** |
| `AC-F06-2` (`R11`, `R05`) | `C-F06-02` | **APROVADO** |
| `AC-F06-3` (`R11`, `R08`) | `C-F06-02` | **APROVADO** |
| `XF-10` (`F01 -> F06`) | `C-F06-03` | **APROVADO** |
| `XF-11` (`F02 -> F06`) | `C-F06-01` | **APROVADO** |
| `XF-12` (`F03 -> F06`) | `C-F06-02` | **APROVADO** |

> **Observação de escopo de branch paralela (Wave 4)**: no worktree isolado de F06 (`feat/F06-event-cancellation`), F04 e F05 ainda estão em branches paralelas da Wave 4. A integração de F06 com `F01`, `F02` e `F03` foi integralmente validada; a consistência de `status = 'cancelled'`, `availableSeats = 0` e transições `confirmed -> refunded` / `pending -> cancelled` no PostgreSQL garante o contrato esperado por F04 e F05 após o merge.

---

## 3. Evidências Detalhadas por Item

> Testes HTTP reais executados contra ambiente isolado dedicado (`catraca-eval-f06-db` em `127.0.0.1:55406`, servidor Node `dist/server.js` em `http://127.0.0.1:3016`, `GATEWAY_FAST_MIN_MS=100`, `GATEWAY_FAST_MAX_MS=150`, `GATEWAY_SLOW_MIN_MS=1500`, `GATEWAY_SLOW_MAX_MS=1800`, com cleanup via `trap`).

### C-F06-01 — Cancelamento irreversível, remoção da vitrine e bloqueio de edição (`R02`, `R04`, `R11`, `XF-11`)

**Comandos executados (resumo do roteiro `curl`)**:
```bash
# Organizador A cria evento E3 (draft), tenta cancelar em draft (409), publica (302) e cancela (302)
POST /organizer/events          # -> evt_137f7a55 (draft)
POST /organizer/events/evt_137f7a55/cancel   # enquanto draft -> 409
POST /organizer/events/evt_137f7a55/publish  # -> 302
GET  /                          # vitrine antes do cancelamento
GET  /organizer/events/evt_137f7a55          # gestão antes do cancelamento
POST /organizer/events/evt_137f7a55/cancel   # cancelamento pelo dono -> 302
GET  /                          # vitrine após cancelamento
POST /events/evt_137f7a55/purchase           # nova compra após cancelamento -> 404
GET  /organizer/events/evt_137f7a55          # gestão após cancelamento
POST /organizer/events/evt_137f7a55/edit     # tentativa de edição -> 409
POST /organizer/events/evt_137f7a55/publish  # tentativa de republicação -> 409
POST /organizer/events/evt_137f7a55/cancel   # tentativa de re-cancelamento -> 409
```

**Evidência observada**:
```text
E3 criado: evt_137f7a55 (Location: /organizer/events/evt_137f7a55)
Cancel E3 while draft HTTP: 409
Publish E3: 302 -> http://127.0.0.1:3016/organizer/events/evt_137f7a55?success=Evento%20publicado%20com%20sucesso.
Storefront before contains E3: 1
Mgmt before contains Cancelar evento: 1

Cancel E3 (antes do 0003): HTTP 302 -> http://127.0.0.1:3016/organizer/events/evt_137f7a55?success=Evento%20cancelado%20de%20forma%20irrevers%C3%ADvel%20(1%20estornado(s)%2C%201%20pendente(s)%20cancelado(s)). (0.013018s)

Storefront after contains E3: 0
Compra apos cancelamento HTTP: 404
Mgmt after contains Cancelado: 1
Mgmt after contains Edicao bloqueada: 1
Mgmt after contains Vagas disponiveis 0: 1
Mgmt after contains /edit form: 0
Mgmt after contains /publish form: 0
Mgmt after contains /cancel form: 0
Mgmt after contains Cancelar evento btn: 0
POST /edit apos cancelamento HTTP: 409
POST /publish apos cancelamento HTTP: 409
POST /cancel novamente HTTP: 409
```
- Auditoria de código: `src/modules/cancellation/service.ts` adquire `SELECT id, organizer_id, status FROM events WHERE id = $1 FOR UPDATE` em transação PostgreSQL, rejeita rascunho/já cancelado com `409` e atualiza o status para `cancelled`. `src/modules/events/views.ts` omite formulários de edição/publicação e exibe bloco `Edição bloqueada` quando `status === 'cancelled'`; `src/modules/events/service.ts` rejeita `updateEvent` e `publishEvent` em eventos cancelados com `409`.

**Conclusão**: **APROVADO**.

---

### C-F06-02 — Estorno de confirmados, cancelamento de pendentes e imunidade ao gateway tardio (`R05`, `R08`, `R11`, `XF-12`)

**Comandos executados (resumo do roteiro `curl` + inspeção PostgreSQL)**:
```bash
# No evento publicado evt_137f7a55 (lotação 5, preço R$ 120,00):
# 1) Participante compra ingresso 1 com cartão 4000000000000001 (fast 100-150ms) e aguarda 0.45s
POST /events/evt_137f7a55/purchase  cardNumber=4000000000000001
# 2) Participante compra ingresso 2 com cartão 4000000000000003 (slow 1500-1800ms)
POST /events/evt_137f7a55/purchase  cardNumber=4000000000000003
# 3) Antes de 0003 responder, Organizador A executa cancelamento
POST /organizer/events/evt_137f7a55/cancel
# 4) Consulta imediata (< 1s) em GET /my-tickets e PostgreSQL
# 5) Aguarda 2.5s (além do delay de 1500-1800ms de 0003) e consulta novamente GET /my-tickets e PostgreSQL
```

**Evidência observada**:
```text
Compra 1 (0001): HTTP 302 -> http://127.0.0.1:3016/my-tickets (0.011203s)
--- /my-tickets apos 0.45s (esperado 1 confirmado) ---
<td>Show Cancelamento E3</td>
<td><span class="badge badge-confirmed">confirmado</span></td>
<td><span class="code">6UN2WZ2Y</span></td>

Compra 2 (0003): HTTP 302 -> http://127.0.0.1:3016/my-tickets (0.011718s)
--- /my-tickets imediatamente apos compra 2 (esperado 1 confirmado, 1 pendente) ---
<td>Show Cancelamento E3</td>
<td><span class="badge badge-pending">pendente</span></td>
<td><span class="code">QB85YCH3</span></td>
<td>Show Cancelamento E3</td>
<td><span class="badge badge-confirmed">confirmado</span></td>
<td><span class="code">6UN2WZ2Y</span></td>

Cancel E3 (antes do 0003): HTTP 302 -> ... (0.013018s)

--- /my-tickets imediatamente apos cancelamento (< 1s) ---
<td>Show Cancelamento E3</td>
<td><span class="badge badge-cancelled">cancelado</span></td>
<td><span class="code">QB85YCH3</span></td>
<td>Show Cancelamento E3</td>
<td><span class="badge badge-refunded">estornado</span></td>
<td><span class="code">6UN2WZ2Y</span></td>

--- DB imediatamente apos cancelamento ---
      id      |  status   
--------------+-----------
 evt_137f7a55 | cancelled

      id      |   code   |  status   | price_cents_paid 
--------------+----------+-----------+------------------
 tkt_c7f823e0 | 6UN2WZ2Y | refunded  |            12000
 tkt_25ca287f | QB85YCH3 | cancelled |            12000

==> Aguardando 2.5s (alem do delay lento de 0003)...

--- /my-tickets apos 2.5s ---
<td>Show Cancelamento E3</td>
<td><span class="badge badge-cancelled">cancelado</span></td>
<td><span class="code">QB85YCH3</span></td>
<td>Show Cancelamento E3</td>
<td><span class="badge badge-refunded">estornado</span></td>
<td><span class="code">6UN2WZ2Y</span></td>

--- DB apos 2.5s ---
      id      |   code   |  status   | price_cents_paid 
--------------+----------+-----------+------------------
 tkt_c7f823e0 | 6UN2WZ2Y | refunded  |            12000
 tkt_25ca287f | QB85YCH3 | cancelled |            12000
```
- O cancelamento levou `0.013s` (muito abaixo do limite de 10s), convertendo atomicamente `6UN2WZ2Y` (`confirmed -> refunded` / `estornado`) e `QB85YCH3` (`pending -> cancelled` / `cancelado`), zerando `availableSeats` (`Vagas disponíveis: 0`).
- Após o atraso do cartão `0003` (`2.5s > 1.8s`), `QB85YCH3` permaneceu `cancelled` (`cancelado`) e `6UN2WZ2Y` permaneceu `refunded` (`estornado`).
- Auditoria de código: `src/modules/purchases/gateway.ts` aplica o callback exclusivamente via `UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'`, impossibilitando sobrescrita de ingressos já cancelados/estornados.

**Conclusão**: **APROVADO**.

---

### C-F06-03 — Controle de acesso ao cancelamento (`R11`, `R13`, `XF-10`)

**Comandos executados (resumo do roteiro `curl`)**:
```bash
# Organizador A cria e publica E4 (evt_ce5f7064, nome "Evento Protegido E4", local "Sala Secreta E4")
POST /organizer/events/evt_ce5f7064/cancel   # Visitante (sem sessão) -> 302 /login
POST /organizer/events/evt_ce5f7064/cancel   # Participante -> 403 sem vazamento
POST /organizer/events/evt_ce5f7064/cancel   # Organizador B -> 403 sem vazamento
GET  /                                       # Verifica E4 ainda na vitrine
```

**Evidência observada**:
```text
E4 criado e publicado: evt_ce5f7064
Visitante POST /cancel: HTTP 302 -> http://127.0.0.1:3016/login
Participante POST /cancel: HTTP 403 | leak_count=0
Organizador B POST /cancel: HTTP 403 | leak_count=0
Storefront still contains E4: 1
      id      |  status   
--------------+-----------
 evt_ce5f7064 | published
```
- Visitante recebeu `302` redirecionando para `/login`.
- Participante e Organizador B receberam `403` genérico sem nenhum vazamento de nome ou local do evento (`leak_count=0`).
- O evento `evt_ce5f7064` permaneceu `published` no banco e visível na vitrine pública (`GET /`).

**Conclusão**: **APROVADO**.

---

### C-F06-04 — Gates passando

**Comando executado**:
```bash
cd /Users/vinicius/Documents/desafio-catraca/.worktrees/F06 && ./scripts/gates.sh
```

**Evidência observada** (`exit code 0`):
```text
==> Typecheck
> tsc --noEmit

==> Lint
> eslint src tests

==> Subindo banco PostgreSQL isolado para testes
==> Executando testes automatizados
> vitest run

 ✓ tests/f06-cancellation.test.ts (4 tests) 1845ms
 ✓ tests/f03-purchases.test.ts (4 tests) 1708ms
 ✓ tests/f01-auth.test.ts (5 tests) 1110ms
 ✓ tests/f02-events.test.ts (4 tests) 802ms

 Test Files  4 passed (4)
      Tests  17 passed (17)

==> Build TypeScript
> tsc -p tsconfig.build.json

Todos os gates passaram.
```

**Conclusão**: **APROVADO**.

---

## 4. Limpeza Pós-Avaliação

- Processo `node dist/server.js`, container temporário `catraca-eval-f06-db` e diretório temporário `/tmp/eval-f06-*` removidos pelo `trap` (verificado com `docker ps -a --filter name=catraca-eval-f06-db`).
- Nenhum arquivo de código do produto foi alterado (`git status` limpo exceto o próprio relatório `eval-01.md`).
