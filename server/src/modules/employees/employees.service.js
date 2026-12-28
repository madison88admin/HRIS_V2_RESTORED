import User from '../auth/user.model.js';
import mongoose from 'mongoose';
import { attachEmployeeCycleExceptions } from '../performance/peCycleEligibility.service.js';
import { EMPLOYMENT_COUNTRY_VALUES, EMPLOYMENT_STATUS_VALUES } from '../auth/user.model.js';
import { encrypt, decrypt } from '../../utils/encrypt.js';
import { logger } from '../../utils/logger.js';
import { getSupabaseClient } from '../../config/supabase.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const maybeDecrypt = (value) => {
  if (!value || typeof value !== 'string') {
    return value;
  }
  return value.includes(':') ? decrypt(value) : value;
};

const decryptSensitiveFields = (employeeDoc) => {
  const employee = employeeDoc?.toObject ? employeeDoc.toObject() : { ...employeeDoc };

  if (!employee) {
    return employee;
  }

  if (employee.governmentIds) {
    employee.governmentIds = {
      ...employee.governmentIds,
      ssn: maybeDecrypt(employee.governmentIds.ssn),
      tin: maybeDecrypt(employee.governmentIds.tin),
      sss: maybeDecrypt(employee.governmentIds.sss),
      pagIbig: maybeDecrypt(employee.governmentIds.pagIbig),
      philhealth: maybeDecrypt(employee.governmentIds.philhealth),
    };
  }

  if (employee.payrollInfo) {
    employee.payrollInfo = {
      ...employee.payrollInfo,
      accountNumber: maybeDecrypt(employee.payrollInfo.accountNumber),
    };
  }

  if (employee.personalInfo) {
    employee.personalInfo = {
      ...employee.personalInfo,
      dateOfBirth: maybeDecrypt(employee.personalInfo.dateOfBirth),
    };
  }

  if (employee.contactInfo) {
    employee.contactInfo = {
      ...employee.contactInfo,
      mainContactNo: maybeDecrypt(employee.contactInfo.mainContactNo),
      emergencyContactNo: maybeDecrypt(employee.contactInfo.emergencyContactNo),
    };
  }

  if (employee.emergencyContact) {
    employee.emergencyContact = {
      ...employee.emergencyContact,
      contact: maybeDecrypt(employee.emergencyContact.contact),
    };
  }

  return employee;
};

const normalizeEmployeeShape = (employeeDoc) => {
  const employee = decryptSensitiveFields(employeeDoc);

  if (!employee) {
    return employee;
  }

  const firstName = employee?.personalInfo?.firstName || '';
  const lastName = employee?.personalInfo?.lastName || '';

  employee.personalInfo = {
    ...employee.personalInfo,
    firstName,
    lastName,
    fullName: employee?.personalInfo?.fullName || `${firstName} ${lastName}`.trim(),
  };

  employee.employmentInfo = {
    ...(employee.employmentInfo || {}),
    department: employee?.employmentInfo?.department || employee?.department || '',
    position: employee?.employmentInfo?.position || employee?.positionTitle || '',
    classification: employee?.employmentInfo?.classification || employee?.classification || '',
    hireDate: employee?.employmentInfo?.hireDate || employee?.dateOfEmployment || null,
  };

  employee.department = employee.department || employee.employmentInfo.department || '';
  employee.positionTitle = employee.positionTitle || employee.employmentInfo.position || '';
  employee.classification = employee.classification || employee.employmentInfo.classification || '';
  employee.dateOfEmployment = employee.dateOfEmployment || employee.employmentInfo.hireDate || null;

  return employee;
};

