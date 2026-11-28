import { z } from "zod";

const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  BLACKSTART_TENANT_SALT: z.string().min(8).optional(),
  BLACKSTART_SESSION_SECRET: z.string().min(32).optional(),
  BLACKSTART_INTERNAL_API_KEY: z.string().min(16).optional(),
  ANALYTICS_SERVICE_URL: z.url().default("http://127.0.0.1:8000"),
  TZ: z.string().default("Asia/Manila"),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cachedEnv: ServerEnv | null = null;

/**
 * Fail-fast server environment validation via Zod 4.6.7.
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv !== null) {
    return cachedEnv;
  }

  const parsed = ServerEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    BLACKSTART_TENANT_SALT: process.env.BLACKSTART_TENANT_SALT,
    BLACKSTART_SESSION_SECRET: process.env.BLACKSTART_SESSION_SECRET,
    BLACKSTART_INTERNAL_API_KEY: process.env.BLACKSTART_INTERNAL_API_KEY,
    ANALYTICS_SERVICE_URL: process.env.ANALYTICS_SERVICE_URL,
    TZ: process.env.TZ,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid Blackstart server environment configuration: ${details}`);
  }

  if (
    parsed.data.NODE_ENV === "production" &&
    (parsed.data.BLACKSTART_TENANT_SALT === undefined ||
      parsed.data.BLACKSTART_TENANT_SALT.trim().length < 16)
  ) {
    throw new Error("BLACKSTART_TENANT_SALT (>=16 chars) is required in production.");
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
