# Relatório de Avaliação — F02 (`F02-events-catalog`)

- **Data (ISO 8601)**: `2026-12-30T15:06:00Z`
- **Commit avaliado**: `5199cee8802d2b426715f4665c0cd2b00172f1d2`
- **Feature**: `F02-events-catalog`
- **Ferramenta**: `Antigravity — Subagente Avaliador Independente`
- **Modelo**: `Gemini`
- **Veredito Geral**: **APROVADO**

---

## 1. Resumo dos Itens do Contrato

| Item | Descrição | Status |
| --- | --- | --- |
| **C-F02-01** | Validação de criação e edição (`R01`) | **APROVADO** |
| **C-F02-02** | Ciclo rascunho -> publicado e vitrine (`R02`, `R05`) | **APROVADO** |
| **C-F02-03** | Página de gestão e edição (`R03`, `R04`) | **APROVADO** |
| **C-F02-04** | Isolamento total de organizador e integração com F01 (`R13`, `XF-01`) | **APROVADO** |
| **C-F02-05** | Gates passando | **APROVADO** |

## 2. Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato | Status |
| --- | --- | --- |
| `AC-F02-1` (R01) | `C-F02-01` | **APROVADO** |
| `AC-F02-2` (R02, R05) | `C-F02-02` | **APROVADO** |
| `AC-F02-3` (R03) | `C-F02-03` | **APROVADO** |
| `AC-F02-4` (R04) | `C-F02-03` | **APROVADO** |
| `AC-F02-5` (R13) | `C-F02-04` | **APROVADO** |
| `XF-01` (`F01 -> F02`) | `C-F02-04` | **APROVADO** |

---

## 3. Evidências Detalhadas por Item

### C-F02-01 — Validação de criação e edição (`R01`)

**Comandos executados** (contra instância ativa via `./scripts/up.sh` em `http://localhost:3000`):
```bash
# Login como Organizador A
curl -sS -c /tmp/eval-f02-orga.cookies -X POST http://localhost:3000/login \
  --data-urlencode "email=org-a@catraca.local" --data-urlencode "password=OrgA123!"

# Criação com data de ontem (2026-12-29T15:04), lotação 0 e preço 0
curl -sS -b /tmp/eval-f02-orga.cookies -X POST http://localhost:3000/organizer/events \
  --data-urlencode "name=Evento Ontem" --data-urlencode "startsAt=2026-12-29T15:04" \
  --data-urlencode "location=Local X" --data-urlencode "capacity=10" --data-urlencode "price=100,00"

curl -sS -b /tmp/eval-f02-orga.cookies -X POST http://localhost:3000/organizer/events \
  --data-urlencode "name=Evento Cap Zero" --data-urlencode "startsAt=2027-01-29T15:04" \
  --data-urlencode "location=Local X" --data-urlencode "capacity=0" --data-urlencode "price=100,00"

curl -sS -b /tmp/eval-f02-orga.cookies -X POST http://localhost:3000/organizer/events \
  --data-urlencode "name=Evento Preco Zero" --data-urlencode "startsAt=2027-01-29T15:04" \
  --data-urlencode "location=Local X" --data-urlencode "capacity=10" --data-urlencode "price=0"

# Verificação de não persistência em GET /organizer
curl -sS -b /tmp/eval-f02-orga.cookies http://localhost:3000/organizer

# Edição com data passada e lotação 0 no evento válido evt_4a41485c
curl -sS -b /tmp/eval-f02-orga.cookies -X POST http://localhost:3000/organizer/events/evt_4a41485c/edit \
  --data-urlencode "name=Festival Passado" --data-urlencode "startsAt=2026-12-29T15:04" \
  --data-urlencode "location=Teatro Municipal" --data-urlencode "capacity=20" --data-urlencode "price=100,00"

curl -sS -b /tmp/eval-f02-orga.cookies -X POST http://localhost:3000/organizer/events/evt_4a41485c/edit \
  --data-urlencode "name=Festival Cap 0" --data-urlencode "startsAt=2027-02-08T15:04" \
  --data-urlencode "location=Teatro Municipal" --data-urlencode "capacity=0" --data-urlencode "price=100,00"
```

**Evidência observada**:
```text
Login Org A: HTTP 302 | Location: /organizer
Create past date: HTTP 422 | msg: alert-error">A data e hora de início precisam estar no futuro.
Create capacity=0: HTTP 422 | msg: alert-error">A lotação deve ser um número inteiro maior ou igual a 1.
Create price=0: HTTP 422 | msg: alert-error">O preço deve ser um valor em reais maior que zero.
Invalid events persisted count: 0
Edit past date: HTTP 422 | msg: alert-error">A data e hora de início precisam estar no futuro.
Edit capacity=0: HTTP 422 | msg: alert-error">A lotação deve ser um número inteiro maior ou igual a 1.
```
- Além das validações na camada de serviço (`validateEventInput` em `src/modules/events/service.ts`), a migration `src/db/migrations/002_events.sql` aplica constraints no banco (`CHECK (capacity >= 1)` e `CHECK (price_cents > 0)`).

