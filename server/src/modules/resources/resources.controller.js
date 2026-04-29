import { logActivity } from '../../middleware/activityLogger.js';
import * as resourcesService from './resources.service.js';

/**
 * Get all resources (role-based filtering applied in service)
 */
export const getAllResourcesController = async (req, res, next) => {
  try {
    const filters = {
      status: req.query.status,
      category: req.query.category,
      search: req.query.search,
    };

    const resources = await resourcesService.getAllResources(
      req.user.role,
      req.user.id,
      filters
    );

    res.status(200).json({
      success: true,
      data: resources,
      total: resources.length,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Download a resource file (authenticated users with access)
 */
export const downloadResourceController = async (req, res, next) => {
  try {
    const resource = await resourcesService.getResourceForDownload(
      req.params.id,
      req.user.role,
      req.user.id
    );

    // Redirect to the file URL for download
    res.redirect(resource.fileUrl);
  } catch (error) {
    next(error);
  }
};

/**
 * Create a new resource (admin/hr only)
 */
export const createResourceController = async (req, res, next) => {
  try {
    const resource = await resourcesService.createResource(req.body, req.user);
    logActivity(
      req,
      `Resource created: ${resource.title}`,
      'resource',
      resource._id
    );
    res.status(201).json({ success: true, data: resource });
  } catch (error) {
    next(error);
  }
};

/**
 * Update a resource (admin/hr only)
 */
export const updateResourceController = async (req, res, next) => {
  try {
    const updated = await resourcesService.updateResource(
      req.params.id,
      req.body,
      req.user
    );
    logActivity(
      req,
      `Resource updated: ${updated.title}`,
      'resource',
      updated._id
    );
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};

/**
 * Archive a resource (admin/hr only)
 */
export const archiveResourceController = async (req, res, next) => {
  try {
    const archived = await resourcesService.archiveResource(req.params.id);
    logActivity(req, `Resource archived: ${req.params.id}`, 'resource', req.params.id);
    res.status(200).json({ success: true, data: archived });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete a resource (admin/hr only)
 */
export const deleteResourceController = async (req, res, next) => {
  try {
    const deleted = await resourcesService.deleteResource(req.params.id);
    logActivity(req, `Resource deleted: ${req.params.id}`, 'resource', req.params.id);
    res.status(200).json({ success: true, data: deleted });
  } catch (error) {
    next(error);
  }
};
