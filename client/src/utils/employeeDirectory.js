// The server caps each page at 100. A larger limit does not fetch the directory.
export async function fetchEmployeeDirectory(api, filters = {}) {
  const employees = [];
  const seen = new Set();
  let expectedTotal = null;
  for (let page = 1; page <= 1000; page += 1) {
    const response = await api.get('/employees', {
      params: { ...filters, sortBy: 'createdAt', sortOrder: 'desc', page, limit: 100 },
    });
    const payload = response.data?.data ?? response.data;
    const rows = payload?.employees;
    const pagination = payload?.pagination;
    if (!Array.isArray(rows) || !pagination || !Number.isSafeInteger(Number(pagination.total)) || Number(pagination.total) < 0 || Number(pagination.page) !== page) {
      throw new Error('Invalid employee directory response. Refresh before creating an evaluation.');
    }
    const total = Number(pagination.total);
    if (expectedTotal !== null && expectedTotal !== total) throw new Error('Employee directory changed during loading. Please refresh.');
    expectedTotal = total;
    for (const row of rows) {
      const id = String(row?._id ?? row?.id ?? '');
      if (!id || seen.has(id)) throw new Error('Duplicate or missing employee ID during loading. Please refresh.');
      seen.add(id);
      employees.push(row);
    }
    if (employees.length > total) throw new Error('Employee directory count does not reconcile. Please refresh.');
    if (employees.length === total) return employees;
    if (!rows.length || pagination.hasNextPage === false) throw new Error('Employee directory is incomplete. Please refresh.');
  }
  throw new Error('Employee directory exceeded the safe paging limit. Refine the filters.');
}
