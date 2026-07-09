import mongoose from 'mongoose';
import dotenv from 'dotenv';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';

dotenv.config();

const verifyBulkDeliberationReady = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB\n');

    // Find ALL active 1st-half/2nd-half Regular PEs
    const allActivePEs = await PerformanceEvaluation.find({
      status: { $nin: ['deliberation', 'acknowledged', 'completed'] },
      classification: { $in: ['Regular', 'Rank & File'] },
      evaluationType: { $in: ['1st-half', '2nd-half'] },
    });

    console.log(`\n${'='.repeat(80)}`);
    console.log(`BULK DELIBERATION READINESS CHECK`);
    console.log(`${'='.repeat(80)}\n`);

    console.log(`Total Active 1st-half/2nd-half Regular PEs: ${allActivePEs.length}\n`);

    // Check if all are under-review
    const notReadyPEs = allActivePEs.filter(pe => pe.status !== 'under-review');
    
    if (notReadyPEs.length > 0) {
      console.log(`❌ NOT READY FOR BULK DELIBERATION`);
      console.log(`\n${notReadyPEs.length} PE(s) are NOT in under-review status:\n`);
      notReadyPEs.forEach((pe, index) => {
        console.log(`${index + 1}. PE ID: ${pe._id}, Status: ${pe.status}`);
      });
      await mongoose.connection.close();
      return;
    }

    console.log(`✅ All PEs are in under-review status\n`);

    // Now check each one for eligibility
    console.log(`Checking eligibility of all ${allActivePEs.length} PEs:\n`);

    let allEligible = true;
    allActivePEs.forEach((pe, index) => {
      const evaluatorCount = Number(pe.evaluatorCount) || 1;
      
      let allEvaluatorsSubmitted = false;
      if (evaluatorCount === 1) {
        allEvaluatorsSubmitted = pe.supervisorRatedAt != null;
      } else if (evaluatorCount === 2) {
        allEvaluatorsSubmitted = pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null;
      } else if (evaluatorCount === 3) {
        allEvaluatorsSubmitted = pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null && pe.evaluator3RatedAt != null;
      }

      const hrComplete = (pe.scores?.adherenceCRR?.hr !== null && pe.scores?.adherenceCRR?.hr !== undefined) && pe.hrReviewedAt;
      const isEligible = allEvaluatorsSubmitted && hrComplete;

      const status = isEligible ? '✅ ELIGIBLE' : '❌ NOT ELIGIBLE';
      console.log(`${index + 1}. PE ID: ${pe._id}`);
      console.log(`   Status: ${status}`);
      console.log(`   Evaluators Submitted: ${allEvaluatorsSubmitted ? 'YES' : 'NO'}`);
      console.log(`   HR Review: ${hrComplete ? 'YES' : 'NO'}`);
      
      if (!isEligible) allEligible = false;
    });

    console.log(`\n${'='.repeat(80)}`);
    if (allEligible) {
      console.log(`✅ ALL PEs ARE READY FOR BULK DELIBERATION`);
    } else {
      console.log(`❌ SOME PEs ARE NOT READY FOR BULK DELIBERATION`);
    }
    console.log(`${'='.repeat(80)}\n`);

    await mongoose.connection.close();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
};

verifyBulkDeliberationReady();
