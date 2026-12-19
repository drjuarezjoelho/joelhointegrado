/**
 * Migra os dados do SQLite (data/cij.db) para Postgres/Supabase.
 * Uso:
 *   DATABASE_URL="postgresql://..." npm run db:migrate:pg
 * Requer: SQLITE_DB_PATH (padrão data/cij.db) e DATABASE_URL.
 * Obs.: aplica o schema (supabase/migrations/0001_init.sql), TRUNCA as tabelas
 * alvo e insere os registros preservando os IDs, depois ajusta as sequences.
 */
import Database from "better-sqlite3";
import { Pool } from "pg";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const SQLITE_PATH = process.env.SQLITE_DB_PATH ?? join(process.cwd(), "data", "cij.db");
const DATABASE_URL = process.env.DATABASE_URL;

const TABLES = [
  "users",
  "patients",
  "timepoints",
  "consents",
  "questionnaire_responses",
  "reminders",
  "ikdc_responses",
  "koos_responses",
  "pain_assessments",
];

const q = (id: string) => `"${id.replace(/"/g, '""')}"`;

async function main() {
  if (!DATABASE_URL) {
    console.error("Defina DATABASE_URL (Postgres/Supabase) antes de rodar.");
    process.exit(1);
  }
  if (!existsSync(SQLITE_PATH)) {
    throw new Error(`SQLite não encontrado em: ${SQLITE_PATH}`);
  }

  const sqlite = new Database(SQLITE_PATH, { readonly: true });
  const useSsl = /supabase|sslmode=require/i.test(DATABASE_URL);
  const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  });

  const client = await pool.connect();
  try {
    const schemaPath = join(process.cwd(), "supabase", "migrations", "0001_init.sql");
    if (existsSync(schemaPath)) {
      await client.query(readFileSync(schemaPath, "utf8"));
      console.log("Schema Postgres aplicado.");
    }

    await client.query("BEGIN");
    await client.query(`TRUNCATE ${TABLES.map(q).join(", ")} RESTART IDENTITY CASCADE`);

    for (const t of TABLES) {
      const cols = (sqlite.prepare(`PRAGMA table_info(${q(t)})`).all() as { name: string }[]).map((c) => c.name);
      if (cols.length === 0) {
        console.log(`${t}: tabela ausente no SQLite (pulando).`);
        continue;
      }
      const rows = sqlite.prepare(`SELECT ${cols.map(q).join(", ")} FROM ${q(t)}`).all() as Record<string, unknown>[];
      for (const row of rows) {
        const vals = cols.map((c) => row[c]);
        const ph = cols.map((_, i) => `$${i + 1}`).join(", ");
        await client.query(
          `INSERT INTO ${q(t)} (${cols.map(q).join(", ")}) VALUES (${ph})`,
          vals
        );
      }
      await client.query(
        `SELECT setval(pg_get_serial_sequence('${t}', 'id'),
          COALESCE((SELECT MAX(id) FROM ${q(t)}), 1),
          (SELECT COUNT(*) > 0 FROM ${q(t)}))`
      );
      console.log(`${t}: ${rows.length} linha(s)`);
    }

    await client.query("COMMIT");
    console.log("Migração concluída com sucesso.");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Falha na migração:", e);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
    sqlite.close();
  }
}

main();
