# Oficina JR

Aplicativo desktop de gestão automotiva para Windows, com JavaScript, React + Vite, Electron e PostgreSQL.

## Preparar e executar

1. Instale Node.js 20 ou mais recente.
2. Execute `npm install`.
3. Configure `backend/.env` com:
   - `API_AUTH_TOKEN=...` (o mesmo valor configurado no Render; obrigatório para a API remota);
   - opcionalmente `OFICINA_API_URL=...` para sobrescrever a URL padrão `https://projeto-p2qj.onrender.com` (ex.: backend local `http://127.0.0.1:3333`).
4. Inicie com `npm run dev`.
5. Para gerar o instalador Windows: `npm run dist`. O arquivo será criado em `release/`.

Por padrão o app usa o backend no **Render** com o banco no **Neon**, o mesmo do app mobile. Sem `API_AUTH_TOKEN` válido a API responde `401 Não autorizado`.

Com a API remota, backup/restauração locais ficam indisponíveis (use os backups do provedor do banco). As fotos são enviadas pela ação `vehicle.setPhoto`, e os PDFs/impressões são gerados no Electron a partir dos dados da API.

Para voltar a usar um backend/PostgreSQL local, rode `npm run server` e defina `OFICINA_API_URL=http://127.0.0.1:3333` em `backend/.env`; nesse modo backups e restaurações SQL locais continuam disponíveis e requerem `pg_dump` e `psql` no PATH.

## O que já está preparado

As nove telas do protótipo estão representadas: Clientes, Perfil do cliente, Agendamentos (dia, semana e mês), Cadastro, Serviços em lista/Kanban, Dashboard, Veículos, Detalhes do veículo e Configurações. A base inclui modelos relacionais para clientes, veículos, tarefas, atendimentos, agendamentos, ordens e histórico. O app usa IPC controlado no preload, `contextIsolation`, `nodeIntegration: false`, sandbox, validação de cadastro, pesquisa, tema persistente, conflito básico de agenda, imagens locais e cópias PostgreSQL.

## Limites desta entrega

O catálogo automático de fotografias permanece desativado em `VehicleImageService` até que seja escolhido um provedor com licença que permita baixar e armazenar imagens para uso comercial. Upload local de fotografias funciona. A estrutura para ordens de serviço existe, mas o fluxo de criação, aprovação e finalização de ordens não está completo. O perfil “Conta em uso” é informativo e não implementa autenticação de múltiplos usuários.

O código-fonte está organizado em `backend/` e `frontend/`. Este ambiente não gerou nem validou o instalador `.exe`; faça `npm install` e `npm run dist` em um Windows com Node.js para produzir o instalador.
