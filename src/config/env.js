// Central place for environment variables.
// Copy .env.example to .env and fill in real values there (never commit .env).
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const stripTrailingSlash = (url) => (url ? url.replace(/\/+$/, '') : url);

export const env = {
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI || '',
  dbName: process.env.DB_NAME || 'lifedrop',
  // BetterAuth runs in the Next.js client, so this is also the JWT issuer/audience.
  clientUrl: stripTrailingSlash(process.env.CLIENT_URL || 'http://localhost:3000'),
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  stripeCurrency: (process.env.STRIPE_CURRENCY || 'usd').toLowerCase(),
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  openaiBaseUrl: stripTrailingSlash(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'),
  nodeEnv: process.env.NODE_ENV || 'development',
};
