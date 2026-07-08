/**
 * Script to fix incorrect meetsStandard values in PE records
 * Run with: node server/src/scripts/fixMeetsStandard.js
 */

import mongoose from 'mongoose';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';

const computeGrade = (total) => {
  if (total >= 100) return 'S';
  if (total >= 95) return 'A+';
  if (total >= 90) return 'A-';
  if (total >= 85) return 'B+';
  if (total >= 80) return 'B-';
  if (total >= 75) return 'C';
  if (total >= 70) return 'D';
  return 'E';
};

const meetsStandardPass = (rating, classification) => {
  const cl = (classification ?? '').toLowerCase();
  if (cl.includes('supervisor') || cl.includes('manager')) {
    return ['S', 'A+', 'A-'].includes(rating);
  }
  return ['S', 'A+', 'A-', 'B+', 'B-'].includes(rating);
};

const deriveThresholdResult = (totalScore, classification, evaluationType) => {
  const cl = (classification ?? '').toLowerCase();
  const isSupervisorOrManager =
    cl.includes('supervisor') || cl.includes('manager');

  const passThreshold = isSupervisorOrManager ? 90 : 80;
  const passed = totalScore >= passThreshold;
  const isFinalPE = evaluationType === '5th-month';

  if (!passed) {
    return { passed, passThreshold, disposition: 'fail' };
  }

  return {
    passed,
    passThreshold,
    disposition: isFinalPE ? 'regularize' : 'next-pe',
  };
};

async function fixMeetsStandard() {
  try {
    // Connect to MongoDB
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hris';
    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB');

    // Find all PEs with computed scores
    const pes = await PerformanceEvaluation.find({
      totalScore: { $ne: null },
      overallRating: { $ne: null },
    });

    console.log(`Found ${pes.length} PEs to check`);

    let fixedCount = 0;
    let unchangedCount = 0;

    for (const pe of pes) {
      const currentMeetsStandard = pe.meetsStandard;
      
      // Recompute using letter grade logic (meetsStandardPass)
      const recomputedMeetsStandard = meetsStandardPass(
        pe.overallRating,
        pe.classification
      );

      // Also check numeric threshold logic (deriveThresholdResult)
      const thresholdResult = deriveThresholdResult(
        pe.totalScore,
        pe.classification,
        pe.evaluationType
      );

      if (currentMeetsStandard !== recomputedMeetsStandard) {
        console.log(`\nPE ID: ${pe._id}`);
        console.log(`  Employee: ${pe.employeeId}`);
        console.log(`  Classification: ${pe.classification}`);
        console.log(`  Total Score: ${pe.totalScore}`);
        console.log(`  Overall Rating: ${pe.overallRating}`);
        console.log(`  Current meetsStandard: ${currentMeetsStandard}`);
        console.log(`  Recomputed (letter grade): ${recomputedMeetsStandard}`);
        console.log(`  Recomputed (numeric threshold): ${thresholdResult.passed}`);
        
        // Update the record
        pe.meetsStandard = recomputedMeetsStandard;
        await pe.save();
        fixedCount++;
      } else {
        unchangedCount++;
      }
    }

    console.log(`\n=== Summary ===`);
    console.log(`Total PEs checked: ${pes.length}`);
    console.log(`Fixed: ${fixedCount}`);
    console.log(`Unchanged: ${unchangedCount}`);

    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

fixMeetsStandard();
