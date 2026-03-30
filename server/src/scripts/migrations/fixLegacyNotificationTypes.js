import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../../.env') });

const args = new Set(process.argv.slice(2));
const shouldConfirm = args.has('--confirm');

const LEGACY_TYPE = 'new_application';
const TARGET_TYPE = 'application_received';

async function run() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required');
  }

  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
  });

  const notificationCollection = mongoose.connection.db.collection('notifications');

  console.log(`Connected to MongoDB database '${mongoose.connection.name}'`);
  console.log(`Scanning for legacy notifications with type '${LEGACY_TYPE}'...`);

  const docs = await notificationCollection
    .find({ type: LEGACY_TYPE })
    .project({ _id: 1, type: 1, title: 1 })
    .toArray();

  console.log(`Found ${docs.length} notification(s) that would be updated.`);

  if (docs.length > 0) {
    for (const doc of docs) {
      console.log(`Would update notification ${doc._id} from '${LEGACY_TYPE}' to '${TARGET_TYPE}'`);
    }
  }

  if (!shouldConfirm) {
    console.log("Dry run only. Re-run with '--confirm' to apply updates.");
    return;
  }

  if (docs.length === 0) {
    console.log('No legacy notifications found. Nothing to update.');
    return;
  }

  console.log(`Applying updates: '${LEGACY_TYPE}' -> '${TARGET_TYPE}'`);

  for (const doc of docs) {
    const result = await notificationCollection.updateOne(
      { _id: doc._id, type: LEGACY_TYPE },
      { $set: { type: TARGET_TYPE } }
    );

    if (result.modifiedCount === 1) {
      console.log(`Updated notification ${doc._id}`);
    } else {
      console.log(`Skipped notification ${doc._id} (already changed or no longer matched)`);
    }
  }

  console.log('Legacy notification type migration completed.');
}

run()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(`Notification type migration failed: ${error.message}`);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  });
