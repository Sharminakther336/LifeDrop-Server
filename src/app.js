// Express app setup: middleware + route mounting.
// server.js imports this app and starts listening.
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { checkDb } from './config/db.js';
import { errorHandler, notFound } from './middleware/error.js';
import { sendSuccess } from './utils/http.js';
import { usersRouter, donorsRouter } from './modules/users/users.routes.js';
import { donationRequestsRouter } from './modules/donationRequests/donationRequests.routes.js';
import { fundsRouter, stripeWebhookHandler } from './modules/funds/funds.routes.js';
import { contactRouter } from './modules/contact/contact.routes.js';
import { chatRouter } from './modules/chat/chat.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';

const app = express();

app.use(helmet());

// Allow the configured client URL, plus common localhost variants in dev.
const allowedOrigins = new Set([
  env.clientUrl,
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
]);
app.use(
  cors({
    origin(origin, callback) {
      // No Origin header (curl/Postman) or an allowed browser origin.
      if (!origin || allowedOrigins.has(origin.replace(/\/+$/, ''))) return callback(null, true);
      return callback(new Error(`CORS: origin ${origin} is not allowed.`));
    },
    credentials: true,
  }),
);

if (env.nodeEnv !== 'test') app.use(morgan('dev'));

// Stripe webhook needs the RAW body for signature checks,
// so it must be mounted BEFORE express.json().
app.post('/api/funds/webhook', express.raw({ type: 'application/json' }), stripeWebhookHandler);

app.use(express.json({ limit: '1mb' }));

// Friendly root + health check (health works even without a database).
app.get('/', (req, res) =>
  sendSuccess(res, { name: 'LifeDrop API', version: '1.0.0', health: '/api/health' }),
);
app.get('/api/health', async (req, res) => {
  const database = await checkDb();
  return sendSuccess(res, {
    status: database === 'unavailable' ? 'degraded' : 'ok',
    timestamp: new Date().toISOString(),
    database,
  });
});

// Feature routes
app.use('/api/users', usersRouter);
app.use('/api/donors', donorsRouter);
app.use('/api/donation-requests', donationRequestsRouter);
app.use('/api/funds', fundsRouter);
app.use('/api/contact', contactRouter);
app.use('/api/chat', chatRouter);
app.use('/api/admin', adminRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
