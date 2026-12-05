import { drizzle } from "drizzle-orm/d1";
import * as authSchema from "../db/schema";
import * as contentSchema from "../db/schema-content";
import * as learningSchema from "../db/schema-learning";
import * as onboardingSchema from "../db/schema-onboarding";
import * as dailySchema from "../db/schema-daily";

const schema = { ...authSchema, ...contentSchema, ...learningSchema, ...onboardingSchema, ...dailySchema };

export function getDb(d1: D1Database) {
  return drizzle(d1, { schema });
}
export type Db = ReturnType<typeof getDb>;
