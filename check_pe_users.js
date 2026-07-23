import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB } from './server/src/config/db.js';
import User from './server/src/modules/auth/user.model.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from server directory
dotenv.config({ path: path.join(__dirname, 'server/.env') });

async function checkPEUsers() {
  try {
    await connectDB();
    console.log('✓ Connected to MongoDB');

    const emails = ['test.manager@example.com', 'test.supervisor@example.com', 'test.employee@example.com'];
    const users = await User.find({ email: { $in: emails } }).select('email role reportsTo employmentInfo.position');
    
    console.log('\nPE Testing Accounts:');
    console.log(JSON.stringify(users, null, 2));
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

checkPEUsers();
