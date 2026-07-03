import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Import the model
const performanceEvaluationSchema = new mongoose.Schema({
  status: { type: String }
}, { _id: false });

const PerformanceEvaluation = mongoose.model('PerformanceEvaluation', performanceEvaluationSchema);

async function checkPEStatusCounts() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/hris');
    console.log('Connected to MongoDB');

    const acknowledgedCount = await PerformanceEvaluation.countDocuments({ status: 'acknowledged' });
    const deliberationCount = await PerformanceEvaluation.countDocuments({ status: 'deliberation' });

    console.log('\n=== PE Status Counts ===');
    console.log(`Status = 'acknowledged': ${acknowledgedCount}`);
    console.log(`Status = 'deliberation': ${deliberationCount}`);
    console.log(`Total affected PEs: ${acknowledgedCount + deliberationCount}`);
    console.log('========================\n');

    // Get more details for deliberation PEs
    if (deliberationCount > 0) {
      const deliberationPEs = await PerformanceEvaluation.find({ status: 'deliberation' })
        .select('_id status deliberationConfirmedAt deliberationScore employeeId')
        .lean();
      
      const withConfirmation = deliberationPEs.filter(pe => pe.deliberationConfirmedAt).length;
      const withoutConfirmation = deliberationPEs.filter(pe => !pe.deliberationConfirmedAt).length;
      
      console.log('Deliberation PEs breakdown:');
      console.log(`  - With deliberationConfirmedAt: ${withConfirmation}`);
      console.log(`  - Without deliberationConfirmedAt: ${withoutConfirmation}`);
    }

    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkPEStatusCounts();
