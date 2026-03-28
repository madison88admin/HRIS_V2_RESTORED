import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../.env') });

const args = new Set(process.argv.slice(2));

const REQUIRED_ENV_VARS = [
  'NODE_ENV',
  'MONGO_URI',
  'JWT_SECRET',
  'ENCRYPTION_KEY',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_KEY',
  'BREVO_API_KEY',
  'FRONTEND_URL',
];

const RECOMMENDED_ENV_VARS = [
  'BREVO_SENDER_EMAIL',
  'LOG_LEVEL',
  'RATE_LIMIT_WINDOW_MS',
  'RATE_LIMIT_MAX_REQUESTS',
  'COMPANY_EMAIL_DOMAIN',
];

const EXAMPLE_ONLY_ENV_VARS = [
  'MONGO_URI_TEST',
  'JWT_REFRESH_SECRET',
  'JWT_REFRESH_EXPIRES_IN',
  'RECAPTCHA_SECRET',
  'MSAL_CLIENT_ID',
  'MSAL_TENANT_ID',
  'MSAL_CLIENT_SECRET',
];

const INDEX_OPTION_KEYS = [
  'unique',
  'sparse',
  'expireAfterSeconds',
  'partialFilterExpression',
  'collation',
];

function printHelp() {
  console.log(`
Usage:
  node src/scripts/dbHealthCheck.js

Options:
  --env-only       Check environment variables only
  --indexes-only   Check indexes only
  --schema-only    Check document/schema compliance only
  --help           Show this help

What it checks:
  1. Required production environment variables are present
  2. Expected MongoDB indexes exist for registered Mongoose models
  3. Existing documents validate against current Mongoose schemas
`);
}

function isPlaceholderValue(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return true;

  return [
    'replace-with',
    'your-project',
    'changeme',
    'example',
  ].some((token) => normalized.includes(token));
}

function isValidEncryptionKey(value) {
  return /^[a-f0-9]{64}$/i.test(String(value || '').trim());
}

