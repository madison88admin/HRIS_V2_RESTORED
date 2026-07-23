import Job from './job.model.js';
import { logger } from '../../utils/logger.js';
import Applicant from '../applications/applicant.model.js';

// Helper: compute slotsFilled for a job
export const computeSlotsFilled = async (jobId) => {
  try {
    const count = await Applicant.countDocuments({
      jobId,
      $or: [{ stage: 'hired' }, { status: 'hired' }],
    });
    return count;
  } catch (error) {
    logger.error(`Error computing slotsFilled for ${jobId}: ${error.message}`);
    return 0;
  }
};

// Create a new job posting
export const createJob = async (jobData) => {
  const job = new Job(jobData);
  await job.save();
  return job;
};

// Get all public/active jobs (for public job board)
export const getPublicJobs = async (filters = {}) => {
  try {
    const query = { status: 'active' };
    
    if (filters.department) {
      query.department = filters.department;
    }
    if (filters.search) {
      query.$or = [
        { title: { $regex: filters.search, $options: 'i' } },
        { description: { $regex: filters.search, $options: 'i' } },
      ];
    }

    const jobs = await Job.find(query)
      .populate('postedBy', 'email personalInfo.firstName personalInfo.lastName role')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const jobsWithFilled = await Promise.all(
      (jobs || []).map(async (job) => ({
        ...job,
        slotsFilled: await computeSlotsFilled(job._id),
      }))
    );

    return jobsWithFilled.filter((job) => {
      const totalSlots = Number(job.slots) || 0;
      const filledSlots = Number(job.slotsFilled) || 0;
      return totalSlots > 0 && filledSlots < totalSlots;
    });
  } catch (error) {
    logger.error(`Error in getPublicJobs: ${error.message}`);
    return []; // Return empty array on error instead of throwing
  }
};

// Get all jobs (admin view - includes drafts, paused, etc)
export const getAllJobs = async (adminId) => {
  try {
    const jobs = await Job.find()
      .populate('postedBy', 'email personalInfo.firstName personalInfo.lastName role')
      .sort({ createdAt: -1 });
    
    // Compute slotsFilled for each job
    const jobsWithFilled = await Promise.all(
      (jobs || []).map(async (job) => {
        const jobObj = job.toObject ? job.toObject() : job;
        const slotsFilled = await computeSlotsFilled(job._id);
        const totalSlots = Number(jobObj.slots) || 0;
        const shouldClose = totalSlots > 0 && slotsFilled >= totalSlots;

        jobObj.slotsFilled = slotsFilled;

        if (shouldClose) {
          if (jobObj.status !== 'closed') {
            const closedAt = jobObj.closedAt || new Date();
            jobObj.status = 'closed';
            jobObj.closedAt = closedAt;

            Job.findByIdAndUpdate(
              job._id,
              { status: 'closed', closedAt, slotsFilled },
              { new: false }
            ).catch((error) => {
              logger.error(`Auto-close sync failed for ${job._id}: ${error.message}`);
            });
          } else {
            Job.findByIdAndUpdate(job._id, { slotsFilled }, { new: false }).catch((error) => {
              logger.error(`slotsFilled sync failed for ${job._id}: ${error.message}`);
            });
          }
        }

        return jobObj;
      })
    );
    
    return jobsWithFilled;
  } catch (error) {
    logger.error(`Error in getAllJobs: ${error.message}`);
    return []; // Return empty array on error instead of throwing
  }
};

