import { drizzle } from "drizzle-orm/d1";
import * as authSchema from "../db/schema";
import * as contentSchema from "../db/schema-content";
import * as learningSchema from "../db/schema-learning";

const schema = { ...authSchema, ...contentSchema, ...learningSchema };

export function getDb(d1: D1Database) {
  return drizzle(d1, { schema });
}
export type Db = ReturnType<typeof getDb>;