**Conclusão**: **APROVADO**.

---

### C-F02-02 — Ciclo rascunho -> publicado e vitrine (`R02`, `R05`)

**Comandos executados**:
```bash
# Criação de evento válido por Organizador A
curl -sS -b /tmp/eval-f02-orga.cookies -D - -o /dev/null -X POST http://localhost:3000/organizer/events \
  --data-urlencode "name=Festival Auditoria F02" --data-urlencode "startsAt=2027-01-29T15:04" \
  --data-urlencode "location=Teatro Municipal" --data-urlencode "capacity=20" --data-urlencode "price=100,00"

# Consulta à vitrine pública sem login (antes da publicação)
curl -sS http://localhost:3000/

# Publicação do evento
curl -sS -b /tmp/eval-f02-orga.cookies -D - -o /dev/null -X POST http://localhost:3000/organizer/events/evt_4a41485c/publish

# Consulta à vitrine pública sem login (após publicação)
curl -sS http://localhost:3000/
```

**Evidência observada**:
```text
Create valid: HTTP 302 | Location: /organizer/events/evt_4a41485c | EVENT_ID=evt_4a41485c
Manage page (draft): HTTP 200 | has Rascunho=1 | has edit form=1 | has publish form=1
Storefront before publish (unauth): HTTP 200 | contains event=0
Publish: HTTP 302 | Location: /organizer/events/evt_4a41485c?success=Evento%20publicado%20com%20sucesso.
Storefront after publish (unauth): HTTP 200
  has name=1
  has location=1
  has R$ 100,00=1
  has Vagas disponíveis 20=1
```
- O evento nasce em status `draft` (`Rascunho`) e não aparece na vitrine pública (`GET /`).
- Após `POST /organizer/events/evt_4a41485c/publish`, passa a aparecer em `GET /` (visitante deslogado) com nome `Festival Auditoria F02`, local `Teatro Municipal`, preço `R$ 100,00` e `Vagas disponíveis: 20` (igual à lotação).

**Conclusão**: **APROVADO**.

---

### C-F02-03 — Página de gestão e edição (`R03`, `R04`)

**Comandos executados**:
```bash
# Acesso à página de gestão do dono (rascunho)
curl -sS -b /tmp/eval-f02-orga.cookies http://localhost:3000/organizer/events/evt_4a41485c

# Edição válida: aumento de lotação (20 -> 35) e alteração de preço (R$ 100,00 -> R$ 150,00)
curl -sS -b /tmp/eval-f02-orga.cookies -D - -o /dev/null -X POST http://localhost:3000/organizer/events/evt_4a41485c/edit \
  --data-urlencode "name=Festival Auditoria F02 Editado" --data-urlencode "startsAt=2027-02-08T15:04" \
  --data-urlencode "location=Auditório Central" --data-urlencode "capacity=35" --data-urlencode "price=150,00"

# Verificação de persistência na página de gestão e na vitrine
curl -sS -b /tmp/eval-f02-orga.cookies http://localhost:3000/organizer/events/evt_4a41485c
curl -sS http://localhost:3000/
```

**Evidência observada**:
```text
Manage page (draft): HTTP 200 | has Rascunho=1 | has edit form=1 | has publish form=1
Edit valid (price 150,00, cap 35): HTTP 302 | Location: /organizer/events/evt_4a41485c?success=Evento%20atualizado%20com%20sucesso.
Manage after edit: HTTP 200 | name=3 | price=1 | cap=1 | avail=1
Storefront after edit: HTTP 200 | name=1 | price=1 | avail=1
```
- `GET /organizer/events/evt_4a41485c` responde `200` para o dono com formulário de edição (`POST /organizer/events/evt_4a41485c/edit`) e botão de publicação (`POST /organizer/events/evt_4a41485c/publish` enquanto `draft`).
- Alteração de preço (`R$ 150,00`) e aumento de lotação (`35`) foram aceitos, persistidos e imediatamente refletidos tanto na página de gestão quanto na vitrine pública (`GET /`).
- **Verificação da trava de redução de lotação abaixo de vagas ocupadas (`R03`/`R07`)**: como a tabela `tickets` pertence à feature `F03`, inspecionou-se `src/modules/events/service.ts` (`updateEvent`) e `src/modules/events/occupancy.ts` (`getOccupiedSeats`). A edição roda dentro de `withTransaction`, adquire `SELECT * FROM events WHERE id = $1 FOR UPDATE`, consulta `getOccupiedSeats(client, eventId)` (que retorna `0` antes da existência de `tickets` e `COUNT(*) WHERE status IN ('pending', 'confirmed')` assim que `F03` criar a tabela) e rejeita com HTTP `422` (`A lotação não pode ser menor que as vagas ocupadas (${occupied}).`) quando `validated.capacity < occupied`. A validação com ingressos reais ocupados será exercitada end-to-end no critério cross-feature `XF-03` na avaliação de `F03`.

