# Contrato de Avaliação — F03: Motor de Compras, Concorrência, Gateway Simulado e Vitrine de Compra

## Pré-requisitos de Ambiente
- `F01` e `F02` concluídas e aprovadas.
- Ambiente rodando com `./scripts/up.sh` (para validar atrasos reais do gateway) e `./scripts/gates.sh`.

## Itens Verificáveis

| Item | O que verificar | Comando / Evidência esperada |
| --- | --- | --- |
| **C-F03-01** | Compra pela vitrine, gateway `0001` e "Meus ingressos" (R06, R08, R09, XF-02) | Participante autenticado compra evento publicado com cartão `4000000000000001`; resposta imediata sem aguardar gateway; `GET /my-tickets` exibe evento, status `pendente` e código único; em até 5s após recarregar, status muda para `confirmado`. Cartão sem 16 dígitos é rejeitado antes de criar ingresso. |
| **C-F03-02** | Reserva de vaga pendente e liberação na recusa (R05, R08) | Compra com cartão `4000000000000002` (ou `0004`) reduz `availableSeats` enquanto `pendente`; após recusa do gateway, status vira `recusado` e `availableSeats` volta a incrementar. |
| **C-F03-03** | Esgotamento e concorrência (R07) | Quando `availableSeats === 0`, a vitrine exibe exatamente `Ingressos esgotados` e recusa nova compra. Teste concorrente com 30 compras simultâneas em evento de lotação 5 resulta em exatamente 5 ingressos criados e 25 rejeições `SoldOutError`. |
| **C-F03-04** | Integração com edição de lotação e snapshot de preço (R03, XF-03) | Com 2 ingressos ocupando vaga, tentar reduzir lotação para 1 em F02 é rejeitado; aumentar para 3 é aceito. Mudar preço de R$ 100,00 para R$ 150,00 preserva `price_cents_paid = 10000` nos ingressos anteriores e grava `15000` nos novos. Evento em rascunho rejeita compras. |
| **C-F03-05** | Gates passando | `./scripts/gates.sh` retorna exit code 0 com testes de F01, F02 e F03 passando. |

## Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato |
| --- | --- |
| `AC-F03-1` (R06, R08) | `C-F03-01` |
| `AC-F03-2` (R05, R08) | `C-F03-02` |
| `AC-F03-3` (R07) | `C-F03-03` |
| `AC-F03-4` (R09) | `C-F03-01` |
| `AC-F03-5` (R03) | `C-F03-04` |
| `XF-02` (`F01 -> F03`) | `C-F03-01` |
| `XF-03` (`F02 -> F03`) | `C-F03-04` |
