// Entry point: start the HTTP server.
// Run with: npm run dev   (auto-restart)   or   npm start
import app from './app.js';
import { env } from './config/env.js';
import { closeDb, isDbConfigured } from './config/db.js';

const server = app.listen(env.port, () => {
  console.log(`LifeDrop server running on http://localhost:${env.port}`);
  console.log(`Health check: http://localhost:${env.port}/api/health`);
  if (!isDbConfigured()) {
    console.warn('WARNING: MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  }
});

// Close cleanly on Ctrl+C / platform shutdown.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  });
}
