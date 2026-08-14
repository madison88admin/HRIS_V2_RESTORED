import mongoose from 'mongoose';
import dotenv from 'dotenv';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';
import User from '../modules/auth/user.model.js';
import Notification from '../modules/notifications/notification.model.js';
import Log from '../modules/logs/log.model.js';

dotenv.config();

const deletePEsByEmployeeNames = async (employeeNames, dryRun = true) => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB\n');

    console.log('🔍 Finding employees and their PEs...\n');

    const results = [];

    for (const name of employeeNames) {
      console.log(`Searching for: "${name}"`);
      
      // Find employee by name (search in fullName, firstName, lastName)
      const employees = await User.find({
        $or: [
          { 'personalInfo.fullName': { $regex: name, $options: 'i' } },
          { 'personalInfo.firstName': { $regex: name, $options: 'i' } },
          { 'personalInfo.lastName': { $regex: name, $options: 'i' } },
        ]
      });

      if (employees.length === 0) {
        console.log(`  ❌ No employee found with name: "${name}"\n`);
        continue;
      }

      console.log(`  ✅ Found ${employees.length} employee(s) matching "${name}":`);

      for (const employee of employees) {
        const fullName = employee.personalInfo?.fullName || 
                        `${employee.personalInfo?.firstName || ''} ${employee.personalInfo?.lastName || ''}`.trim();
        
        console.log(`    - Employee ID: ${employee._id}`);
        console.log(`    - Name: ${fullName}`);
        console.log(`    - Email: ${employee.email || 'N/A'}`);

        // Find all PEs for this employee
        const pes = await PerformanceEvaluation.find({ employeeId: employee._id });
        
        if (pes.length === 0) {
          console.log(`    ℹ️  No PEs found for this employee\n`);
        } else {
          console.log(`    📊 Found ${pes.length} PE(s):`);
          
          for (const pe of pes) {
            console.log(`       - PE ID: ${pe._id}`);
            console.log(`         Type: ${pe.evaluationType}`);
            console.log(`         Status: ${pe.status}`);
            console.log(`         Period: ${pe.periodFrom} to ${pe.periodTo}`);
            
            results.push({
              employeeName: fullName,
              employeeId: employee._id,
              peId: pe._id,
              evaluationType: pe.evaluationType,
              status: pe.status,
              period: `${pe.periodFrom} to ${pe.periodTo}`
            });
          }
          console.log();
        }
      }
    }

    console.log('\n' + '='.repeat(50));
    console.log(`SUMMARY: Found ${results.length} PE(s) to delete`);
    console.log('='.repeat(50) + '\n');

    if (results.length === 0) {
      console.log('No PEs to delete. Exiting.');
      await mongoose.connection.close();
      return;
    }

    if (dryRun) {
      console.log('🔍 DRY RUN MODE - No deletions will be performed\n');
      console.log('To actually delete these PEs, run with: node deletePEsByEmployeeNames.js --execute');
    } else {
      console.log('⚠️  EXECUTE MODE - PEs will be DELETED\n');
      console.log('Proceeding with deletion in 5 seconds... (Ctrl+C to cancel)');
      
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      console.log('\n🗑️  Deleting PEs and related data...');
      
      let deletedPEs = 0;
      let deletedNotifications = 0;
      let deletedLogs = 0;

      for (const result of results) {
        try {
          // Delete the PE
          await PerformanceEvaluation.findByIdAndDelete(result.peId);
          console.log(`  ✅ Deleted PE: ${result.peId} (${result.employeeName} - ${result.evaluationType})`);
          deletedPEs++;

          // Delete related notifications
          const notificationTypes = [
            'pe_created', 'pe_submitted', 'pe_rated', 'pe_acknowledged', 'pe_rejected',
            'pe_triggered', 'pe_due_soon', 'pe_acknowledgement_reminder', 'pe_self_rated', 'pe_completed', 'pe_failed',
            'pe_under_review', 'pe_under_review_employee', 'pe_assigned', 'pe_evaluator2_assigned', 'pe_evaluator3_assigned',
            'pe_evaluator3_review', 'pe_hr_review_complete',
            'pe_discussion_scheduled', 'pe_discussion_done', 'pe_disposition',
            'pe_evaluator_override', 'pe_deliberation_override', 'pe_evaluator2_completed',
            'pe_discussion_requested', 'pe_deliberation_discussion_requested',
            'supervisor_rating_reminder', 'evaluator2_rating_reminder', 'evaluator3_rating_reminder',
            'pe_sla_warning_self_rating', 'pe_sla_warning_supervisor_rating',
            'pe_sla_warning_evaluator2', 'pe_sla_warning_evaluator3',
            'pe_sla_breach_self_rating', 'pe_sla_breach_supervisor_rating',
            'pe_sla_breach_evaluator2', 'pe_sla_breach_evaluator3'
          ];

          const notificationsDeleted = await Notification.deleteMany({
            $or: [
              { eventKey: { $regex: String(result.peId) } },
              { link: { $regex: String(result.peId) } }
            ]
          });

          if (notificationsDeleted.deletedCount > 0) {
            console.log(`    📨 Deleted ${notificationsDeleted.deletedCount} notification(s)`);
            deletedNotifications += notificationsDeleted.deletedCount;
          }

          // Delete related logs
          const logsDeleted = await Log.deleteMany({
            resource: 'PerformanceEvaluation',
            resourceId: String(result.peId)
          });

          if (logsDeleted.deletedCount > 0) {
            console.log(`    📋 Deleted ${logsDeleted.deletedCount} log(s)`);
            deletedLogs += logsDeleted.deletedCount;
          }

        } catch (err) {
          console.log(`  ❌ Failed to delete PE: ${result.peId} - ${err.message}`);
        }
      }
      
      console.log(`\n✅ Successfully deleted:`);
      console.log(`   - ${deletedPEs}/${results.length} Performance Evaluations`);
      console.log(`   - ${deletedNotifications} Notifications`);
      console.log(`   - ${deletedLogs} Log entries`);
    }

    await mongoose.connection.close();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
};

// Employee names from the request
const employeesToDelete = [
  'Latika Balachander',
  'David Wilson', 
  'Allison Russell',
  'Madi Spohn'
];

// Check if --execute flag is provided
const executeMode = process.argv.includes('--execute');

console.log('='.repeat(50));
console.log('DELETE PERFORMANCE EVALUATIONS BY EMPLOYEE NAMES');
console.log('='.repeat(50));
console.log(`Employees to process: ${employeesToDelete.length}`);
console.log(`Mode: ${executeMode ? 'EXECUTE (will delete)' : 'DRY RUN (preview only)'}`);
console.log('='.repeat(50) + '\n');

deletePEsByEmployeeNames(employeesToDelete, !executeMode);