import type { Knex } from "knex";
import fs from "node:fs";
import path from "node:path";
import type { Exercise } from "../../modules/exercises/exercise.types.js";

/** The global exercises (ADR-085). `global-exercises.json` is edited by hand. */
type CatalogExercise = Omit<
  Exercise,
  "owner_id" | "is_public" | "description_en" | "description_de"
> & { description: string };

function loadCatalog(): CatalogExercise[] {
  const filePath = path.join(__dirname, "../fixtures/global-exercises.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as CatalogExercise[];
}

export async function seed(knex: Knex): Promise<void> {
  const now = new Date();
  const rows = loadCatalog().map((exercise) => ({
    ...exercise,
    owner_id: null,
    is_public: true,
    created_at: now,
    updated_at: now,
    archived_at: null,
  }));

  await knex("exercises").insert(rows).onConflict("id").ignore();
}
