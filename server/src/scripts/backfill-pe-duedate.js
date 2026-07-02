import mongoose from 'mongoose';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import User from '../../modules/auth/user.model.js';

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/hris';
const RECORD_ID = '69d3171ece419671d018be99';

async function backfillPEDueDate() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const pe = await PerformanceEvaluation.findById(RECORD_ID);
    if (!pe) {
      console.log(`PE record ${RECORD_ID} not found`);
      process.exit(0);
    }

    const employee = await User.findById(pe.employeeId).select('dateOfEmployment');
    let dueDate = null;

    if (employee?.dateOfEmployment) {
      const baseDate = new Date(employee.dateOfEmployment);
      const daysOffset = pe.evaluationType === '1st-month' ? 30
        : pe.evaluationType === '3rd-month' ? 90
          : pe.evaluationType === '5th-month' ? 150
            : 30;
      dueDate = new Date(baseDate);
      dueDate.setDate(dueDate.getDate() + daysOffset);
    } else {
      // Fallback to createdAt + 30 days
      dueDate = new Date(pe.createdAt);
      dueDate.setDate(dueDate.getDate() + 30);
    }

    await PerformanceEvaluation.updateOne(
      { _id: RECORD_ID },
      { dueDate }
    );

    console.log(`✓ Backfilled PE ${RECORD_ID} with dueDate: ${dueDate.toISOString()}`);
    process.exit(0);
  } catch (err) {
    console.error('Backfill error:', err.message);
    process.exit(1);
  }
}

backfillPEDueDate();