export const getEmployees = async (query = {}) => {
  try {
    const {
      search = '',
      department = '',
      status = '',
      employmentType = '',
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;

    // Build filter
    // Include regular employees (role: 'employee') AND promoted employees (isFormerEmployee: true)
    // This ensures promoted employees still appear in Employee Records for PE creation and management
    const filter = {
      $or: [
        { role: 'employee' },
        { isFormerEmployee: true }
      ]
    };
    // Archived records are hidden from the active employee list by default.
    // HR can request them explicitly for audit/history with includeArchived=true.
    if (String(query.includeArchived).toLowerCase() !== 'true') {
      filter.isArchived = { $ne: true };
    }

    if (department && department !== 'All Departments') {
      filter.$and = [
        { $or: filter.$or },
        {
          $or: [
            { 'employmentInfo.department': department },
            { department },
          ]
        }
      ];
      delete filter.$or;
    }

    if (status && status !== 'All Statuses') {
      const lowerStatus = String(status).toLowerCase();
      if (lowerStatus === 'active') {
        filter.isActive = true;
      } else if (lowerStatus === 'inactive') {
        filter.isActive = false;
      } else if (lowerStatus === 'terminated') {
        filter.terminatedAt = { $exists: true, $ne: null };
      } else {
        filter.status = status;
      }
    }

    if (employmentType && employmentType !== 'All Types') {
      const employmentTypeFilter = [
        { 'employmentInfo.classification': employmentType },
        { classification: employmentType },
        { employmentType },
      ];

      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: employmentTypeFilter }];
        delete filter.$or;
      } else {
        filter.$or = employmentTypeFilter;
      }
    }

    if (query.employmentStatus) {
      // Validated against the model enum — if a new status is added to user.model.js,
      // this guard updates automatically via the imported EMPLOYMENT_STATUS_VALUES constant.
      if (EMPLOYMENT_STATUS_VALUES.includes(query.employmentStatus)) {
        filter.employmentStatus = query.employmentStatus;
      }
      // Invalid values are silently ignored — returns all employees without the filter
    }

    // Text search - name or email
    if (search && search.trim() !== '') {
      const searchTerm = search.trim();
      const textFilter = [
        { 'personalInfo.firstName': { $regex: searchTerm, $options: 'i' } },
        { 'personalInfo.lastName': { $regex: searchTerm, $options: 'i' } },
        { 'personalInfo.fullName': { $regex: searchTerm, $options: 'i' } },
        { email: { $regex: searchTerm, $options: 'i' } },
        { 'contactInfo.companyEmail': { $regex: searchTerm, $options: 'i' } },
        { 'employmentInfo.department': { $regex: searchTerm, $options: 'i' } },
        { department: { $regex: searchTerm, $options: 'i' } },
        { 'employmentInfo.position': { $regex: searchTerm, $options: 'i' } },
        { positionTitle: { $regex: searchTerm, $options: 'i' } },
      ];

      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: textFilter }];
        delete filter.$or;
      } else {
        filter.$or = textFilter;
      }
    }

    // Pagination
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNum - 1) * limitNum;

    // Sort
    const allowedSortFields = [
      'createdAt',
      'personalInfo.lastName',
      'personalInfo.firstName',
      'employmentInfo.department',
      'department',
      'employmentInfo.position',
      'positionTitle',
      'employmentInfo.hireDate',
      'dateOfEmployment',
      'status',
    ];
    const safeSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'personalInfo.lastName';
    const safeSortOrder = sortOrder === 'asc' ? 1 : -1;

    const [employeesRaw, total] = await Promise.all([
      User.find(filter)
        .select(
          '_id personalInfo.firstName personalInfo.lastName personalInfo.fullName ' +
          'email contactInfo.companyEmail companyEmail department positionTitle employmentType classification ' +
          'status isActive isArchived isVerified employmentStatus profilePicUrl avatarUrl dateOfEmployment employmentInfo createdAt terminatedAt nopa.regularizationDate ' +
          'isEvaluator isLeadershipRole evaluatorAssignment'
        )
        // Never select password, govIds, or payroll in list view
        .sort({ [safeSortBy]: safeSortOrder, _id: safeSortOrder })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      User.countDocuments(filter),
    ]);

    // Normalize row payload for frontend compatibility
    const employees = employeesRaw.map((emp) => {
      const firstName = emp?.personalInfo?.firstName || '';
      const lastName = emp?.personalInfo?.lastName || '';
      const fullName = emp?.personalInfo?.fullName || `${firstName} ${lastName}`.trim();

      let normalizedStatus = emp?.status;
      if (!normalizedStatus) {
        if (emp?.terminatedAt) normalizedStatus = 'terminated';
        else normalizedStatus = emp?.isActive ? 'active' : 'inactive';
      }

      return {
        ...emp,
        employmentInfo: {
          ...(emp.employmentInfo || {}),
          department: emp?.employmentInfo?.department || emp?.department || '',
          position: emp?.employmentInfo?.position || emp?.positionTitle || '',
          classification: emp?.employmentInfo?.classification || emp?.classification || '',
          hireDate: emp?.employmentInfo?.hireDate || emp?.dateOfEmployment || null,
        },
        personalInfo: {
          ...emp.personalInfo,
          firstName,
          lastName,
          fullName,
        },
        companyEmail: emp?.contactInfo?.companyEmail || emp?.companyEmail || null,
        avatarUrl: emp?.avatarUrl || emp?.profilePicUrl || null,
        employmentType: emp?.employmentType || emp?.classification || null,
        employmentStatus: emp?.employmentStatus || null,
        regularizationDate: emp?.nopa?.regularizationDate || null,
        status: normalizedStatus,
      };
    });

    // Get unique departments for filter dropdown
    // Include both regular employees and promoted employees
    const [legacyDepartments, canonicalDepartments] = await Promise.all([
      User.distinct('department', {
        $or: [
          { role: 'employee' },
          { isFormerEmployee: true }
        ],
        department: { $exists: true, $nin: [null, ''] },
      }),
      User.distinct('employmentInfo.department', {
        $or: [
          { role: 'employee' },
          { isFormerEmployee: true }
        ],
        'employmentInfo.department': { $exists: true, $nin: [null, ''] },
      }),
    ]);

    const departments = Array.from(new Set([...(legacyDepartments || []), ...(canonicalDepartments || [])]));

    const employeesWithCycleExceptions = await attachEmployeeCycleExceptions(mongoose.connection.db, employees);
    const totalPages = Math.ceil(total / limitNum);

    return {
      employees: employeesWithCycleExceptions,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1,
      },
      meta: {
        departments: departments.sort(),
      },
    };
  } catch (error) {
    logger.error(`getEmployees error: ${error.message}`);
    throw error;
  }
};

