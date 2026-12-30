# Contrato de Avaliação — F06: Cancelamento Irreversível de Eventos

## Pré-requisitos de Ambiente
- `F01`, `F02` e `F03` concluídas e aprovadas.
- `./scripts/gates.sh` e servidor HTTP acessível para validar cancelamento + gateway tardio.

## Itens Verificáveis

| Item | O que verificar | Comando / Evidência esperada |
| --- | --- | --- |
| **C-F06-01** | Cancelamento irreversível, remoção da vitrine e bloqueio de edição (R02, R04, R11, XF-11) | Organizador A cancela evento publicado via `POST /organizer/events/:id/cancel`. Evento desaparece de `GET /` (vitrine) e novas compras são recusadas. Página `/organizer/events/:id` não permite editar nem republicar, e `POST /organizer/events/:id/edit` ou `/publish` retornam erro (`409`). |
| **C-F06-02** | Estorno de confirmados, cancelamento de pendentes e imunidade ao gateway tardio (R05, R08, R11, XF-12) | Evento com 1 ingresso `confirmed` e 1 ingresso `pending` (cartão final `0003`, atraso lento) é cancelado antes da resposta do gateway. Em até 10s, o confirmado vira `refunded` (`estornado`), o pendente vira `cancelled` (`cancelado`) e `availableSeats` vira `0`. Após o gateway responder (depois de 40s no modo padrão ou após o delay configurado no teste), o ingresso `cancelled` continua `cancelled` e o `refunded` continua `refunded`. |
| **C-F06-03** | Controle de acesso ao cancelamento (R11, R13, XF-10) | Organizador B, participante e visitante tentando `POST /organizer/events/:id/cancel` em evento do Organizador A recebem `403` (ou redirect `302 /login`) e o evento permanece `published`. |
| **C-F06-04** | Gates passando | `./scripts/gates.sh` retorna exit code 0. |

## Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato |
| --- | --- |
| `AC-F06-1` (R11, R02, R04) | `C-F06-01` |
| `AC-F06-2` (R11, R05) | `C-F06-02` |
| `AC-F06-3` (R11, R08) | `C-F06-02` |
| `XF-10` (`F01 -> F06`) | `C-F06-03` |
| `XF-11` (`F02 -> F06`) | `C-F06-01` |
| `XF-12` (`F03 -> F06`) | `C-F06-02` |
