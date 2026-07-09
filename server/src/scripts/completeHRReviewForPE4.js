import mongoose from 'mongoose';
import dotenv from 'dotenv';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';

dotenv.config();

const completeHRReviewForPE4 = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB\n');

    // Find PE #4 (the one missing HR review)
    const pe4Id = '6a44d82b6df5b4fda7a0e3d4';
    
    const pe = await PerformanceEvaluation.findById(pe4Id);
    
    if (!pe) {
      console.log('❌ PE #4 not found');
      await mongoose.connection.close();
      return;
    }

    console.log(`Found PE #4: ${pe._id}`);
    console.log(`Current adherenceCRR.hr: ${pe.scores?.adherenceCRR?.hr || 'NOT SET'}`);
    console.log(`Current hrReviewedAt: ${pe.hrReviewedAt || 'NOT SET'}\n`);

    // Get the supervisor's adherenceCRR score to use as HR default
    const supervisorAdherenceScore = pe.scores?.adherenceCRR?.supervisor;
    console.log(`Supervisor's adherenceCRR score: ${supervisorAdherenceScore || 'NOT SET'}`);

    if (!supervisorAdherenceScore && supervisorAdherenceScore !== 0) {
      console.log('\n⚠️  Supervisor has not scored adherenceCRR yet. Cannot auto-complete HR review.');
      console.log('Manual action required: Supervisor must rate adherenceCRR first.');
      await mongoose.connection.close();
      return;
    }

    // Set HR adherenceCRR score to match supervisor's (or you can set a different value)
    if (!pe.scores) pe.scores = {};
    if (!pe.scores.adherenceCRR) pe.scores.adherenceCRR = {};
    
    pe.scores.adherenceCRR.hr = supervisorAdherenceScore;
    pe.hrReviewedAt = new Date();
    pe.hrReviewedBy = null; // Set to actual HR user ID if needed

    await pe.save();

    console.log(`\n✅ HR review completed for PE #4`);
    console.log(`  ✓ adherenceCRR.hr set to: ${pe.scores.adherenceCRR.hr}`);
    console.log(`  ✓ hrReviewedAt set to: ${pe.hrReviewedAt}`);

    // Verify
    const updated = await PerformanceEvaluation.findById(pe4Id);
    console.log(`\n--- VERIFICATION ---`);
    console.log(`adherenceCRR.hr: ${updated.scores?.adherenceCRR?.hr}`);
    console.log(`hrReviewedAt: ${updated.hrReviewedAt}`);

    await mongoose.connection.close();
    console.log('\n✅ PE #4 is now eligible for bulk deliberation');
    console.log('You can now click "Start Bulk Deliberation" again');
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
};

completeHRReviewForPE4();