export const getEmployeeById = async (id) => {
  try {
    const employee = await User.findById(id).select('-password');

    if (!employee) {
      throw createError(404, 'User not found');
    }

    return normalizeEmployeeShape(employee);
  } catch (error) {
    logger.error(`Get employee by id error: ${error.message}`);
    throw error;
  }
};

export const updateCountryOfEmployment = async (employeeId, countryOfEmployment) => {
  if (!EMPLOYMENT_COUNTRY_VALUES.includes(countryOfEmployment)) {
    throw createError(400, `countryOfEmployment must be one of: ${EMPLOYMENT_COUNTRY_VALUES.join(', ')}`);
  }

  const employee = await User.findByIdAndUpdate(
    employeeId,
    { $set: { countryOfEmployment } },
    { new: true, runValidators: true }
  ).select('_id countryOfEmployment');

  if (!employee) throw createError(404, 'User not found');
  return { id: employee._id.toString(), countryOfEmployment: employee.countryOfEmployment };
};

export const bulkUpdateCountryOfEmployment = async (employeeIds, countryOfEmployment) => {
  if (!EMPLOYMENT_COUNTRY_VALUES.includes(countryOfEmployment)) {
    throw createError(400, `countryOfEmployment must be one of: ${EMPLOYMENT_COUNTRY_VALUES.join(', ')}`);
  }
  if (!Array.isArray(employeeIds) || employeeIds.length === 0 || employeeIds.length > 500) {
    throw createError(400, 'Select between 1 and 500 employees');
  }

  const ids = employeeIds.map((id) => String(id));
  if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id)) || new Set(ids).size !== ids.length) {
    throw createError(400, 'Employee selection contains invalid or duplicate IDs');
  }

  const employees = await User.find({
    _id: { $in: ids },
    $or: [{ role: 'employee' }, { isFormerEmployee: true }],
  }).select('_id countryOfEmployment').lean();

  if (employees.length !== ids.length) {
    throw createError(404, 'One or more selected employee records could not be found');
  }

  const changedEmployees = employees.filter((employee) => employee.countryOfEmployment !== countryOfEmployment);
  if (changedEmployees.length > 0) {
    await User.updateMany(
      { _id: { $in: changedEmployees.map((employee) => employee._id) } },
      { $set: { countryOfEmployment } },
      { runValidators: true }
    );
  }

  return {
    selectedCount: ids.length,
    updatedCount: changedEmployees.length,
    unchangedCount: ids.length - changedEmployees.length,
    updatedIds: changedEmployees.map((employee) => employee._id.toString()),
    countryOfEmployment,
  };
};

