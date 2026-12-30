# Relatório de Avaliação — F03 (`F03-purchases-gateway`)

- **Data (ISO 8601)**: `2026-12-30T15:10:51Z`
- **Commit avaliado**: `2944d45148a93c34eb8e75fefa4754fe6f11cb68`
- **Feature**: `F03-purchases-gateway`
- **Ferramenta**: `Antigravity — Subagente Avaliador Independente`
- **Modelo**: `Gemini`
- **Veredito Geral**: **APROVADO**

---

## 1. Resumo dos Itens do Contrato

| Item | Descrição | Status |
| --- | --- | --- |
| **C-F03-01** | Compra pela vitrine, gateway `0001` e "Meus ingressos" (`R06`, `R08`, `R09`, `XF-02`) | **APROVADO** |
| **C-F03-02** | Reserva de vaga pendente e liberação na recusa (`R05`, `R08`) | **APROVADO** |
| **C-F03-03** | Esgotamento e concorrência (`R07`) | **APROVADO** |
| **C-F03-04** | Integração com edição de lotação e snapshot de preço (`R03`, `XF-03`) | **APROVADO** |
| **C-F03-05** | Gates passando | **APROVADO** |

## 2. Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato | Status |
| --- | --- | --- |
| `AC-F03-1` (`R06`, `R08`) | `C-F03-01` | **APROVADO** |
| `AC-F03-2` (`R05`, `R08`) | `C-F03-02` | **APROVADO** |
| `AC-F03-3` (`R07`) | `C-F03-03` | **APROVADO** |
| `AC-F03-4` (`R09`) | `C-F03-01` | **APROVADO** |
| `AC-F03-5` (`R03`) | `C-F03-04` | **APROVADO** |
| `XF-02` (`F01 -> F03`) | `C-F03-01` | **APROVADO** |
| `XF-03` (`F02 -> F03`) | `C-F03-04` | **APROVADO** |

---

## 3. Evidências Detalhadas por Item

> Ambiente real iniciado sem nenhuma chave de pagamento externa via `./scripts/up.sh` (`Catraca pronto em http://localhost:3000`, `PAYMENT_GATEWAY_MODE=simulated`, atrasos padrão `2000–3500ms` para finais rápidos e `31000–36000ms` para finais lentos conforme `src/config.ts`).

### C-F03-01 — Compra pela vitrine, gateway `0001` e "Meus ingressos" (`R06`, `R08`, `R09`, `XF-02`)

**Comandos executados**:
```bash
# Cadastro de nova conta de participante (XF-02)
curl -sS -c /tmp/eval-f03-part.cookies -X POST http://localhost:3000/register \
  --data-urlencode "name=Avaliador F03" \
  --data-urlencode "email=avaliador-f03@catraca.local" \
  --data-urlencode "password=PartF03!123"

# Tentativa com cartão inválido (sem 16 dígitos)
curl -sS -b /tmp/eval-f03-part.cookies -X POST http://localhost:3000/events/evt_51011af6/purchase \
  --data-urlencode "cardNumber=123"
curl -sS -b /tmp/eval-f03-part.cookies http://localhost:3000/my-tickets

# Compra válida com cartão 4000000000000001 (aprovação em 2-5s)
curl -sS -b /tmp/eval-f03-part.cookies -w "HTTP %{http_code} | Location: %{redirect_url} | time_total: %{time_total}s" \
  -X POST http://localhost:3000/events/evt_51011af6/purchase \
  --data-urlencode "cardNumber=4000000000000001"

# Consulta imediata e após 6 segundos em /my-tickets
curl -sS -b /tmp/eval-f03-part.cookies http://localhost:3000/my-tickets
```

