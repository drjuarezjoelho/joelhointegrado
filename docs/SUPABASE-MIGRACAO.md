# Migração SQLite → Postgres/Supabase (Fase 2)

## O que já está pronto (fundação)
- `supabase/migrations/0001_init.sql` — DDL Postgres de todas as tabelas (colunas camelCase citadas, timestamps em TEXT compatíveis com SQLite).
- `scripts/migrate-sqlite-to-pg.ts` — aplica o schema, copia os dados do SQLite preservando IDs e ajusta as sequences.
- `.env.example` — variável `DATABASE_URL`.
- `package.json` — dependências `pg` e `@types/pg`; script `db:migrate:pg`.

## Passo a passo
1. Criar o projeto no **Supabase** (após liberar o benefício AWS/US$300).
2. Copiar a **Connection string** (Project Settings → Database → Connection string; use a "Session pooler" ou direta).
3. Definir no `.env`:
   ```env
   DATABASE_URL=postgresql://usuario:senha@host:5432/postgres
   ```
4. Rodar a migração de dados (lê `SQLITE_DB_PATH`, padrão `./data/cij.db`):
   ```bash
   npm run db:migrate:pg
   ```
   O script aplica o schema, faz TRUNCATE das tabelas alvo, insere os registros preservando os IDs e reajusta as sequences. O SQLite original não é alterado.

## Aviso importante — camada de queries (próxima etapa)
O app hoje usa **better-sqlite3 síncrono cru** (~104 chamadas em `server/routers/patients.ts` + `server/auth/*`). Para rodar em Postgres é preciso refatorar a camada de acesso para **assíncrona (`pg`)** e:
- citar identificadores camelCase (ex.: `"userId"`) nas queries **ou** migrar para Drizzle `pg-core`;
- trocar placeholders `?` por `$1..$n`;
- tornar handlers/rotas `async/await`.

Enquanto esse refactor não for feito, o app continua rodando em SQLite local (a fundação acima não quebra nada).

## RLS / Supabase
A conexão via `pg` (`DATABASE_URL`) usa o role do banco e ignora RLS do PostgREST. Se for expor tabelas via PostgREST/API do Supabase, habilite **RLS + policies por `userId`**.

## Reverter
O SQLite não é modificado. Para refazer a carga, basta rodar `npm run db:migrate:pg` novamente (o script repete TRUNCATE + INSERT).
