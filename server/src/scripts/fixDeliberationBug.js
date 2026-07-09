import mongoose from 'mongoose';
import dotenv from 'dotenv';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';

dotenv.config();

const fixDeliberationBug = async () => {
  try {
    // Connect to database
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    // Find all PEs in deliberation status that are Regular classification
    const pesInDeliberation = await PerformanceEvaluation.find({
      status: 'deliberation',
      classification: 'Regular'
    });

    console.log(`\nFound ${pesInDeliberation.length} Regular PEs in deliberation status:`);
    pesInDeliberation.forEach((pe, index) => {
      console.log(`${index + 1}. PE ID: ${pe._id}, Employee: ${pe.employeeId}`);
    });

    if (pesInDeliberation.length === 0) {
      console.log('\nNo PEs found in deliberation status');
      await mongoose.connection.close();
      return;
    }

    // Ask for confirmation or list IDs to reset
    console.log('\n--- RESETTING THESE PEs TO under-review ---\n');

    // Reset all Regular PEs from deliberation to under-review
    const result = await PerformanceEvaluation.updateMany(
      {
        status: 'deliberation',
        classification: 'Regular'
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

    console.log(`\n✅ Successfully reset ${result.modifiedCount} PE(s) from deliberation to under-review`);
    console.log('\nThese PEs are now back in under-review waiting for management deliberation.');

    // Verify the change
    const verifyPes = await PerformanceEvaluation.find({
      _id: { $in: pesInDeliberation.map(pe => pe._id) }
    });

    console.log('\n--- VERIFICATION ---');
    verifyPes.forEach((pe, index) => {
      console.log(`${index + 1}. PE ID: ${pe._id}, Status: ${pe.status}`);
    });

    await mongoose.connection.close();
    console.log('\n✅ Database connection closed');
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
};

fixDeliberationBug();
