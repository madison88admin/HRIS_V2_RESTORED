import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB } from './config/db.js';
import { logger } from './utils/logger.js';
import { globalErrorHandler } from './middleware/error.js';
import { apiLimiter } from './middleware/rateLimiter.js';

// Import routes
import authRoutes from './modules/auth/auth.routes.js';
import jobRoutes from './modules/jobs/job.routes.js';
import applicationRoutes from './modules/applications/applications.routes.js';
import interviewRoutes from './modules/interviews/interviews.routes.js';
import employeeRoutes from './modules/employees/employees.routes.js';
import reportsRouter from './modules/reports/reports.routes.js';
import performanceRouter from './modules/performance/performance.routes.js';
import adminsRouter from './modules/admins/admins.routes.js';
import logsRouter from './modules/logs/logs.routes.js';
import requestRoutes from './modules/requests/requests.routes.js';
import uploadRouter from './modules/upload/upload.routes.js';
import announcementsRouter from './modules/announcements/announcements.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import inquiriesRoutes from './modules/inquiries/inquiries.routes.js';
import trainingRoutes from './modules/training/training.routes.js';
import offboardingRouter from './modules/offboarding/offboarding.routes.js';
import preEmploymentRoutes from './modules/preEmployment/preEmployment.routes.js';
import settingsRoutes from './modules/settings/settings.routes.js';
import onboardingRoutes from './modules/onboarding/onboarding.routes.js';
import onboardingSurveysRoutes from './modules/onboardingSurveys/onboardingSurveys.routes.js';
import complianceRoutes from './modules/compliance/compliance.routes.js';
import resourcesRoutes from './modules/resources/resources.routes.js';
import privacyRoutes from './modules/privacy/privacy.routes.js';
import bulkImportRoutes from './modules/bulk-import/bulk-import.routes.js';
import evaluatorRoutes from './modules/evaluators/evaluator.routes.js';

import { startTrainingExpiryJob } from './jobs/trainingExpiryJob.js';
import { startPerformanceReminderJob } from './jobs/performanceReminderJob.js';
import { startSLAMonitoringJob } from './jobs/slaMonitoringJob.js';
// Survey auto-assignment is disabled until the survey process is finalized.
// import { startSurveyAssignmentJob } from './jobs/surveyAssignmentJob.js';
import { startOnboardingPEScheduler } from './modules/onboarding/onboardingPEScheduler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
// When behind a proxy (Render, Netlify, etc.) trust the first proxy so Express
// can read correct client IPs from X-Forwarded-For. This is required for
// express-rate-limit to key requests correctly in production.
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

const normalizeOrigin = (origin) => String(origin || '').trim().replace(/\/$/, '');

const isAllowedNetlifyOrigin = (origin) => {
  try {
    const parsedUrl = new URL(origin);
    if (parsedUrl.protocol !== 'https:') return false;

    const hostname = parsedUrl.hostname.toLowerCase();
    return hostname === 'm88hris.netlify.app' || hostname.endsWith('.netlify.app');
  } catch {
    return false;
  }
};

const devOrigins = String(process.env.DEV_ORIGINS ?? '')
  .split(',')
  .map((origin) => normalizeOrigin(origin))
  .filter(Boolean);

const prodOrigins = `${process.env.FRONTEND_URL || ''},${process.env.FRONTEND_URLS || ''},${process.env.NETLIFY_URL || ''},${process.env.NETLIFY_SITE_URL || ''},https://m88hris.netlify.app`
  .split(',')
  .map((origin) => normalizeOrigin(origin))
  .filter(Boolean);

if (!process.env.BREVO_API_KEY) {
  logger.warn('BREVO_API_KEY is not set. Email notifications will fail until configured.');
}

if (!process.env.BREVO_SENDER_EMAIL) {
  logger.warn('BREVO_SENDER_EMAIL is not set. Using fallback sender in email utility.');
}

// Connect to MongoDB
connectDB()
  .then(async () => {
    logger.info('MongoDB connected successfully');
    startTrainingExpiryJob();
    startPerformanceReminderJob();
    startSLAMonitoringJob();
    // Survey auto-assignment is DISABLED until the survey process is finalized.
    // The job (src/jobs/surveyAssignmentJob.js) is kept on disk for later; it
    // silently pre-fills the 5 survey windows for new hires. Re-enable with:
    // startSurveyAssignmentJob();
    startOnboardingPEScheduler();
    // Initialize default privacy policy if none exists
    try {
      const privacyService = await import('./modules/privacy/privacy.service.js');
      await privacyService.ensureDefaultPolicy();
    } catch (err) {
      logger.error(`[Privacy] Failed to initialize default policy: ${err.message}`);
    }
  })
  .catch((err) => {
    logger.error(`Failed to connect to MongoDB: ${err?.message || err}`);
    // Do NOT exit the process here. connectDB() will retry.
  });

// Middleware
app.use(helmet());
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  },
  level: 6,
  threshold: 1024,
}));

// Static asset caching
app.use((req, res, next) => {
  // Don't cache index.html - it needs to be fresh for new deployments
  if (req.path === '/' || req.path === '/index.html') {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  }
  // Cache static assets with long max-age
  else if (req.path.match(/\.(css|js|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$/)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  next();
});

// CORS configuration - allow multiple localhost ports during development
const allowedOrigins = process.env.NODE_ENV === 'production'
  ? prodOrigins
  : devOrigins;

if (process.env.NODE_ENV === 'production' && allowedOrigins.length === 0) {
  logger.warn('No allowed CORS origins configured. Set FRONTEND_URL or FRONTEND_URLS.');
}

const corsOptions = {
  origin: (origin, callback) => {
    const normalizedOrigin = normalizeOrigin(origin);
    if (!origin || allowedOrigins.includes(normalizedOrigin) || isAllowedNetlifyOrigin(normalizedOrigin)) {
      callback(null, true);
    } else {
      logger.warn(`Blocked CORS origin: ${normalizedOrigin || 'unknown'}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

app.use(express.json());
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(morgan('dev', {
  skip: (req, res) => res.statusCode === 304,
}));
// Apply API rate limiter but skip health checks so synthetic monitoring isn't blocked
app.use((req, res, next) => {
  if (req.path === '/health') return next();
  return apiLimiter(req, res, next);
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/interviews', interviewRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/announcements', announcementsRouter);
app.use('/api/notifications', notificationRoutes);
app.use('/api/inquiries', inquiriesRoutes);
app.use('/api/training', trainingRoutes);
app.use('/api/offboarding', offboardingRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/performance', performanceRouter);
app.use('/api/admins', adminsRouter);
app.use('/api/logs', logsRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/requests', requestRoutes);
app.use('/api/pre-employment', preEmploymentRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/onboardingSurveys', onboardingSurveysRoutes);
app.use('/api/compliance', complianceRoutes);
app.use('/api/resources', resourcesRoutes);
app.use('/api/privacy', privacyRoutes);
app.use('/api/admin/bulk-import', bulkImportRoutes);
app.use('/api/evaluators', evaluatorRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler (must be last)
app.use(globalErrorHandler);

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => {
  logger.info(`Server running on ${HOST}:${PORT}`);
});

export default app;