// Get lightweight jobs overview metrics for AdminJobs card
export const getJobsOverviewMetrics = async () => {
  try {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-11

    // Helper: compute metrics for a period
    const computePeriodMetrics = async (startMonth, endMonth, year) => {
      const periodStart = new Date(year, startMonth, 1);
      const periodEnd = new Date(year, endMonth + 1, 1);

      const metricsAgg = await Applicant.aggregate([
        {
          $match: {
            $or: [{ stage: 'hired' }, { status: 'hired' }],
            createdAt: { $exists: true },
          },
        },
        {
          $addFields: {
            effectiveHiredAt: { $ifNull: ['$hiredAt', '$updatedAt'] },
          },
        },
        {
          $match: {
            effectiveHiredAt: { $gte: periodStart, $lt: periodEnd },
          },
        },
        {
          $project: {
            daysToHire: {
              $divide: [
                { $subtract: ['$effectiveHiredAt', '$createdAt'] },
                1000 * 60 * 60 * 24,
              ],
            },
          },
        },
        {
          $group: {
            _id: null,
            hired: { $sum: 1 },
            avgDays: { $avg: '$daysToHire' },
          },
        },
      ]);

      const hired = metricsAgg?.[0]?.hired || 0;
      const avgDays = hired > 0 ? Math.round(metricsAgg?.[0]?.avgDays || 0) : null;
      const avgTimeToHire = hired > 0 ? (Number.isFinite(avgDays) ? avgDays : 0) : null;

      return { hired, avgTimeToHire };
    };

    // Get metrics for Jan-Jun and July-Dec
    const h1Metrics = await computePeriodMetrics(0, 5, currentYear); // Jan-Jun
    const h2Metrics = await computePeriodMetrics(6, 11, currentYear); // July-Dec

    // Get active jobs and open positions
    const activeJobs = await Job.find({ status: 'active' })
      .select('_id slots')
      .lean();

    const activeJobIds = activeJobs.map((job) => job._id);
    const hiredByJob = await Applicant.aggregate([
      {
        $match: {
          $or: [{ stage: 'hired' }, { status: 'hired' }],
          jobId: { $in: activeJobIds },
        },
      },
      {
        $group: {
          _id: '$jobId',
          slotsFilled: { $sum: 1 },
        },
      },
    ]);

    const filledMap = new Map(
      hiredByJob.map((item) => [String(item._id), item.slotsFilled || 0])
    );

    const openPositions = activeJobs.reduce((count, job) => {
      const totalSlots = Number(job.slots) || 0;
      const slotsFilled = filledMap.get(String(job._id)) || 0;
      return slotsFilled < totalSlots ? count + 1 : count;
    }, 0);

    return {
      h1: {
        period: 'Jan–Jun',
        year: currentYear,
        hired: h1Metrics.hired,
        avgTimeToHire: h1Metrics.avgTimeToHire,
      },
      h2: {
        period: 'July–Dec',
        year: currentYear,
        hired: h2Metrics.hired,
        avgTimeToHire: h2Metrics.avgTimeToHire,
      },
      openPositions,
    };
  } catch (error) {
    logger.error(`Error in getJobsOverviewMetrics: ${error.message}`);
    return {
      h1: { period: 'Jan–Jun', year: new Date().getFullYear(), hired: 0, avgTimeToHire: null },
      h2: { period: 'July–Dec', year: new Date().getFullYear(), hired: 0, avgTimeToHire: null },
      openPositions: 0,
    };
  }
};

// Get single job by ID
export const getJobById = async (jobId) => {
  const job = await Job.findById(jobId)
    .populate('postedBy', 'email personalInfo.firstName personalInfo.lastName role');
  
  if (!job) {
    throw new Error('Job not found');
  }
  
  return job;
};

// Update job posting
export const updateJob = async (jobId, updateData) => {
  const job = await Job.findByIdAndUpdate(jobId, updateData, {
    new: true,
    runValidators: true,
  }).populate('postedBy', 'email personalInfo.firstName personalInfo.lastName role');
  
  if (!job) {
    throw new Error('Job not found');
  }
  
  return job;
};

// Delete job posting
export const deleteJob = async (jobId) => {
  const job = await Job.findByIdAndDelete(jobId);
  
  if (!job) {
    throw new Error('Job not found');
  }
  
  return job;
};

// Change job status (draft → active, active → closed, etc)
export const updateJobStatus = async (jobId, newStatus) => {
  const validStatuses = ['draft', 'active', 'paused', 'closed'];
  
  if (!validStatuses.includes(newStatus)) {
    throw new Error(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
  }
  
  const job = await Job.findByIdAndUpdate(
    jobId,
    {
      status: newStatus,
      ...(newStatus === 'closed' && { closedAt: new Date() }),
    },
    { new: true, runValidators: true }
  ).populate('postedBy', 'firstName lastName email');
  
  if (!job) {
    throw new Error('Job not found');
  }
  
  return job;
};
