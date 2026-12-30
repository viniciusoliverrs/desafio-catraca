# Contrato de Avaliação — F01: Autenticação, Controle de Acesso e Harness

## Pré-requisitos de Ambiente
- Docker daemon ativo, Node.js LTS e Git instalados.
- Porta `3000` livre antes de rodar `./scripts/up.sh`.

## Itens Verificáveis

| Item | O que verificar | Comando / Evidência esperada |
| --- | --- | --- |
| **C-F01-01** | Subida limpa e idempotência da seed | `./scripts/up.sh` retorna 0 e `curl -sf http://localhost:3000/health` retorna `{"status":"ok"}`. Rodar `./scripts/down.sh` encerra containers (`docker ps --filter name=catraca` vazio e porta `3000` não responde). Rodar `./scripts/up.sh` novamente sobe sem erro e mantém as 3 contas da seed operacionais. |
| **C-F01-02** | Gates passando | `./scripts/gates.sh` retorna exit code 0 executando typecheck, lint e testes automatizados. |
| **C-F01-03** | Cadastro de participante, login e logout | `POST /register` cria participante com nome, e-mail e senha; `POST /login` autentica participante e organizadores da seed; `POST /logout` invalida a sessão. Não há rota/opção de cadastro de organizador. |
| **C-F01-04** | Isolamento da área de organizador (R13) | Visitante sem sessão acessando `GET /organizer` recebe redirecionamento para `/login` (302) sem conteúdo de organizador; participante autenticado acessando `GET /organizer` recebe `403` sem dados de organizador; Organizador A autenticado recebe `200`. |
| **C-F01-05** | Middleware de autenticação de parceiros | Rota protegida por `requirePartnerApiKey` retorna `401` com `{"error":"unauthorized"}` quando `X-Api-Key` está ausente ou incorreto, e permite acesso com a chave válida. |

## Mapeamento PRD -> Contrato

| Critério no PRD | Itens do Contrato |
| --- | --- |
| `AC-F01-1` | `C-F01-01` |
| `AC-F01-2` | `C-F01-02` |
| `AC-F01-3` | `C-F01-03` |
| `AC-F01-4` (R13) | `C-F01-04` |
| `AC-F01-5` | `C-F01-05` |