export const updateOwnCountryOfEmployment = updateCountryOfEmployment;

export const updateEmployee = async (id, data = {}) => {
  try {
    const updateData = {};
    const allowedOnboardingStatuses = ['pending', 'in-progress', 'completed'];

    // Fetch existing employee to merge nested objects properly (don't overwrite partial updates)
    const existingEmployee = await User.findOne({ _id: id, role: { $in: ['employee', 'hr'] } });
    if (!existingEmployee) {
      throw createError(404, 'Employee not found');
    }

    const existingPersonalInfo = existingEmployee.personalInfo?.toObject?.() || existingEmployee.personalInfo || {};
    const existingContactInfo = existingEmployee.contactInfo?.toObject?.() || existingEmployee.contactInfo || {};
    const existingEmergencyContact = existingEmployee.emergencyContact?.toObject?.() || existingEmployee.emergencyContact || {};
    const existingHmoInfo = existingEmployee.hmoInfo?.toObject?.() || existingEmployee.hmoInfo || {};
    const existingGovernmentIds = existingEmployee.governmentIds?.toObject?.() || existingEmployee.governmentIds || {};
    const existingPayrollInfo = existingEmployee.payrollInfo?.toObject?.() || existingEmployee.payrollInfo || {};
    const existingEmploymentInfo = existingEmployee.employmentInfo?.toObject?.() || existingEmployee.employmentInfo || {};

    // Personal info
    if (data.personalInfo) {
      updateData.personalInfo = {
        ...existingPersonalInfo,
        firstName: data.personalInfo.firstName ?? existingPersonalInfo.firstName ?? '',
        middleName: data.personalInfo.middleName ?? existingPersonalInfo.middleName,
        lastName: data.personalInfo.lastName ?? existingPersonalInfo.lastName,
        suffix: data.personalInfo.suffix ?? existingPersonalInfo.suffix,
        dateOfBirth: data.personalInfo.dateOfBirth ?? data.personalInfo.birthdate ?? existingPersonalInfo.dateOfBirth,
        sex: data.personalInfo.sex ?? data.personalInfo.gender ?? existingPersonalInfo.sex,
        civilStatus: data.personalInfo.civilStatus ?? existingPersonalInfo.civilStatus,
        religion: data.personalInfo.religion ?? existingPersonalInfo.religion,
        nationality: data.personalInfo.nationality ?? existingPersonalInfo.nationality,
      };
    }

    // Contact
    if (data.contactInfo) {
      const incomingAddress = data.contactInfo.address || {};
      const existingAddress = existingContactInfo.address || {};

      updateData.contactInfo = {
        ...existingContactInfo,
        ...data.contactInfo,
        mainContactNo: data.contactInfo.mainContactNo ?? data.contactInfo.mainPhone ?? existingContactInfo.mainContactNo,
        emergencyContactNo: data.contactInfo.emergencyContactNo ?? data.contactInfo.altPhone ?? existingContactInfo.emergencyContactNo,
        address: {
          ...existingAddress,
          ...incomingAddress,
        },
      };
    }

    // Education
    if (data.education) updateData.education = data.education;

    // License / Licenses
    if (data.license) updateData.licenses = data.license;
    if (data.licenses) updateData.licenses = data.licenses;

    // Blood type
    if (data.bloodType !== undefined || data.bloodDonorConsent !== undefined) {
      updateData.hmoInfo = {
        ...existingHmoInfo,
        ...(updateData.hmoInfo || {}),
        ...(data.bloodType !== undefined ? { bloodType: data.bloodType } : {}),
        ...(data.bloodDonorConsent !== undefined ? { bloodDonationConsent: data.bloodDonorConsent } : {}),
      };
    }

    // Emergency contact
    if (data.emergencyContact) {
      const existingEmergencyAddress = existingEmergencyContact.address || {};
      const incomingEmergencyAddress = data.emergencyContact.address || {};

      updateData.emergencyContact = {
        ...existingEmergencyContact,
        ...data.emergencyContact,
        contact: data.emergencyContact.contact ?? data.emergencyContact.phone ?? existingEmergencyContact.contact,
        address: {
          ...existingEmergencyAddress,
          ...incomingEmergencyAddress,
        },
      };
    }

    // HMO
    if (data.hmoInfo) {
      updateData.hmoInfo = {
        ...existingHmoInfo,
        ...(updateData.hmoInfo || {}),
        ...data.hmoInfo,
      };
    }

    // Government IDs — encrypt before saving
    if (data.governmentIds) {
      const resolveEncrypted = (incomingValue, currentValue) => {
        if (incomingValue === undefined) return currentValue;
        if (!incomingValue) return '';
        return encrypt(incomingValue);
      };

      updateData.governmentIds = {
        ...existingGovernmentIds,
        ssn: resolveEncrypted(data.governmentIds.ssn, existingGovernmentIds.ssn),
        tin: resolveEncrypted(data.governmentIds.tin, existingGovernmentIds.tin),
        sss: resolveEncrypted(data.governmentIds.sss, existingGovernmentIds.sss),
        pagIbig: resolveEncrypted(data.governmentIds.pagIbig ?? data.governmentIds.hdmf, existingGovernmentIds.pagIbig),
        philhealth: resolveEncrypted(data.governmentIds.philhealth ?? data.governmentIds.philHealth, existingGovernmentIds.philhealth),
      };
    }

    // Payroll — encrypt accountNumber
    if (data.payrollInfo || data.bankDetails) {
      const payrollPayload = data.payrollInfo || data.bankDetails;

      updateData.payrollInfo = {
        ...existingPayrollInfo,
        ...payrollPayload,
        accountNumber: payrollPayload.accountNumber !== undefined
          ? (payrollPayload.accountNumber ? encrypt(payrollPayload.accountNumber) : '')
          : existingPayrollInfo.accountNumber,
      };
    }

    // Licenses
    if (data.licenses) updateData.licenses = data.licenses;

    // Employee self-service preferences
    if (data.notificationPreferences) {
      updateData.notificationPreferences = {
        announcements: data.notificationPreferences.announcements !== false,
        trainingReminders: data.notificationPreferences.trainingReminders !== false,
        hrUpdates: data.notificationPreferences.hrUpdates !== false,
      };
    }

    // Onboarding workflow status
    if (data.onboardingStatus !== undefined) {
      if (!allowedOnboardingStatuses.includes(data.onboardingStatus)) {
        throw createError(
          400,
          `Invalid onboardingStatus. Must be one of: ${allowedOnboardingStatuses.join(', ')}`
        );
      }
      updateData.onboardingStatus = data.onboardingStatus;
    }

    const employmentInfoFromFlatFields = {
      ...existingEmploymentInfo,
      ...(data.department ? { department: data.department } : {}),
      ...(data.position ? { position: data.position } : {}),
    };

    // Admin-only fields
    if (data.department) {
      updateData.department = data.department;
    }
    if (data.position) {
      updateData.positionTitle = data.position;
    }

    if (data.department || data.position) {
      updateData.employmentInfo = {
        ...(updateData.employmentInfo || {}),
        ...employmentInfoFromFlatFields,
      };
    }

    if (data.employmentInfo) {
      if (data.employmentInfo.department) {
        updateData.department = data.employmentInfo.department;
      }
      if (data.employmentInfo.position) {
        updateData.positionTitle = data.employmentInfo.position;
      }

      if (data.employmentInfo.classification) {
        updateData.classification = data.employmentInfo.classification;
      }

      if (data.employmentInfo.hireDate) {
        updateData.dateOfEmployment = data.employmentInfo.hireDate;
      }

      updateData.employmentInfo = {
        ...existingEmploymentInfo,
        ...(updateData.employmentInfo || {}),
        ...data.employmentInfo,
      };
    }

    const employee = await User.findOneAndUpdate(
      { _id: id, role: { $in: ['employee', 'hr'] } },
      { $set: updateData },
      { new: true, runValidators: true }
    ).select('-password');

    if (!employee) {
      throw createError(404, 'Employee not found');
    }

    return normalizeEmployeeShape(employee);
  } catch (error) {
    logger.error(`Update employee error: ${error.message}`);
    throw error;
  }
};

