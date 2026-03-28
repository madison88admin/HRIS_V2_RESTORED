import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../../.env') });

async function run() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required');
  }

  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
  });

  const db = mongoose.connection.db;

  console.log(`Connected to MongoDB database '${mongoose.connection.name}'`);

  const tokenBlacklistCollection = db.collection('tokenblacklists');
  const notificationCollection = db.collection('notifications');

  const tokenBlacklistIndexes = await tokenBlacklistCollection.indexes();
  const existingExpiresAtIndex = tokenBlacklistIndexes.find(
    (index) => index.name === 'expiresAt_1'
  );

  if (existingExpiresAtIndex) {
    if (existingExpiresAtIndex.expireAfterSeconds === 0) {
      console.log('TTL index tokenblacklists.expiresAt already configured correctly.');
    } else {
      console.log(
        'Found existing non-TTL tokenblacklists.expiresAt index. Dropping it before recreating as TTL...'
      );
      await tokenBlacklistCollection.dropIndex('expiresAt_1');
      console.log('Dropped index: expiresAt_1');
    }
  }

  if (!existingExpiresAtIndex || existingExpiresAtIndex.expireAfterSeconds !== 0) {
    console.log('Creating TTL index on tokenblacklists.expiresAt...');
    const tokenBlacklistIndexName = await tokenBlacklistCollection.createIndex(
      { expiresAt: 1 },
      {
        name: 'expiresAt_1',
        expireAfterSeconds: 0,
        background: true,
      }
    );
    console.log(`Created/verified index: ${tokenBlacklistIndexName}`);
  }

  console.log('Creating unique partial index on notifications.userId + notifications.eventKey...');
  const notificationIndexName = await notificationCollection.createIndex(
    { userId: 1, eventKey: 1 },
    {
      name: 'userId_1_eventKey_1',
      unique: true,
      partialFilterExpression: { eventKey: { $type: 'string' } },
      background: true,
    }
  );
  console.log(`Created/verified index: ${notificationIndexName}`);

  console.log('Index migration completed successfully.');
}

run()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(`Index migration failed: ${error.message}`);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  });