function toStableString(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => toStableString(item)).join(',')}]`;
  }

  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${toStableString(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value);
}

function normalizeIndex(index) {
  const options = {};

  for (const key of INDEX_OPTION_KEYS) {
    if (index[key] !== undefined) {
      options[key] = index[key];
    }
  }

  return {
    key: index.key,
    keyString: toStableString(index.key),
    options,
    optionsString: toStableString(options),
  };
}

function countDefinedOptions(options) {
  return Object.keys(options).length;
}

function dedupeExpectedIndexes(indexes) {
  const deduped = new Map();

  for (const index of indexes) {
    const existing = deduped.get(index.keyString);

    if (!existing) {
      deduped.set(index.keyString, index);
      continue;
    }

    if (countDefinedOptions(index.options) > countDefinedOptions(existing.options)) {
      deduped.set(index.keyString, index);
    }
  }

  return [...deduped.values()];
}

function indexesMatch(expected, actual) {
  return (
    expected.keyString === actual.keyString &&
    expected.optionsString === actual.optionsString
  );
}

async function loadModels() {
  const [
    { default: User },
    { default: TokenBlacklist },
    { default: Applicant },
    { default: Announcement },
    { default: Inquiry },
    { default: InterviewSchedule },
    { default: Job },
    { default: ActivityLog },
    { default: Notification },
    { default: Offboarding },
    { default: OnboardingCheckin },
    { default: OnboardingSurvey },
    { default: PerformanceEvaluation },
    { default: PreEmployment },
    { default: Request },
    { default: Setting },
    { default: TrainingRecord },
    { default: Employee },
    reportsModule,
  ] = await Promise.all([
    import('../modules/auth/user.model.js'),
    import('../modules/auth/tokenBlacklist.model.js'),
    import('../modules/applications/applicant.model.js'),
    import('../modules/announcements/announcement.model.js'),
    import('../modules/inquiries/inquiry.model.js'),
    import('../modules/interviews/interviewSchedule.model.js'),
    import('../modules/jobs/job.model.js'),
    import('../modules/logs/log.model.js'),
    import('../modules/notifications/notification.model.js'),
    import('../modules/offboarding/offboarding.model.js'),
    import('../modules/onboarding/onboardingCheckin.model.js'),
    import('../modules/onboarding/onboardingSurvey.model.js'),
    import('../modules/performance/performanceEvaluation.model.js'),
    import('../modules/preEmployment/preEmployment.model.js'),
    import('../modules/requests/request.model.js'),
    import('../modules/settings/settings.model.js'),
    import('../modules/training/training.model.js'),
    import('../modules/employees/employee.model.js'),
    import('../modules/reports/reports.model.js'),
  ]);

  return [
    User,
    TokenBlacklist,
    Applicant,
    Announcement,
    Inquiry,
    InterviewSchedule,
    Job,
    ActivityLog,
    Notification,
    Offboarding,
    OnboardingCheckin,
    OnboardingSurvey,
    PerformanceEvaluation,
    PreEmployment,
    Request,
    Setting,
    TrainingRecord,
    Employee,
    reportsModule.OshaReport,
    reportsModule.IncidentReport,
  ];
}

function checkEnvironment() {
  const errors = [];
  const warnings = [];
  const infos = [];

  for (const envName of REQUIRED_ENV_VARS) {
    const value = process.env[envName];

    if (!value || !String(value).trim()) {
      errors.push(`Missing required env var: ${envName}`);
      continue;
    }

    if (isPlaceholderValue(value)) {
      errors.push(`Env var ${envName} still looks like a placeholder value`);
    }
  }

  if (
    process.env.ENCRYPTION_KEY &&
    !isValidEncryptionKey(process.env.ENCRYPTION_KEY)
  ) {
    errors.push('ENCRYPTION_KEY must be a 64-character hex string');
  }

  for (const envName of RECOMMENDED_ENV_VARS) {
    if (!process.env[envName]) {
      warnings.push(`Recommended env var not set: ${envName}`);
    }
  }

  for (const envName of EXAMPLE_ONLY_ENV_VARS) {
    if (!process.env[envName]) {
      infos.push(`Example-only env var not set: ${envName}`);
    }
  }

  return { errors, warnings, infos };
}

async function checkIndexes(models) {
  const errors = [];
  const warnings = [];
  const infos = [];

  const existingCollections = await mongoose.connection.db
    .listCollections({}, { nameOnly: true })
    .toArray();
  const collectionNames = new Set(
    existingCollections.map((collection) => collection.name)
  );

  for (const model of models) {
    const expectedIndexes = dedupeExpectedIndexes(
      model.schema
        .indexes()
        .map(([key, options = {}]) => normalizeIndex({ key, ...options }))
    );

    if (expectedIndexes.length === 0) {
      infos.push(`${model.modelName}: no secondary indexes declared`);
      continue;
    }

    if (!collectionNames.has(model.collection.collectionName)) {
      warnings.push(
        `${model.modelName}: collection '${model.collection.collectionName}' does not exist yet; indexes cannot be verified`
      );
      continue;
    }

    const actualIndexes = (await model.collection.indexes()).map((index) =>
      normalizeIndex(index)
    );

    const missingIndexes = expectedIndexes.filter(
      (expected) =>
        !actualIndexes.some((actual) => indexesMatch(expected, actual))
    );

    if (missingIndexes.length > 0) {
      for (const missingIndex of missingIndexes) {
        errors.push(
          `${model.modelName}: missing index ${missingIndex.keyString} with options ${missingIndex.optionsString}`
        );
      }
    } else {
      infos.push(`${model.modelName}: all ${expectedIndexes.length} expected indexes present`);
    }
  }

  return { errors, warnings, infos };
}

async function checkSchemaCompliance(models) {
  const errors = [];
  const warnings = [];
  const infos = [];

  for (const model of models) {
    const totalDocuments = await model.countDocuments();

    if (totalDocuments === 0) {
      infos.push(`${model.modelName}: no documents to validate`);
      continue;
    }

    let invalidCount = 0;
    const samples = [];

    const cursor = model.collection.find({}, { projection: {} });
    for await (const rawDoc of cursor) {
      const hydrated = model.hydrate(rawDoc);
      const validationError = hydrated.validateSync();

      if (!validationError) {
        continue;
      }

      invalidCount += 1;

      if (samples.length < 5) {
        const messages = Object.values(validationError.errors).map(
          (error) => `${error.path}: ${error.message}`
        );
        samples.push(
          `${model.modelName} ${rawDoc._id}: ${messages.join('; ')}`
        );
      }
    }

    if (invalidCount > 0) {
      errors.push(
        `${model.modelName}: ${invalidCount}/${totalDocuments} documents fail current schema validation`
      );
      errors.push(...samples);
    } else {
      infos.push(`${model.modelName}: ${totalDocuments} documents validated cleanly`);
    }
  }

  return { errors, warnings, infos };
}

function printSection(title, items) {
  console.log(`\n${title}`);
  if (items.length === 0) {
    console.log('  none');
    return;
  }

  for (const item of items) {
    console.log(`  - ${item}`);
  }
}

async function run() {
  if (args.has('--help')) {
    printHelp();
    process.exit(0);
  }

  const envOnly = args.has('--env-only');
  const indexesOnly = args.has('--indexes-only');
  const schemaOnly = args.has('--schema-only');

  const shouldRunEnv = !indexesOnly && !schemaOnly;
  const shouldRunIndexes = !envOnly && !schemaOnly;
  const shouldRunSchema = !envOnly && !indexesOnly;

  const overall = {
    errors: [],
    warnings: [],
    infos: [],
  };

  if (shouldRunEnv) {
    const envResults = checkEnvironment();
    overall.errors.push(...envResults.errors);
    overall.warnings.push(...envResults.warnings);
    overall.infos.push(...envResults.infos);
  }

  let connected = false;

  try {
    if (shouldRunIndexes || shouldRunSchema) {
      await mongoose.connect(process.env.MONGO_URI, {
        serverSelectionTimeoutMS: 10000,
      });
      connected = true;
      overall.infos.push(
        `Connected to MongoDB database '${mongoose.connection.name}' on host '${mongoose.connection.host}'`
      );

      const models = await loadModels();

      if (shouldRunIndexes) {
        const indexResults = await checkIndexes(models);
        overall.errors.push(...indexResults.errors);
        overall.warnings.push(...indexResults.warnings);
        overall.infos.push(...indexResults.infos);
      }

      if (shouldRunSchema) {
        const schemaResults = await checkSchemaCompliance(models);
        overall.errors.push(...schemaResults.errors);
        overall.warnings.push(...schemaResults.warnings);
        overall.infos.push(...schemaResults.infos);
      }
    }
  } finally {
    if (connected) {
      await mongoose.disconnect();
    }
  }

  console.log('\nHRIS Production DB Health Check');
  printSection('Errors', overall.errors);
  printSection('Warnings', overall.warnings);
  printSection('Info', overall.infos);

  console.log('\nSummary');
  console.log(`  Errors: ${overall.errors.length}`);
  console.log(`  Warnings: ${overall.warnings.length}`);
  console.log(`  Info: ${overall.infos.length}`);

  if (overall.errors.length > 0) {
    console.log('\nResult: FAILED');
    process.exit(1);
  }

  console.log('\nResult: PASSED');
  process.exit(0);
}

run().catch(async (error) => {
  console.error('\nHRIS Production DB Health Check');
  console.error(`  - Fatal error: ${error.message}`);

  try {
    await mongoose.disconnect();
  } catch {}

  process.exit(1);
});
