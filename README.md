# Oficina JR

Aplicativo desktop de gestão automotiva para Windows, desenvolvido com Electron,
React, Vite e SQLite local.

## Executar em desenvolvimento

1. Instale Node.js 20 ou mais recente.
2. Execute `npm install`.
3. Execute `npm run dev`.

O Electron inicia o backend automaticamente em `http://127.0.0.1:3333`.
Para abrir apenas o backend: `npm run server`.

## Banco de dados

- Arquivo: `%APPDATA%\Oficina JR\oficina.db`
- WAL ativo: `oficina.db-wal`
- SHM ativo: `oficina.db-shm`
- Backups locais: escolhidos pelo usuário na ação **Backup**

O diretório e o banco são criados automaticamente na primeira inicialização.
Atualizações do aplicativo não substituem nem recriam o banco.

O banco não deve ser colocado dentro da pasta do projeto ou da pasta de instalação.
Aplicações mobile devem acessar o backend pela IP da máquina e nunca pelo arquivo SQLite.

## API local

- Backend: `http://<ip-da-maquina>:3333`
- Electron: `http://127.0.0.1:3333`
- Health check: `http://127.0.0.1:3333/api/health`

Se uma rede externa precisar ser liberada no firewall, permita TCP na porta `3333`.

## Backup e restauração

Use o botão **Backup** no aplicativo para salvar um arquivo `.db` seguro.
O backup é criado pelo SQLite com suporte a arquivos WAL.
A restauração valida a integridade do arquivo e cria automaticamente uma cópia de
preservação do banco atual em `%APPDATA%\Oficina JR\backups`.

## Gerar instalador Windows

```powershell
npm run build
npm run dist
```

O instalador NSIS será criado em `release/`.

## Aplicativo mobile

O aplicativo Expo está no repositório `Oficina_mobile`. Ele usa a API iniciada
pelo Electron na porta `3333`, acessando o mesmo SQLite local. Consulte o README
do projeto mobile para configurar o IPv4 e liberar o Firewall do Windows na rede
privada. Não configure um banco de dados ou backend separado para o aplicativo.
