import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../../.env') });

const args = new Set(process.argv.slice(2));
const shouldConfirm = args.has('--confirm');

async function run() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required');
  }

  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
  });

  const notificationCollection = mongoose.connection.db.collection('notifications');

  console.log(`Connected to MongoDB database '${mongoose.connection.name}'`);
  console.log("Scanning for notifications where eventKey is explicitly null...");

  const nullEventKeyFilter = { eventKey: { $type: 10 } };

  const docs = await notificationCollection
    .find(nullEventKeyFilter)
    .project({ _id: 1, userId: 1, type: 1, title: 1, eventKey: 1, createdAt: 1 })
    .toArray();

  console.log(`Found ${docs.length} notification(s) with eventKey: null.`);

  const sample = docs.slice(0, 5);
  if (sample.length > 0) {
    console.log('Sample:');
    for (const doc of sample) {
      console.log(
        JSON.stringify(
          {
            _id: doc._id,
            userId: doc.userId,
            type: doc.type,
            title: doc.title,
            eventKey: doc.eventKey,
            createdAt: doc.createdAt,
          },
          null,
          2
        )
      );
    }
  }

  if (!shouldConfirm) {
    console.log("Dry run only. Re-run with '--confirm' to unset eventKey on these documents.");
    return;
  }

  if (docs.length === 0) {
    console.log('No notifications with eventKey: null found. Nothing to update.');
    return;
  }

  const ids = docs.map((doc) => doc._id);

  const result = await notificationCollection.updateMany(
    { _id: { $in: ids }, ...nullEventKeyFilter },
    { $unset: { eventKey: '' } }
  );

  console.log(`Modified ${result.modifiedCount} notification(s).`);
  console.log('Unset eventKey on the following notification IDs:');
  for (const id of ids) {
    console.log(String(id));
  }

  console.log('Null eventKey cleanup migration completed.');
}

run()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(`Null eventKey cleanup migration failed: ${error.message}`);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  });
