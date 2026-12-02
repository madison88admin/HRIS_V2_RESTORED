import { describe, it, expect, vi, afterEach } from 'vitest'
import User from '../../modules/auth/user.model.js'
import { getEmployees } from '../../modules/employees/employees.service.js'

describe('employee directory stable pagination', () => {
  afterEach(() => vi.restoreAllMocks())
  async function run(query) {
    const chain = {select:vi.fn(),sort:vi.fn(),skip:vi.fn(),limit:vi.fn(),lean:vi.fn().mockResolvedValue([])}
    for(const key of ['select','sort','skip','limit']) chain[key].mockReturnValue(chain)
    vi.spyOn(User,'find').mockReturnValue(chain)
    vi.spyOn(User,'countDocuments').mockResolvedValue(0)
    vi.spyOn(User,'distinct').mockResolvedValue([])
    await getEmployees(query)
    return chain
  }
  it('adds a deterministic ID tie-break to default creation-time sorting', async () => {
    const q = await run({page:2,limit:100})
    expect(q.sort).toHaveBeenCalledWith({createdAt:-1,_id:-1})
    expect(q.skip).toHaveBeenCalledWith(100)
    expect(q.limit).toHaveBeenCalledWith(100)
  })
  it('preserves the server per-page cap and requested valid sort', async () => {
    const q = await run({limit:500,sortBy:'personalInfo.lastName',sortOrder:'asc'})
    expect(q.sort).toHaveBeenCalledWith({'personalInfo.lastName':1,_id:1})
    expect(q.limit).toHaveBeenCalledWith(100)
  })
})
