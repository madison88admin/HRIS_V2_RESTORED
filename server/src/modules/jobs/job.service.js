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
      .populate('postedBy', 'email personalInfo.givenName personalInfo.lastName role')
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
      .populate('postedBy', 'email personalInfo.givenName personalInfo.lastName role')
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
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    // Applicants hired this month with fallback: hiredAt -> updatedAt.
    const hiredThisMonthAgg = await Applicant.aggregate([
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
          effectiveHiredAt: { $gte: monthStart, $lt: nextMonthStart },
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
          hiredThisMonth: { $sum: 1 },
          avgDays: { $avg: '$daysToHire' },
        },
      },
    ]);

    const hiredThisMonth = hiredThisMonthAgg?.[0]?.hiredThisMonth || 0;
    const roundedAvg = hiredThisMonth > 0
      ? Math.round(hiredThisMonthAgg?.[0]?.avgDays || 0)
      : null;
    const avgTimeToHire = roundedAvg && roundedAvg >= 1 ? roundedAvg : null;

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
      avgTimeToHire,
      hiredThisMonth,
      openPositions,
    };
  } catch (error) {
    logger.error(`Error in getJobsOverviewMetrics: ${error.message}`);
    return {
      avgTimeToHire: null,
      hiredThisMonth: 0,
      openPositions: 0,
    };
  }
};

// Get single job by ID
export const getJobById = async (jobId) => {
  const job = await Job.findById(jobId)
    .populate('postedBy', 'email personalInfo.givenName personalInfo.lastName role');
  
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
  }).populate('postedBy', 'email personalInfo.givenName personalInfo.lastName role');
  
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
