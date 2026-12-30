# Contrato de Avaliação — F05: Check-in e Painel do Organizador

## Pré-requisitos de Ambiente
- `F01`, `F02` e `F03` concluídas e aprovadas.
- `./scripts/gates.sh` e servidor HTTP ativo para inspeção da página `/organizer/events/:id`.

## Itens Verificáveis

| Item | O que verificar | Comando / Evidência esperada |
| --- | --- | --- |
| **C-F05-01** | Check-in com todas as 5 situações de R10 na ordem exata | Submeter códigos em `POST /organizer/events/:id/checkin`: código confirmado válido -> `Entrada liberada`; repetir o mesmo código -> `Ingresso já utilizado`; código recusado/pendente -> `Ingresso não confirmado`; código inexistente (`ZZZZZZZZ`) -> `Ingresso inválido para este evento`; código válido pertencente a outro evento -> `Ingresso inválido para este evento`; código pertencente a evento cancelado -> `Evento cancelado`. |
| **C-F05-02** | Painel de métricas e receita com preço histórico (R03, R05, R12, XF-08, XF-09) | Na página `/organizer/events/:id`, após 2 compras confirmadas a R$ 100,00 (vitrine + canal parceiro) e 1 compra confirmada após mudança de preço para R$ 150,00 + 1 check-in, o painel exibe: `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 1`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0`. Ingressos estornados aparecem em `Estornados` e não somam em `Receita`. |
| **C-F05-03** | Controle de acesso de painel e check-in (R04, R13, XF-07) | Organizador B, participante e visitante tentando `GET /organizer/events/:id` ou `POST /organizer/events/:id/checkin` de evento do Organizador A são bloqueados (`403` ou redirect `302 /login`) sem exibir dados do painel nem alterar `checked_in`. |
| **C-F05-04** | Gates passando | `./scripts/gates.sh` retorna exit code 0. |

## Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato |
| --- | --- |
| `AC-F05-1` (R10) | `C-F05-01` |
| `AC-F05-2` (R12, R05, R03) | `C-F05-02` |
| `AC-F05-3` (R04, R13) | `C-F05-03` |
| `XF-07` (`F01 -> F05`) | `C-F05-03` |
| `XF-08` (`F02 -> F05`) | `C-F05-02` |
| `XF-09` (`F03 -> F05`) | `C-F05-01`, `C-F05-02` |
