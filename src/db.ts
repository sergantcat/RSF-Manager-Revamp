import knex from "knex";
import { migrationSource } from "./migrations/index.js";

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  throw new Error("DATABASE_URL is missing. Add it to the .env file.");
}

/**
 * DATABASE_SSL picks how the connection is secured:
 *  - verify (default): encrypted, and the server's certificate must be valid
 *  - no-verify: encrypted, but any certificate is accepted (some hosts with
 *    self-signed certificates, e.g. Heroku, need this)
 *  - disable: no encryption (a local Postgres)
 */
function sslOption(): false | { rejectUnauthorized: boolean } {
  const mode = (process.env.DATABASE_SSL?.trim() || "verify").toLowerCase();
  switch (mode) {
    case "verify":
      return { rejectUnauthorized: true };
    case "no-verify":
      return { rejectUnauthorized: false };
    case "disable":
      return false;
    default:
      throw new Error(`DATABASE_SSL must be verify, no-verify or disable (got "${mode}").`);
  }
}

export const db = knex({
  client: "pg",
  connection: { connectionString, ssl: sslOption() },
  pool: { min: 0, max: 5 },
  migrations: { migrationSource },
});
