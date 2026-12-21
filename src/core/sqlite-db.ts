

import { DatabaseConnectionConfig, SqlClient } from "./control-plane-db.js";
import { logger } from "./logger.js";
import Database from "better-sqlite3";

function toSqliteValue(p: unknown): unknown {
  if (typeof p === "boolean") return p ? 1 : 0;
  if (typeof p === "object" && p !== null && !(p instanceof Buffer)) return JSON.stringify(p);
  return p;
}

export function getLocalPool(config: DatabaseConnectionConfig): SqlClient {
  const dbPath = config.databaseUrl.replace("sqlite:", "");
  const db = new Database(dbPath);
  
  logger.info({ dbPath }, "Using SQLite for local development");

  const proxy = {
    query: async (sql: string, params: any[] = []) => {
      // Basic Postgres-to-SQLite parameter conversion ($1 -> ?)
      let sqliteSql = sql.replace(/\$(\d+)/g, "?");
      
      // Remove Postgres type casts
      sqliteSql = sqliteSql.replace(/::jsonb/g, "");
      sqliteSql = sqliteSql.replace(/::text\[\]/g, "");
      sqliteSql = sqliteSql.replace(/::text/g, "");
      sqliteSql = sqliteSql.replace(/TIMESTAMPTZ/g, "DATETIME");
      sqliteSql = sqliteSql.replace(/NOW\(\)/g, "CURRENT_TIMESTAMP");
      sqliteSql = sqliteSql.replace(/ADD COLUMN IF NOT EXISTS/gi, "ADD COLUMN");

      if (sqliteSql.includes("DROP CONSTRAINT") || sqliteSql.includes("ADD CONSTRAINT")) {
        return { rows: [], rowCount: 0 };
      }

      // Polyfill for "!= ALL(?)" or "!= ALL(?::text[])" which is Postgres specific
      if (sqliteSql.includes("!= ALL(")) {
        sqliteSql = sqliteSql.replace(/!= ALL\(\?\)/g, "NOT IN (?)");
      }
      
      // Polyfill for "ANY(?)" or "ANY(?::text[])"
      if (sqliteSql.includes("= ANY(")) {
        sqliteSql = sqliteSql.replace(/= ANY\(\?\)/g, "IN (?)");
      }

      // Expand each array into one placeholder per element so every value binds on its own
      const sanitizedParams: unknown[] = [];
      let paramIndex = 0;
      sqliteSql = sqliteSql.replace(/\?/g, () => {
        const p = params[paramIndex++];
        if (!Array.isArray(p)) {
          sanitizedParams.push(toSqliteValue(p));
          return "?";
        }
        p.forEach((element) => sanitizedParams.push(toSqliteValue(element)));
        return p.map(() => "?").join(",");
      });

      try {
        if (sqliteSql.trim().toUpperCase().startsWith("SELECT")) {
          const rows = db.prepare(sqliteSql).all(sanitizedParams);
          return { rows };
        } else {
          // If there are no params and it looks like multiple statements, use exec
          if (params.length === 0 && sqliteSql.includes(";")) {
            db.exec(sqliteSql);
            return { rows: [], rowCount: 0 };
          }
          const result = db.prepare(sqliteSql).run(sanitizedParams);
          return { rows: [], rowCount: result.changes };
        }
      } catch (error: any) {
        if (
          error?.message?.includes("duplicate column name") ||
          error?.message?.includes("already exists")
        ) {
          return { rows: [], rowCount: 0 };
        }
        logger.error({ error, sql, sqliteSql, params }, "SQLite query error");
        throw error;
      }
    },
    connect: async () => ({
      query: proxy.query,
      release: () => {}
    }),
    withTransaction: async (work: any) => {
      db.prepare("BEGIN").run();
      try {
        const result = await work(proxy);
        db.prepare("COMMIT").run();
        return result;
      } catch (err) {
        db.prepare("ROLLBACK").run();
        throw err;
      }
    },
    end: async () => {
      db.close();
    }
  } as any;

  return proxy;
}