export const setEmployeeStatus = async (id, isActive) => {
  try {
    if (typeof isActive !== 'boolean') {
      throw createError(400, 'isActive must be boolean');
    }

    const employee = await User.findOneAndUpdate(
      { _id: id, role: 'employee' },
      { $set: { isActive } },
      { new: true }
    ).select('-password');

    if (!employee) {
      throw createError(404, 'Employee not found');
    }

    return employee;
  } catch (error) {
    logger.error(`Set employee status error: ${error.message}`);
    throw error;
  }
};

export const terminateEmployee = async (id) => {
  try {
    const employee = await User.findOneAndUpdate(
      { _id: id, role: 'employee' },
      { $set: { isActive: false, terminatedAt: new Date() } },
      { new: true }
    ).select('-password');

    if (!employee) {
      throw createError(404, 'Employee not found');
    }

    return employee;
  } catch (error) {
    logger.error(`Terminate employee error: ${error.message}`);
    throw error;
  }
};

export const updateEmployeeStatus = async (employeeId, newStatus, adminId, reason = '') => {
  try {
    const allowedStatuses = ['active', 'inactive', 'on-leave', 'terminated'];
    if (!allowedStatuses.includes(newStatus))
      throw createError(400, `Invalid status. Must be one of: ${allowedStatuses.join(', ')}`);

    // Employee Records also includes promoted former employees so their
    // history remains manageable. Keep the status action aligned with that
    // list, while excluding unrelated applicant/super-admin accounts.
    const employee = await User.findOne({
      _id: employeeId,
      $or: [
        { role: 'employee' },
        { role: { $in: ['admin', 'hr'] }, isFormerEmployee: true },
      ],
    });
    if (!employee)
      throw createError(404, 'Employee not found');

    const isAccessStatus = newStatus === 'active' || newStatus === 'inactive';
    const alreadyInRequestedState = isAccessStatus
      ? employee.isActive === (newStatus === 'active')
      : employee.status === newStatus;
    if (alreadyInRequestedState)
      throw createError(409, `Employee is already ${newStatus}`);

    if ((employee.status === 'terminated' || employee.terminatedAt) && newStatus !== 'terminated')
      throw createError(400, 'Cannot reactivate a terminated employee. A new hire must be initiated.');

    const update = {
      status: newStatus,
      isActive: newStatus === 'active',
    };

    if (newStatus === 'terminated') {
      update.terminatedAt = new Date();
    } else {
      update.terminatedAt = null;
    }

    await User.findByIdAndUpdate(employeeId, update);

    logger.info(
      `Employee ${employeeId} status changed to ${newStatus} by admin ${adminId}. Reason: ${reason || 'not provided'}`
    );

    return {
      employeeId,
      previousStatus: employee.status,
      newStatus,
      terminatedAt: update.terminatedAt ?? null,
    };
  } catch (error) {
    logger.error(`updateEmployeeStatus error: ${error.message}`);
    throw error;
  }
};

