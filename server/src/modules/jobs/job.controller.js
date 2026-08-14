import * as jobService from './job.service.js';
import { logActivity } from '../../middleware/activityLogger.js';
import User from '../auth/user.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { logger } from '../../utils/logger.js';
import { clearCache } from '../../utils/cache.js';

// Smart GET /api/jobs — Returns all jobs if admin, active jobs if public
export const getSmartJobsController = async (req, res, next) => {
  try {
    const { search, department } = req.query;
    const isAdmin = req.user && ['admin', 'super-admin', 'hr'].includes(req.user.role);

    let jobs;
    if (isAdmin) {
      // Admin: return all jobs
      jobs = await jobService.getAllJobs(req.user?.id);
    } else {
      // Public: return active jobs only
      const filters = {};
      if (search) filters.search = search;
      if (department) filters.department = department;
      jobs = await jobService.getPublicJobs(filters);
    }

    res.status(200).json({
      success: true,
      count: jobs.length,
      data: jobs,
    });
  } catch (error) {
    next(error);
  }
};

// Create new job (admin only)
export const createJobController = async (req, res, next) => {
  try {
    const { title, department, slots, description, requirements, closingDate } = req.body;

    // Validation
    if (!title || !department) {
      return res.status(400).json({ error: 'Title and department are required' });
    }

    if (!closingDate) {
      return res.status(400).json({ error: 'Target closing date is required' });
    }

    const parsedClosingDate = new Date(closingDate);
    if (Number.isNaN(parsedClosingDate.getTime())) {
      return res.status(400).json({ error: 'Invalid closing date' });
    }

    const minClosingDate = new Date();
    minClosingDate.setHours(0, 0, 0, 0);
    minClosingDate.setDate(minClosingDate.getDate() + 14);
    if (parsedClosingDate < minClosingDate) {
      return res.status(400).json({ error: 'Target closing date must be at least 14 days from today' });
    }

    const jobData = {
      title,
      department,
      slots: slots || 1,
      description,
      requirements: requirements || [],
      closingDate: parsedClosingDate,
      postedBy: req.user.id,
      status: 'draft',
    };

    const job = await jobService.createJob(jobData);
    try {
      await logActivity(req, `Job created: ${job.title}`, 'job', job._id);
    } catch (logErr) {
      // Never allow logging to break the request
    }

    User.find({
      role: { $in: ['admin', 'super-admin', 'hr'] },
      isActive: true,
    }).select('_id').lean()
      .then((admins) =>
        Promise.allSettled(
          admins.map((admin) =>
            createNotification(
              admin._id,
              'job_created',
              'Job Created',
              `Job posting created: ${job.title}`,
              '/admin/jobs',
              `job_created_${job._id}_${admin._id}`
            )
          )
        )
      )
      .catch((err) => logger.error(`Job create notification failed: ${err.message}`));

    clearCache();
    res.status(201).json({
      success: true,
      message: 'Job posting created successfully',
      data: job,
    });
  } catch (error) {
    next(error);
  }
};

// Get all public jobs (no auth required)
export const getPublicJobsController = async (req, res, next) => {
  try {
    const { search, department } = req.query;

    const filters = {};
    if (search) filters.search = search;
    if (department) filters.department = department;

    const jobs = await jobService.getPublicJobs(filters);

    res.status(200).json({
      success: true,
      count: jobs.length,
      data: jobs,
    });
  } catch (error) {
    next(error);
  }
};

// Get all jobs - admin view (admin only)
export const getAllJobsController = async (req, res, next) => {
  try {
    const jobs = await jobService.getAllJobs(req.user.id);

    res.status(200).json({
      success: true,
      count: jobs.length,
      data: jobs,
    });
  } catch (error) {
    next(error);
  }
};

// Get jobs overview metrics for AdminJobs velocity card
export const getJobsOverviewController = async (req, res, next) => {
  try {
    const metrics = await jobService.getJobsOverviewMetrics();
    res.status(200).json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    next(error);
  }
};

// Get single job by ID (public)
export const getJobByIdController = async (req, res, next) => {
  try {
    const { id } = req.params;

    const job = await jobService.getJobById(id);

    res.status(200).json({
      success: true,
      data: job,
    });
  } catch (error) {
    if (error.message === 'Job not found') {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};

// Update job (admin only)
export const updateJobController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { closingDate, ...rest } = req.body;
    const hasClosingDate = typeof closingDate !== 'undefined' && closingDate !== '';

    if (hasClosingDate) {
      const parsedClosingDate = new Date(closingDate);
      if (Number.isNaN(parsedClosingDate.getTime())) {
        return res.status(400).json({ error: 'Invalid closing date' });
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (parsedClosingDate < today) {
        return res.status(400).json({ error: 'Target closing date must be a future date' });
      }
    }

    const updateData = {
      ...rest,
    };

    if (hasClosingDate) {
      updateData.closingDate = closingDate;
    }

    const job = await jobService.updateJob(id, updateData);
    try {
      await logActivity(req, `Job updated: ${job.title}`, 'job', job._id);
    } catch (logErr) {
      // Never allow logging to break the request
    }

    User.find({
      role: { $in: ['admin', 'super-admin', 'hr'] },
      isActive: true,
    }).select('_id').lean()
      .then((admins) =>
        Promise.allSettled(
          admins.map((admin) =>
            createNotification(
              admin._id,
              'job_updated',
              'Job Updated',
              `Job posting updated: ${job.title}`,
              '/admin/jobs',
              `job_updated_${job._id}_${admin._id}`
            )
          )
        )
      )
      .catch((err) => logger.error(`Job update notification failed: ${err.message}`));

    clearCache();
    res.status(200).json({
      success: true,
      message: 'Job updated successfully',
      data: job,
    });
  } catch (error) {
    if (error.message === 'Job not found') {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};

// Delete job (admin only)
export const deleteJobController = async (req, res, next) => {
  try {
    const { id } = req.params;

    const deletedJob = await jobService.getJobById(id);
    await jobService.deleteJob(id);
    try {
      await logActivity(req, `Job deleted: ${id}`, 'job', id);
    } catch (logErr) {
      // Never allow logging to break the request
    }

    User.find({
      role: { $in: ['admin', 'super-admin', 'hr'] },
      isActive: true,
    }).select('_id').lean()
      .then((admins) =>
        Promise.allSettled(
          admins.map((admin) =>
            createNotification(
              admin._id,
              'job_deleted',
              'Job Deleted',
              `Job posting deleted: ${deletedJob?.title || id}`,
              '/admin/jobs',
              `job_deleted_${id}_${admin._id}`
            )
          )
        )
      )
      .catch((err) => logger.error(`Job delete notification failed: ${err.message}`));

    clearCache();
    res.status(200).json({
      success: true,
      message: 'Job deleted successfully',
    });
  } catch (error) {
    if (error.message === 'Job not found') {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};

// Update job status (admin only)
export const updateJobStatusController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'Status is required' });
    }

    const job = await jobService.updateJobStatus(id, status);
    try {
      await logActivity(
        req,
        `Job status changed to ${status}: ${job.title}`,
        'job',
        job._id
      );
    } catch (logErr) {
      // Never allow logging to break the request
    }

    clearCache();
    res.status(200).json({
      success: true,
      message: `Job status updated to ${status}`,
      data: job,
    });
  } catch (error) {
    if (error.message.includes('Job not found')) {
      return res.status(404).json({ error: error.message });
    }
    if (error.message.includes('Invalid status')) {
      return res.status(400).json({ error: error.message });
    }
    next(error);
  }
};
