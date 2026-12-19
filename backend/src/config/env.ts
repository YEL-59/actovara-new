import { z } from 'zod';

const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    /** Address of the web application, used in email links. */
    APP_URL: z.url().default('http://localhost:3000'),
    /** Base URL of this API (including `/api`), used in signed file links. */
    API_URL: z.preprocess(emptyToUndefined, z.url().optional()),
    /** Private directory for uploaded files, outside any web root. */
    FILE_STORAGE_DIR: z.string().min(1).default('storage'),
    /** HMAC secret for signed download URLs (required in staging and production). */
    FILE_SIGNING_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /** Optional ClamAV daemon connection (`CLAMD_SOCKET` or `CLAMD_HOST` + `CLAMD_PORT`). */
    CLAMD_HOST: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    CLAMD_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    CLAMD_SOCKET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    CLAMD_TIMEOUT_MS: z.coerce.number().int().min(500).max(120_000).default(15_000),
    DATABASE_URL: z
      .string({ error: 'is required' })
      .regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection string'),
    /** Outgoing email server. Leave SMTP_HOST empty to send nothing (test mode or unconfigured). Any provider works: change these values to switch. */
    SMTP_HOST: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    SMTP_USER: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SMTP_PASSWORD: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SMTP_FROM: z.preprocess(emptyToUndefined, z.string().min(3).optional()),
  })
  .superRefine((env, ctx) => {
    if ((env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') && !env.FILE_SIGNING_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['FILE_SIGNING_SECRET'], message: 'is required in staging and production' });
    }
    if (env.SMTP_HOST && !env.SMTP_FROM) {
      ctx.addIssue({ code: 'custom', path: ['SMTP_FROM'], message: 'is required when SMTP_HOST is set' });
    }
  });

export type Env = z.infer<typeof schema>;

export function apiBaseUrl(env: Pick<Env, 'API_URL' | 'HOST' | 'PORT'>): string {
  if (env.API_URL) return env.API_URL.replace(/\/+$/, '');
  const host = env.HOST === '0.0.0.0' || env.HOST === '127.0.0.1' ? 'localhost' : env.HOST;
  return `http://${host}:${env.PORT}/api`;
}

/** Stops the application at start when configuration is wrong. Values are never echoed, only names. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ');
  throw new Error(`Invalid configuration: ${problems}`);
}
