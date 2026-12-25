// MongoDB connection using the official native driver.
// The connection is lazy (created on first use) and cached, so importing
// the app never crashes when MONGODB_URI is missing - routes return 503.
import { MongoClient } from 'mongodb';
import { env } from './env.js';
import { ApiError } from '../utils/http.js';

let client = null;
let dbPromise = null;

export const isDbConfigured = () => Boolean(env.mongodbUri);

export async function getDb() {
  if (!env.mongodbUri) {
    throw new ApiError(503, 'Database is not configured. Set MONGODB_URI in the server .env file.');
  }
  if (!dbPromise) {
    client = new MongoClient(env.mongodbUri, { serverSelectionTimeoutMS: 5000 });
    dbPromise = client
      .connect()
      .then((connected) => connected.db(env.dbName))
      .catch((error) => {
        // Allow a later request to retry instead of caching the failure forever.
        dbPromise = null;
        throw new ApiError(503, `Database connection failed: ${error.message}`);
      });
  }
  return dbPromise;
}

export async function getCollection(name) {
  const db = await getDb();
  return db.collection(name);
}

// Used by /api/health - never throws.
export async function checkDb() {
  if (!env.mongodbUri) return 'not_configured';
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return 'connected';
  } catch {
    return 'unavailable';
  }
}

export async function closeDb() {
  if (client) await client.close();
  client = null;
  dbPromise = null;
}
