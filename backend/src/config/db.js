import mongoose from 'mongoose';
import { env } from './env.js';
import { installInMemoryAdapter } from './inMemoryAdapter.js';

let memoryServer = null;
let usingAdapter = false;

export async function connectDB() {
  mongoose.set('strictQuery', true);

  if (process.env.USE_MONGOD_MEMORY_SERVER === 'true' && env.nodeEnv !== 'production') {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    const uri = memoryServer.getUri();
    await mongoose.connect(uri);
    console.log('Connected to MongoMemoryServer for development/testing');
    return;
  }

  if (env.useInMemoryDb && env.nodeEnv !== 'production') {
    installInMemoryAdapter();
    usingAdapter = true;
    console.log('Connected to built-in in-memory store for local development');
    return;
  }

  await mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 10000,
  });
  console.log('Connected to MongoDB');
}

export async function disconnectDB() {
  if (!usingAdapter) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
