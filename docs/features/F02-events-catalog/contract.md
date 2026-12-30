# Contrato de Avaliação — F02: Gestão de Eventos e Vitrine Pública

## Pré-requisitos de Ambiente
- `F01` concluída e aprovada.
- `./scripts/up.sh` ativo em `http://localhost:3000` ou testes executados via `./scripts/gates.sh`.

## Itens Verificáveis

| Item | O que verificar | Comando / Evidência esperada |
| --- | --- | --- |
| **C-F02-01** | Validação de criação e edição (R01) | Criar evento com data de ontem retorna erro de validação (400/422) e não persiste; lotação `0` ou preço `0` são rejeitados; editar evento para data no passado também é rejeitado. |
| **C-F02-02** | Ciclo rascunho -> publicado e vitrine (R02, R05) | Evento criado por Organizador A nasce como rascunho (`draft`) e NÃO aparece em `GET /` (deslogado). Após `POST /organizer/events/:id/publish`, aparece em `GET /` com preço formatado e `availableSeats` igual à lotação. |
| **C-F02-03** | Página de gestão e edição (R03, R04) | `GET /organizer/events/:id` responde `200` para o dono com formulário de edição e ação de publicar; aumentar lotação e alterar preço são aceitos e persistidos; reduzir lotação abaixo das vagas ocupadas é rejeitado. |
| **C-F02-04** | Isolamento total de organizador e integração com F01 (R13, XF-01) | Organizador B não vê eventos de A em `GET /organizer` e ao abrir `GET /organizer/events/<id_de_A>` recebe `403` sem nenhum dado de A no HTML (nome, local, preço, lotação). Participante recebe `403` e visitante recebe redirecionamento `302` para `/login` sem dados de A. |
| **C-F02-05** | Gates passando | `./scripts/gates.sh` retorna exit code 0 com testes de F01 e F02 passando. |

## Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato |
| --- | --- |
| `AC-F02-1` (R01) | `C-F02-01` |
| `AC-F02-2` (R02, R05) | `C-F02-02` |
| `AC-F02-3` (R03) | `C-F02-03` |
| `AC-F02-4` (R04) | `C-F02-03` |
| `AC-F02-5` (R13) | `C-F02-04` |
| `XF-01` (`F01 -> F02`) | `C-F02-04` |
