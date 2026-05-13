import { getLogs, exportLogs } from './logs.service.js';

export const getLogsController = async (req, res, next) => {
  try {
    const { search, resource, resourceId, action, dateFrom, dateTo, page, limit } = req.query;
    const result = await getLogs(
      { search, resource, resourceId, action, dateFrom, dateTo },
      { page, limit }
    );

    res.status(200).json({
      success: true,
      data: result.data,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
    });
  } catch (error) {
    next(error);
  }
};

const escapeCsvValue = (value) => {
  if (value === null || value === undefined) return '';
  const str = String(value).replace(/"/g, '""');
  return `"${str}"`;
};

export const exportLogsController = async (req, res, next) => {
  try {
    const { search, resource, resourceId, action, dateFrom, dateTo } = req.query;
    const logs = await exportLogs({ search, resource, resourceId, action, dateFrom, dateTo });

    const headers = ['date', 'User', 'Role', 'Action', 'Resource', 'Details', 'IP'];
    const rows = logs.map((log) => [
      log.createdAt ? new Date(log.createdAt).toISOString() : '',
      log.userEmail || 'system',
      log.userRole || '',
      log.action || '',
      log.resource || '',
      log.details || '',
      log.ip || '',
    ]);

    const csv = [
      headers.join(','),
      ...rows.map((row) => row.map((value) => escapeCsvValue(value)).join(',')),
    ].join('\n');

    const today = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="activity-logs-${today}.csv"`);
    return res.status(200).send(csv);
  } catch (error) {
    next(error);
  }
};