// ─── Document Management ────────────────────────────────────────────────────

export const uploadEmployeeDocument = async (employeeId, file, docType, label = '') => {
  try {
    const employee = await User.findOne({ _id: employeeId, role: 'employee' });
    if (!employee) throw createError(404, 'Employee not found');

    const timestamp = Date.now();
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = `${employeeId}/${docType}/${timestamp}-${safeName}`;

    const supabase = getSupabaseClient();
    const { error: uploadError } = await supabase.storage
      .from('employee-docs')
      .upload(filePath, file.buffer, {
        contentType: file.mimetype,
        upsert: false,
      });

    if (uploadError) throw createError(500, `Upload failed: ${uploadError.message}`);

    const { data: urlData } = supabase.storage.from('employee-docs').getPublicUrl(filePath);
    const documentUrl = urlData.publicUrl;

    const docRecord = {
      label:      label || docType,
      docType,
      url:        documentUrl,
      filePath,
      fileName:   file.originalname,
      fileSize:   file.size,
      mimeType:   file.mimetype,
      uploadedAt: new Date(),
    };

    await User.findByIdAndUpdate(employeeId, { $push: { documents: docRecord } });
    logger.info(`Document uploaded for employee ${employeeId}: ${docType} — ${file.originalname}`);
    return docRecord;
  } catch (error) {
    logger.error(`uploadEmployeeDocument error: ${error.message}`);
    throw error;
  }
};

