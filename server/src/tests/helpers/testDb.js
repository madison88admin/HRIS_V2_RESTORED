import 'dotenv/config';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongoServer = null;
export let TEST_MONGO_URI = null;

export const connectToTestDatabase = async () => {
  if (!mongoServer) {
    mongoServer = await MongoMemoryServer.create();
    TEST_MONGO_URI = mongoServer.getUri();
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(TEST_MONGO_URI);
  }
};

export const dropTestCollections = async (collectionNames = []) => {
  for (const name of collectionNames) {
    const collection = mongoose.connection.collections[name];
    if (!collection) continue;

    try {
      await collection.drop();
    } catch (error) {
      if (error.codeName !== 'NamespaceNotFound') {
        throw error;
      }
    }
  }
};

export const disconnectTestDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
    TEST_MONGO_URI = null;
  }
};