**Evidência observada**:
```text
Register HTTP 302 | Location: http://localhost:3000/
Invalid card HTTP: 422
alert-error">Número do cartão inválido. Informe 16 dígitos.
My tickets before valid purchase contains empty msg: 1

Buy 0001: HTTP 302 | Location: http://localhost:3000/my-tickets | time_total: 0.006335s
My tickets immediately after 0001 buy:
  <td>Show Auditoria F03</td>
  <td><span class="badge badge-pending">pendente</span></td>
  <td><span class="code">4XA9KHAH</span></td>
  <td>R$ 100,00</td>

My tickets after 6s (gateway 0001 approval):
  <td>Show Auditoria F03</td>
  <td><span class="badge badge-confirmed">confirmado</span></td>
  <td><span class="code">4XA9KHAH</span></td>
  <td>R$ 100,00</td>
```
- Cartão inválido (`123`) foi rejeitado com HTTP `422` antes de criar qualquer registro em `tickets`.
- A compra com `4000000000000001` retornou imediatamente (`0.006335s`, sem aguardar o gateway), nasceu como `pendente` com código único (`4XA9KHAH`) e mudou para `confirmado` após a janela real de 2–5s.
- Auditoria de código em `src/modules/purchases/gateway.ts`: a atualização do gateway usa `UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'`, garantindo proteção contra sobrescrita de ingressos cancelados/estornados (`R11`).

**Conclusão**: **APROVADO**.

---

### C-F03-02 — Reserva de vaga pendente e liberação na recusa (`R05`, `R08`)

**Comandos executados**:
```bash
# Evento evt_51011af6 publicado com lotação 1 e preço R$ 100,00
# Compra com cartão 4000000000000002 (recusa em 2-5s)
curl -sS -b /tmp/eval-f03-part.cookies -w "HTTP %{http_code} | Location: %{redirect_url} | time_total: %{time_total}s" \
  -X POST http://localhost:3000/events/evt_51011af6/purchase \
  --data-urlencode "cardNumber=4000000000000002"

# Verificação imediata em /my-tickets e na vitrine GET /
curl -sS -b /tmp/eval-f03-part.cookies http://localhost:3000/my-tickets
curl -sS -b /tmp/eval-f03-part.cookies http://localhost:3000/

# Verificação após 6 segundos em /my-tickets e na vitrine GET /
curl -sS -b /tmp/eval-f03-part.cookies http://localhost:3000/my-tickets
curl -sS -b /tmp/eval-f03-part.cookies http://localhost:3000/
```

**Evidência observada**:
```text
Buy 0002: HTTP 302 | Location: http://localhost:3000/my-tickets | time_total: 0.007095s
My tickets (immediate):
  <td>Show Auditoria F03</td>
  <td><span class="badge badge-pending">pendente</span></td>
  <td><span class="code">LJXZN7VE</span></td>
  <td>R$ 100,00</td>
Storefront (immediate while pending):
  <h2>Show Auditoria F03</h2>
  <p><strong>Vagas disponíveis:</strong> 0</p>
  <p class="sold-out">Ingressos esgotados</p>

My tickets after 6s (0002 decline):
  <td>Show Auditoria F03</td>
  <td><span class="badge badge-declined">recusado</span></td>
  <td><span class="code">LJXZN7VE</span></td>
  <td>R$ 100,00</td>
Storefront card for evt_51011af6 after decline:
  <div class="card" data-event-id="evt_51011af6">
    <h2>Show Auditoria F03</h2>
    <p><strong>Data e hora:</strong> 15/03/2027, 20:00</p>
    <p><strong>Local:</strong> Bar Catraca</p>
    <p><strong>Preço:</strong> R$ 100,00</p>
    <p><strong>Vagas disponíveis:</strong> 1</p>
    <form method="POST" action="/events/evt_51011af6/purchase" ...>
```
- O ingresso `LJXZN7VE` nasceu `pendente` e reduziu imediatamente `Vagas disponíveis` de `1` para `0` (exibindo `Ingressos esgotados` na vitrine).
- Após a recusa do gateway (`recusado`), a vaga foi automaticamente liberada (`Vagas disponíveis: 1`) e o formulário de compra voltou a aparecer na vitrine.
- O teste automatizado em `tests/f03-purchases.test.ts` também validou o mesmo comportamento para o cartão de recusa lenta (`4000000000000004`).