**Conclusão**: **APROVADO**.

---

### C-F02-04 — Isolamento total de organizador e integração com F01 (`R13`, `XF-01`)

**Comandos executados**:
```bash
# Login como Organizador B
curl -sS -c /tmp/eval-f02-orgb.cookies -X POST http://localhost:3000/login \
  --data-urlencode "email=org-b@catraca.local" --data-urlencode "password=OrgB123!"

# Listagem e acesso direto/mutação ao evento de Organizador A por Organizador B
curl -sS -b /tmp/eval-f02-orgb.cookies http://localhost:3000/organizer
curl -sS -b /tmp/eval-f02-orgb.cookies http://localhost:3000/organizer/events/evt_4a41485c
curl -sS -b /tmp/eval-f02-orgb.cookies -X POST http://localhost:3000/organizer/events/evt_4a41485c/edit \
  --data-urlencode "name=Hackeado" --data-urlencode "startsAt=2027-02-08T15:04" \
  --data-urlencode "location=Hack" --data-urlencode "capacity=99" --data-urlencode "price=1,00"
curl -sS -b /tmp/eval-f02-orgb.cookies -X POST http://localhost:3000/organizer/events/evt_4a41485c/edit \
  --data-urlencode "name=Hackeado" --data-urlencode "startsAt=2020-01-01T10:00" \
  --data-urlencode "location=Hack" --data-urlencode "capacity=0" --data-urlencode "price=0"
curl -sS -b /tmp/eval-f02-orgb.cookies -X POST http://localhost:3000/organizer/events/evt_4a41485c/publish

# Login como Participante e tentativa de acesso direto
curl -sS -c /tmp/eval-f02-part.cookies -X POST http://localhost:3000/login \
  --data-urlencode "email=participante@catraca.local" --data-urlencode "password=Part123!"
curl -sS -b /tmp/eval-f02-part.cookies http://localhost:3000/organizer/events/evt_4a41485c

# Visitante sem autenticação tentando acesso direto
curl -sS -D - http://localhost:3000/organizer/events/evt_4a41485c
```

**Evidência observada**:
```text
Login Org B: HTTP 302
Org B GET /organizer: HTTP 200 | leak_count=0
Org B GET /organizer/events/evt_4a41485c: HTTP 403 | has Acesso negado=2 | leak_count=0
Org B POST /edit: HTTP 403 | leak_count=0
Org B POST /edit (invalid payload): HTTP 403 | leak_count=0
Org B POST /publish: HTTP 403 | leak_count=0
Login Participant: HTTP 302
Participant GET /organizer/events/evt_4a41485c: HTTP 403 | has Acesso negado=2 | leak_count=0
Guest GET /organizer/events/evt_4a41485c: HTTP 302 | Location: /login | leak_count=0
```
- Nenhum dado do evento de Organizador A (`Festival Auditoria F02`, `Auditório Central`, `150,00`, `35`, `evt_4a41485c`) apareceu em qualquer resposta para Organizador B, Participante ou Visitante.
- Mesmo enviando payload inválido em `POST /organizer/events/evt_4a41485c/edit` como Organizador B, a rota ainda consulta `getOrganizerEvent(user.id, eventId)` e devolve `403` genérico sem expor nenhum dado do evento.

**Conclusão**: **APROVADO**.

---

### C-F02-05 — Gates passando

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

 ✓ tests/f01-auth.test.ts (5 tests) 1272ms
 ✓ tests/f02-events.test.ts (4 tests) 908ms

 Test Files  2 passed (2)
      Tests  9 passed (9)

==> Build TypeScript
> tsc -p tsconfig.build.json

Todos os gates passaram.
```

**Conclusão**: **APROVADO**.

---

## 4. Limpeza Pós-Avaliação

- Arquivos temporários `/tmp/eval-f02-*` removidos.
- Ambiente derrubado com `./scripts/down.sh` (`exit code 0`, `Remaining catraca containers: []`).
- Nenhum código de produto alterado durante a avaliação.
