# Oficina JR

Aplicativo desktop de gestão automotiva para Windows, com JavaScript, React + Vite, Electron e PostgreSQL local.

## Preparar e executar

1. Instale Node.js 20 ou mais recente e PostgreSQL.
2. Crie o banco com `createdb -U postgres oficina_db` (ou execute `CREATE DATABASE oficina_db;` no psql).
3. Copie `backend/.env.example` para `backend/.env` e informe as credenciais locais.
4. Execute `npm install` e inicie com `npm run dev`.
4. Para gerar o instalador Windows: `npm run dist`. O arquivo será criado em `release/`.

O schema PostgreSQL é aplicado automaticamente na primeira execução. Backups e restaurações usam arquivos SQL e requerem `pg_dump` e `psql` no PATH.

## O que já está preparado

As nove telas do protótipo estão representadas: Clientes, Perfil do cliente, Agendamentos (dia, semana e mês), Cadastro, Serviços em lista/Kanban, Dashboard, Veículos, Detalhes do veículo e Configurações. A base inclui modelos relacionais para clientes, veículos, tarefas, atendimentos, agendamentos, ordens e histórico. O app usa IPC controlado no preload, `contextIsolation`, `nodeIntegration: false`, sandbox, validação de cadastro, pesquisa, tema persistente, conflito básico de agenda, imagens locais e cópias PostgreSQL.

## Limites desta entrega

O catálogo automático de fotografias permanece desativado em `VehicleImageService` até que seja escolhido um provedor com licença que permita baixar e armazenar imagens para uso comercial. Upload local de fotografias funciona. A estrutura para ordens de serviço existe, mas o fluxo de criação, aprovação e finalização de ordens não está completo. O perfil “Conta em uso” é informativo e não implementa autenticação de múltiplos usuários.

O código-fonte está organizado em `backend/` e `frontend/`. Este ambiente não gerou nem validou o instalador `.exe`; faça `npm install` e `npm run dist` em um Windows com Node.js para produzir o instalador.
