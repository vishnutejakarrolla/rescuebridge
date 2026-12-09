import mongoose from 'mongoose';

let isMongoConnected = false;
let connectionAttempted = false;
let lastConnectionError: string | null = null;

/**
 * Connects to MongoDB Atlas via Mongoose when MONGODB_URI is configured.
 * Falls back cleanly to in-memory persistence if MONGODB_URI is absent
 * or unreachable in local development.
 */
export async function connectToDatabase(): Promise<boolean> {
  if (connectionAttempted && isMongoConnected) {
    return true;
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    connectionAttempted = true;
    isMongoConnected = false;
    lastConnectionError = 'MONGODB_URI not set (using in-memory store)';
    console.log('[db] MONGODB_URI not set — running with in-memory incident store.');
    return false;
  }

  try {
    connectionAttempted = true;
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    isMongoConnected = true;
    lastConnectionError = null;
    console.log('[db] Connected to MongoDB Atlas.');

    mongoose.connection.on('disconnected', () => {
      isMongoConnected = false;
      console.warn('[db] MongoDB connection lost.');
    });

    mongoose.connection.on('reconnected', () => {
      isMongoConnected = true;
      lastConnectionError = null;
      console.log('[db] MongoDB reconnected.');
    });

    return true;
  } catch (err) {
    isMongoConnected = false;
    lastConnectionError =
      err instanceof Error ? err.message : 'MongoDB connection failed';
    console.error('[db] MongoDB connection failed:', lastConnectionError);
    console.warn('[db] Falling back to in-memory incident store.');
    return false;
  }
}

export function getDatabaseStatus(): {
  connected: boolean;
  mode: 'mongodb' | 'memory';
  error: string | null;
} {
  return {
    connected: isMongoConnected,
    mode: isMongoConnected ? 'mongodb' : 'memory',
    error: lastConnectionError,
  };
}
