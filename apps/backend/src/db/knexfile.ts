import * as dotenv from "dotenv";
import type { Knex } from "knex";
import * as path from "node:path";
import { LOCAL_DATABASE_PASSWORD } from "../config/database-password.js";
import { getSslConfig } from "./ssl-config.js";

dotenv.config({ quiet: true });

const baseDir = path.resolve(__dirname, "..");
const migrationsDir = path.resolve(baseDir, "db", "migrations");
const seedsDir = path.resolve(baseDir, "db", "seeds");

const shared: Partial<Knex.Config> = {
  client: "pg",
  // Error messages would otherwise repeat what was saved: weights, emails, hashes (ADR-077).
  compileSqlOnError: false,
  pool: { min: 2, max: 10 },
  migrations: {
    tableName: "knex_migrations",
    loadExtensions: [".js", ".ts"],
    directory: migrationsDir,
  },
  seeds: { loadExtensions: [".js", ".ts"], directory: seedsDir },
};

const config: { [key: string]: Knex.Config } = {
  development: {
    ...shared,
    connection: {
      host: process.env.PGHOST || "localhost",
      port: parseInt(process.env.PGPORT || "5432", 10),
      database: process.env.PGDATABASE || "fitvibe",
      user: process.env.PGUSER || "fitvibe",
      password: process.env.PGPASSWORD || LOCAL_DATABASE_PASSWORD,
    },
  },
  test: {
    ...shared,
    connection: {
      host: process.env.PGHOST || "localhost",
      port: parseInt(process.env.PGPORT || "5432", 10),
      database: process.env.PGDATABASE || "fitvibe_test",
      user: process.env.PGUSER || "fitvibe",
      password: process.env.PGPASSWORD || LOCAL_DATABASE_PASSWORD,
    },
  },
  production: {
    ...shared,
    connection: {
      host: process.env.PGHOST,
      port: parseInt(process.env.PGPORT || "5432", 10),
      database: process.env.PGDATABASE,
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
      ssl: getSslConfig(process.env),
    },
  },
};

export default config;