**Conclusão**: **APROVADO**.

---

### C-F03-03 — Esgotamento e concorrência (`R07`)

**Evidência ao vivo (esgotamento na vitrine e bloqueio de nova compra)**:
```text
# Enquanto ingresso pendente (0002) ocupava a única vaga de evt_51011af6:
Storefront:
  <p><strong>Vagas disponíveis:</strong> 0</p>
  <p class="sold-out">Ingressos esgotados</p>
Second buy while pending HTTP: 409
alert-error">Ingressos esgotados

# Após ingresso confirmado (0001) ocupar a única vaga de evt_51011af6:
Storefront:
  <p><strong>Vagas disponíveis:</strong> 0</p>
  <p class="sold-out">Ingressos esgotados</p>
```

**Evidência de auditoria de código e teste concorrente (`R07`)**:
- `src/modules/purchases/service.ts` (`purchaseTicket`) executa dentro de `withTransaction`, adquire lock pessimista na linha do evento via `SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE`, conta `SELECT COUNT(*)::int AS occupied FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`, lança `SoldOutError` quando `occupied >= event.capacity`, insere o ingresso `pending`, realiza `COMMIT` e só então agenda o gateway assíncrono.
- `tests/f03-purchases.test.ts` executa rajada concorrente (`Promise.all`) de 30 chamadas simultâneas a `purchaseTicket` para um evento de lotação `5`, validando exatamente `5` sucessos (`ok`) e `25` rejeições `SoldOutError` — passou integralmente no `./scripts/gates.sh`.

**Conclusão**: **APROVADO**.

---

### C-F03-04 — Integração com edição de lotação e snapshot de preço (`R03`, `XF-03`)

**Comandos executados**:
```bash
# 1. Tentativa de compra em evento rascunho (antes de publicar evt_51011af6)
curl -sS -b /tmp/eval-f03-part.cookies -X POST http://localhost:3000/events/evt_51011af6/purchase \
  --data-urlencode "cardNumber=4000000000000001"

# 2. Tentativa do Organizador A de editar lotação para 0
curl -sS -b /tmp/eval-f03-orga.cookies -X POST http://localhost:3000/organizer/events/evt_51011af6/edit \
  --data-urlencode "name=Show Auditoria F03" --data-urlencode "startsAt=2027-03-15T20:00" \
  --data-urlencode "location=Bar Catraca" --data-urlencode "capacity=0" --data-urlencode "price=100,00"

# 3. Aumentar lotação para 2, comprar 2º ingresso (2 vagas ocupadas: 1 confirmado + 1 pendente)
#    e tentar reduzir lotação para 1
curl -sS -b /tmp/eval-f03-orga.cookies -X POST http://localhost:3000/organizer/events/evt_51011af6/edit \
  --data-urlencode "name=Show Auditoria F03" --data-urlencode "startsAt=2027-03-15T20:00" \
  --data-urlencode "location=Bar Catraca" --data-urlencode "capacity=2" --data-urlencode "price=100,00"
curl -sS -b /tmp/eval-f03-part.cookies -X POST http://localhost:3000/events/evt_51011af6/purchase \
  --data-urlencode "cardNumber=4000000000000001"
curl -sS -b /tmp/eval-f03-orga.cookies -X POST http://localhost:3000/organizer/events/evt_51011af6/edit \
  --data-urlencode "name=Show Auditoria F03" --data-urlencode "startsAt=2027-03-15T20:00" \
  --data-urlencode "location=Bar Catraca" --data-urlencode "capacity=1" --data-urlencode "price=100,00"

# 4. Aumentar lotação para 3, alterar preço para R$ 150,00 e comprar 3º ingresso
curl -sS -b /tmp/eval-f03-orga.cookies -X POST http://localhost:3000/organizer/events/evt_51011af6/edit \
  --data-urlencode "name=Show Auditoria F03" --data-urlencode "startsAt=2027-03-15T20:00" \
  --data-urlencode "location=Bar Catraca" --data-urlencode "capacity=3" --data-urlencode "price=150,00"
curl -sS -b /tmp/eval-f03-part.cookies -X POST http://localhost:3000/events/evt_51011af6/purchase \
  --data-urlencode "cardNumber=4000000000000001"
curl -sS -b /tmp/eval-f03-part.cookies http://localhost:3000/my-tickets
```