export const deleteEmployeeDocument = async (employeeId, filePath) => {
  try {
    const employee = await User.findOne({ _id: employeeId, role: 'employee' });
    if (!employee) throw createError(404, 'Employee not found');

    const supabase = getSupabaseClient();
    const { error: deleteError } = await supabase.storage.from('employee-docs').remove([filePath]);
    if (deleteError) logger.warn(`Supabase delete warning for ${filePath}: ${deleteError.message}`);

    await User.findByIdAndUpdate(employeeId, { $pull: { documents: { filePath } } });
    logger.info(`Document deleted for employee ${employeeId}: ${filePath}`);
    return { deleted: true, filePath };
  } catch (error) {
    logger.error(`deleteEmployeeDocument error: ${error.message}`);
    throw error;
  }
};

export const getEmployeeDocuments = async (employeeId) => {
  try {
    const employee = await User.findOne({ _id: employeeId, role: 'employee' })
      .select('documents personalInfo.fullName email')
      .lean();
    if (!employee) throw createError(404, 'Employee not found');
    return { employeeId, documents: employee.documents ?? [] };
  } catch (error) {
    logger.error(`getEmployeeDocuments error: ${error.message}`);
    throw error;
  }
};

/**
 * Create Individual Development Plan (IDP) for employee
 * @param {String} employeeId
 * @param {Array} goals - IDP goals with structure: [{ goal, targetDate }, ...]
 * @param {String} createdBy - User ID who created the IDP
 * @returns {Object} IDP object
 */
export const createIDP = async (employeeId, goals = [], createdBy) => {
  try {
    if (!employeeId || !createdBy) {
      throw createError(400, 'employeeId and createdBy are required');
    }

    const user = await User.findById(employeeId);
    if (!user) throw createError(404, 'Employee not found');

    user.idp = {
      createdAt: new Date(),
      createdBy,
      goals: Array.isArray(goals)
        ? goals.map(g => ({
            goal: g.goal || '',
            targetDate: g.targetDate || null,
            status: 'pending',
          }))
        : [],
    };

    await user.save();
    logger.info(`IDP created for ${employeeId}`);
    return user.idp;
  } catch (error) {
    logger.error(`createIDP error: ${error.message}`);
    throw error;
  }
};

/**
 * Update a specific IDP goal
 * @param {String} employeeId
 * @param {Number} goalIndex - Index in goals array
 * @param {Object} updates - Partial goal updates
 * @returns {Object} updated goal
 */
export const updateIDPGoal = async (employeeId, goalIndex, updates) => {
  try {
    if (typeof goalIndex !== 'number' || goalIndex < 0) {
      throw createError(400, 'goalIndex must be a non-negative number');
    }

    const user = await User.findById(employeeId);
    if (!user) throw createError(404, 'Employee not found');
    if (!user.idp?.goals?.[goalIndex]) throw createError(404, 'Goal not found');

    const goal = user.idp.goals[goalIndex];
    if (updates.goal !== undefined) goal.goal = updates.goal;
    if (updates.targetDate !== undefined) goal.targetDate = updates.targetDate;
    if (updates.status !== undefined) goal.status = updates.status;

    await user.save();
    logger.info(`IDP goal ${goalIndex} updated for ${employeeId}`);
    return goal;
  } catch (error) {
    logger.error(`updateIDPGoal error: ${error.message}`);
    throw error;
  }
};

/**
 * Get IDP for employee
 * @param {String} employeeId
 * @returns {Object} IDP object or null
 */
export const getIDP = async (employeeId) => {
  try {
    const user = await User.findById(employeeId).select('idp');
    if (!user) throw createError(404, 'Employee not found');
    return user.idp || null;
  } catch (error) {
    logger.error(`getIDP error: ${error.message}`);
    throw error;
  }
};
