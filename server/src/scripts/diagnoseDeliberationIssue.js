import mongoose from 'mongoose';
import dotenv from 'dotenv';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';

dotenv.config();

const diagnoseDeliberationIssue = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB\n');

    // Find all Regular/under-review PEs with 1st-half or 2nd-half type
    const pendingPEs = await PerformanceEvaluation.find({
      status: 'under-review',
      classification: { $in: ['Regular', 'Rank & File'] },
      evaluationType: { $in: ['1st-half', '2nd-half'] },
    });

    console.log(`Found ${pendingPEs.length} Regular/Rank & File PEs in under-review status\n`);

    pendingPEs.forEach((pe, index) => {
      console.log(`\n${'='.repeat(80)}`);
      console.log(`PE #${index + 1}`);
      console.log(`${'='.repeat(80)}`);
      console.log(`PE ID: ${pe._id}`);
      console.log(`Employee ID: ${pe.employeeId}`);
      console.log(`Evaluation Type: ${pe.evaluationType}`);
      console.log(`Classification: ${pe.classification}`);
      console.log(`Status: ${pe.status}\n`);

      // Check evaluator ratings
      console.log('📊 EVALUATOR RATINGS:');
      console.log(`  Evaluator Count: ${pe.evaluatorCount || 1}`);
      console.log(`  Supervisor Rated At: ${pe.supervisorRatedAt ? '✅ ' + pe.supervisorRatedAt : '❌ NOT RATED'}`);
      console.log(`  Evaluator 2 Rated At: ${pe.evaluator2RatedAt ? '✅ ' + pe.evaluator2RatedAt : pe.evaluatorCount >= 2 ? '❌ NOT RATED' : '⏭️  NOT ASSIGNED'}`);
      console.log(`  Evaluator 3 Rated At: ${pe.evaluator3RatedAt ? '✅ ' + pe.evaluator3RatedAt : pe.evaluatorCount >= 3 ? '❌ NOT RATED' : '⏭️  NOT ASSIGNED'}`);

      // Validate all evaluators submitted
      const evaluatorCount = Number(pe.evaluatorCount) || 1;
      let allEvaluatorsSubmitted = false;
      if (evaluatorCount === 1) {
        allEvaluatorsSubmitted = pe.supervisorRatedAt != null;
      } else if (evaluatorCount === 2) {
        allEvaluatorsSubmitted = pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null;
      } else if (evaluatorCount === 3) {
        allEvaluatorsSubmitted = pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null && pe.evaluator3RatedAt != null;
      }

      console.log(`  ➜ All Evaluators Submitted: ${allEvaluatorsSubmitted ? '✅ YES' : '❌ NO'}\n`);

      // Check HR review
      console.log('👤 HR REVIEW:');
      console.log(`  Adherence CRR Score (HR): ${pe.scores?.adherenceCRR?.hr !== null && pe.scores?.adherenceCRR?.hr !== undefined ? '✅ ' + pe.scores.adherenceCRR.hr : '❌ NOT SCORED'}`);
      console.log(`  HR Reviewed At: ${pe.hrReviewedAt ? '✅ ' + pe.hrReviewedAt : '❌ NOT REVIEWED'}`);
      console.log(`  ➜ HR Review Complete: ${(pe.scores?.adherenceCRR?.hr !== null && pe.scores?.adherenceCRR?.hr !== undefined && pe.hrReviewedAt) ? '✅ YES' : '❌ NO'}\n`);

      // Final eligibility
      const isEligible = allEvaluatorsSubmitted && (pe.scores?.adherenceCRR?.hr !== null && pe.scores?.adherenceCRR?.hr !== undefined) && pe.hrReviewedAt;
      console.log(`✨ ELIGIBLE FOR BULK DELIBERATION: ${isEligible ? '✅ YES' : '❌ NO'}`);
      console.log(`\n`);
    });

    await mongoose.connection.close();
    console.log('\n✅ Diagnosis complete');
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
};

diagnoseDeliberationIssue();
