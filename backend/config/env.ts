import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  MONGO_URI: z.string().min(1, "MONGO_URI is required"),
  // No longer used (logins are server-side sessions now). Kept optional so an old
  // .env still starts; you can delete it from .env and from Render.
  JWT_SECRET: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().min(1, "CLOUDINARY_CLOUD_NAME is required"),
  CLOUDINARY_API_KEY: z.string().min(1, "CLOUDINARY_API_KEY is required"),
  CLOUDINARY_API_SECRET: z.string().min(1, "CLOUDINARY_API_SECRET is required"),
  // AI writer (optional: without a key the AI button is simply hidden)
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  GEMINI_MAX_RPM: z.coerce.number().int().min(1).max(1000).optional(),
  GEMINI_MAX_PER_DAY: z.coerce.number().int().min(1).max(100000).optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().optional(),
  GROQ_MAX_RPM: z.coerce.number().int().min(1).max(1000).optional(),
  GROQ_MAX_PER_DAY: z.coerce.number().int().min(1).max(100000).optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().optional(),
  OPENROUTER_MAX_RPM: z.coerce.number().int().min(1).max(1000).optional(),
  OPENROUTER_MAX_PER_DAY: z.coerce.number().int().min(1).max(100000).optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  // Secret used to lock the authenticator keys (two-factor login of the admin)
  // inside the database. At least 32 random characters; see utils/twoFactor.ts.
  // Checked when it is used (not here), so a mistake never stops the server.
  TWO_FACTOR_KEY: z.string().optional(),
  CLIENT_URL: z.string().optional(),
  // Website <-> API shared secrets (both optional; see utils/revalidate.ts and
  // middlewares/rateLimiters.ts). Use long random texts (32+ characters).
  // REVALIDATE_SECRET: lets the API tell the website "this product changed".
  REVALIDATE_SECRET: z.string().optional(),
  // Address of the website (only needed if it differs from the first CLIENT_URL)
  FRONTEND_URL: z.string().optional(),
  // INTERNAL_API_KEY: the website server sends it so that it is not counted
  // like a visitor by the rate limiter (all visitors share its IP address).
  INTERNAL_API_KEY: z.string().optional(),
  // Size of the MongoDB connection pool (default 50)
  MONGO_MAX_POOL: z.coerce.number().int().min(5).max(500).optional(),
  // Requests slower than this (in ms) are written to the logs (default 1500)
  SLOW_REQUEST_MS: z.coerce.number().int().min(100).optional(),
  // lax (default): website and API on the same site. none: different sites (testing on vercel.app + onrender.com)
  COOKIE_SAMESITE: z.enum(["lax", "none"]).optional(),
  PORT: z.string().optional(),
  NODE_ENV: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