**Evidência observada**:
```text
Draft purchase HTTP: 404
alert-error">Evento não disponível para compra.

Edit capacity=0 HTTP: 422
alert-error">A lotação deve ser um número inteiro maior ou igual a 1.

Increase cap->2 HTTP 302 | Location: http://localhost:3000/organizer/events/evt_51011af6?success=Evento%20atualizado%20com%20sucesso.
Buy 2nd ticket (0001) HTTP 302 | Location: http://localhost:3000/my-tickets
Reduce capacity 2->1 with 2 occupied HTTP: 422
alert-error">A lotação não pode ser menor que as vagas ocupadas (2).

Edit cap->3 price->150,00 HTTP 302 | Location: http://localhost:3000/organizer/events/evt_51011af6?success=Evento%20atualizado%20com%20sucesso.
Buy 3rd ticket (0001) HTTP 302 | Location: http://localhost:3000/my-tickets

My tickets after price update + 3rd purchase:
  <td>Show Auditoria F03</td><td><span class="badge badge-pending">pendente</span></td><td><span class="code">TDTZSE4N</span></td><td>R$ 150,00</td>
  <td>Show Auditoria F03</td><td><span class="badge badge-pending">pendente</span></td><td><span class="code">2NL9KYJE</span></td><td>R$ 100,00</td>
  <td>Show Auditoria F03</td><td><span class="badge badge-confirmed">confirmado</span></td><td><span class="code">4XA9KHAH</span></td><td>R$ 100,00</td>
  <td>Show Auditoria F03</td><td><span class="badge badge-declined">recusado</span></td><td><span class="code">LJXZN7VE</span></td><td>R$ 100,00</td>
```
- Evento em rascunho rejeitou compra com HTTP `404`.
- Reduzir lotação para `0` foi rejeitado com HTTP `422`.
- Com 2 ingressos ocupando vaga (`confirmado` + `pendente`), tentar reduzir lotação para `1` foi rejeitado com HTTP `422` (`A lotação não pode ser menor que as vagas ocupadas (2).`).
- Aumentar lotação para `3` e alterar preço para `R$ 150,00` foi aceito (`302`), gravando `R$ 150,00` (`price_cents_paid = 15000`) no novo ingresso `TDTZSE4N` e preservando `R$ 100,00` (`price_cents_paid = 10000`) em todos os ingressos anteriores (`2NL9KYJE`, `4XA9KHAH`, `LJXZN7VE`).
- O teste automatizado em `tests/f03-purchases.test.ts` também verificou diretamente no PostgreSQL a sequência `price_cents_paid = [10000, 10000, 15000]`.

**Conclusão**: **APROVADO**.

---

### C-F03-05 — Gates passando

**Comando executado**:
```bash
./scripts/gates.sh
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

 ✓ tests/f03-purchases.test.ts (4 tests) 1866ms
 ✓ tests/f01-auth.test.ts (5 tests) 1209ms
 ✓ tests/f02-events.test.ts (4 tests) 975ms

 Test Files  3 passed (3)
      Tests  13 passed (13)

==> Build TypeScript
> tsc -p tsconfig.build.json

Todos os gates passaram.
```

**Conclusão**: **APROVADO**.

---

## 4. Limpeza Pós-Avaliação

- Arquivos temporários `/tmp/eval-f03-*` removidos.
- Ambiente derrubado com `./scripts/down.sh` (`Catraca derrubado com sucesso.`, nenhum container `catraca` remanescente).
- Nenhum arquivo de código do produto foi modificado durante a avaliação.
