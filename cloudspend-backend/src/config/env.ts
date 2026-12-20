import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  CLERK_SECRET_KEY: z.string().min(1, 'CLERK_SECRET_KEY is required'),
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLIENT_URL: z.string().optional(),
  FRONTEND_URL: z.string().optional(),
  CORS_ORIGINS: z.string().optional(),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(20),
  AI_PROVIDER: z.string().optional().default('nvidia'),
  AI_API_KEY: z.string().optional(),
  NVIDIA_API_KEY: z.string().optional(),
  AI_BASE_URL: z.string().optional().default('https://integrate.api.nvidia.com/v1'),
  AI_MODEL: z.string().optional().default('meta/llama-3.1-8b-instruct'),
  AI_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
});

function loadEnv() {
  const raw = {
    ...process.env,
    MONGODB_URI:
      process.env.MONGODB_URI ||
      (process.env.NODE_ENV === 'test' ? 'mongodb://127.0.0.1:27017/cloudspend_test' : ''),
    CLERK_SECRET_KEY:
      process.env.CLERK_SECRET_KEY ||
      (process.env.NODE_ENV === 'test' ? 'sk_test_placeholder' : ''),
  };

  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${missing}`);
  }

  const data = parsed.data;
  const corsOriginsRaw = [data.CORS_ORIGINS, data.CLIENT_URL, data.FRONTEND_URL]
    .filter(Boolean)
    .join(',');

  const corsOrigins = corsOriginsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (corsOrigins.length === 0) {
    corsOrigins.push('http://localhost:5173');
  }

  return {
    ...data,
    AI_EFFECTIVE_API_KEY: data.AI_API_KEY || data.NVIDIA_API_KEY || '',
    CORS_ORIGIN_LIST: Array.from(new Set(corsOrigins)),
  };
}

export const env = loadEnv();
export type Env = typeof env;
