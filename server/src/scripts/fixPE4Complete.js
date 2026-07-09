import mongoose from 'mongoose';
import dotenv from 'dotenv';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';

dotenv.config();

const revertAllDeliberationToUnderReview = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB\n');

    // Find ALL Regular 1st-half/2nd-half PEs in deliberation status
    const deliberationPEs = await PerformanceEvaluation.find({
      status: 'deliberation',
      classification: { $in: ['Regular', 'Rank & File'] },
      evaluationType: { $in: ['1st-half', '2nd-half'] },
    });

    console.log(`Found ${deliberationPEs.length} Regular 1st-half/2nd-half PEs in deliberation status\n`);

    if (deliberationPEs.length === 0) {
      console.log('No PEs to revert');
      await mongoose.connection.close();
      return;
    }

    console.log('Reverting these PEs:\n');
    deliberationPEs.forEach((pe, index) => {
      console.log(`${index + 1}. PE ID: ${pe._id}`);
    });

    // Reset all to under-review
    const result = await PerformanceEvaluation.updateMany(
      {
        status: 'deliberation',
        classification: { $in: ['Regular', 'Rank & File'] },
        evaluationType: { $in: ['1st-half', '2nd-half'] },
      },
      {
        $set: { status: 'under-review' },
        $unset: {
          deliberationScore: 1,
          deliberationScores: 1,
          deliberationComments: 1,
          deliberationConfirmedAt: 1,
          deliberationConfirmedBy: 1,
          deliberationStartedAt: 1,
          deliberationStartedBy: 1,
          deliberationAcknowledgedAt: 1,
          deliberationRemarks: 1,
          deliberationDiscussionRequestedAt: 1,
          deliberationDiscussionDoneAt: 1,
          deliberationDiscussionDoneBy: 1,
          draftDeliberationScores: 1,
          draftDeliberationComments: 1,
          draftDeliberationOverallComment: 1,
          draftDeliberationSavedAt: 1,
        }
      }
    );

    console.log(`\n✅ Successfully reverted ${result.modifiedCount} PE(s) from deliberation to under-review`);
    console.log('These PEs are now back in under-review waiting for management deliberation.\n');

    // Verify
    const verifyPes = await PerformanceEvaluation.find({
      _id: { $in: deliberationPEs.map(pe => pe._id) }
    });

    console.log('--- VERIFICATION ---');
    verifyPes.forEach((pe, index) => {
      console.log(`${index + 1}. PE ID: ${pe._id}, Status: ${pe.status}`);
    });

    await mongoose.connection.close();
    console.log('\n✅ All PEs reverted successfully');
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
};

revertAllDeliberationToUnderReview();
