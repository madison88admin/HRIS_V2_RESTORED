import { describe, it, expect, vi } from 'vitest';
import { fetchEmployeeDirectory } from '../../utils/employeeDirectory';

const rows = (start, count) => Array.from({ length: count }, (_, i) => ({ _id: `synthetic-${start + i}`, email: `employee${start + i}@example.test` }));
const response = (employees, total, page, hasNextPage) => ({ data: { success: true, data: { employees, pagination: { total, page, hasNextPage } } } });
describe('fetchEmployeeDirectory', () => {
  it('loads employees beyond the server cap of 100', async () => {
    const api = { get: vi.fn().mockResolvedValueOnce(response(rows(0,100),107,1,true)).mockResolvedValueOnce(response(rows(100,7),107,2,false)) };
    const data = await fetchEmployeeDirectory(api);
    expect(data).toHaveLength(107); expect(data[106]._id).toBe('synthetic-106');
    expect(api.get.mock.calls[1][1].params).toMatchObject({ page:2, limit:100 });
  });
  it('supports more than two pages', async () => {
    const api = { get: vi.fn().mockResolvedValueOnce(response(rows(0,100),205,1,true)).mockResolvedValueOnce(response(rows(100,100),205,2,true)).mockResolvedValueOnce(response(rows(200,5),205,3,false)) };
    expect(await fetchEmployeeDirectory(api)).toHaveLength(205);
  });
  it('handles an empty directory', async () => { expect(await fetchEmployeeDirectory({get:vi.fn().mockResolvedValue(response([],0,1,false))})).toEqual([]); });
  it('retains filters but owns paging controls', async () => {
    const api = {get:vi.fn().mockResolvedValue(response(rows(0,1),1,1,false))};
    await fetchEmployeeDirectory(api,{department:'Synthetic IT',page:99,limit:500});
    expect(api.get.mock.calls[0][1].params).toMatchObject({department:'Synthetic IT',page:1,limit:100});
  });
  it('rejects duplicate IDs across pages instead of silently losing employees', async () => {
    const api = {get:vi.fn().mockResolvedValueOnce(response(rows(0,100),101,1,true)).mockResolvedValueOnce(response(rows(99,1),101,2,false))};
    await expect(fetchEmployeeDirectory(api)).rejects.toThrow('Duplicate');
  });
  it('rejects changed totals during paging', async () => {
    const api = {get:vi.fn().mockResolvedValueOnce(response(rows(0,100),101,1,true)).mockResolvedValueOnce(response(rows(100,2),102,2,false))};
    await expect(fetchEmployeeDirectory(api)).rejects.toThrow('changed');
  });
  it('rejects a partial directory falsely marked complete', async () => { await expect(fetchEmployeeDirectory({get:vi.fn().mockResolvedValue(response(rows(0,1),5,1,false))})).rejects.toThrow('incomplete'); });
  it('rejects missing pagination metadata', async () => { await expect(fetchEmployeeDirectory({get:vi.fn().mockResolvedValue({data:{employees:rows(0,1)}})})).rejects.toThrow('Invalid'); });
  it('rejects a server repeating the wrong page', async () => { await expect(fetchEmployeeDirectory({get:vi.fn().mockResolvedValue(response([],1,7,true))})).rejects.toThrow('Invalid'); });
  it('propagates authorization failures without retrying', async () => { const api = {get:vi.fn().mockRejectedValue(new Error('Forbidden'))}; await expect(fetchEmployeeDirectory(api)).rejects.toThrow('Forbidden'); expect(api.get).toHaveBeenCalledTimes(1); });
});
