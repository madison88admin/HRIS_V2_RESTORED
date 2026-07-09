import mongoose from 'mongoose';
import dotenv from 'dotenv';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';

dotenv.config();

const findNotReadyPE = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB\n');

    // Find ALL active 1st-half/2nd-half Regular PEs
    const allActivePEs = await PerformanceEvaluation.find({
      status: { $nin: ['deliberation', 'acknowledged', 'completed'] },
      classification: { $in: ['Regular', 'Rank & File'] },
      evaluationType: { $in: ['1st-half', '2nd-half'] },
    });

    console.log(`Total Active 1st-half/2nd-half Regular PEs: ${allActivePEs.length}\n`);

    // Find ones NOT in under-review
    const notReadyPEs = allActivePEs.filter(pe => pe.status !== 'under-review');

    if (notReadyPEs.length === 0) {
      console.log('✅ All PEs are in under-review status!');
      await mongoose.connection.close();
      return;
    }

    console.log(`❌ Found ${notReadyPEs.length} PE(s) NOT in under-review:\n`);
    
    notReadyPEs.forEach((pe, index) => {
      console.log(`${index + 1}. PE ID: ${pe._id}`);
      console.log(`   Employee ID: ${pe.employeeId}`);
      console.log(`   Evaluation Type: ${pe.evaluationType}`);
      console.log(`   Current Status: ${pe.status}`);
      console.log(`   Supervisor Rated At: ${pe.supervisorRatedAt || 'NOT RATED'}`);
      console.log(`   Evaluator 2 Rated At: ${pe.evaluator2RatedAt || 'NOT RATED'}`);
      console.log(`   Evaluator 3 Rated At: ${pe.evaluator3RatedAt || 'NOT RATED'}`);
      console.log(`   HR Reviewed At: ${pe.hrReviewedAt || 'NOT REVIEWED'}`);
      console.log(`   adherenceCRR.hr: ${pe.scores?.adherenceCRR?.hr || 'NOT SCORED'}`);
      console.log();
    });

    await mongoose.connection.close();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
};

findNotReadyPE();
