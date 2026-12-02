import {describe,it,expect,vi,afterEach} from 'vitest';
import {cycleDateKey,validSecondHalfException,getSecondHalfExceptionWindow} from '../../../../shared/peCycleException.mjs';
import {getAllowedEvaluationTypes} from '../../constants/peCriteria';
const grant=(patch={})=>({grantId:'synthetic-grant',employeeId:'synthetic-user',cycleYear:2026,evaluationType:'2nd-half',state:'active',validFrom:'2026-08-24',validTo:'2026-12-31',...patch});
describe('2026 second-half exception',()=>{
  afterEach(()=>vi.useRealTimers());
  it('permits only the approved employment window',()=>expect(validSecondHalfException(grant(),'synthetic-user','2026-08-24','2026-12-31')).toBe(true));
  it.each(['2026-07-01','2026-08-23'])('rejects dates before the allowed hire-date boundary %s',from=>expect(validSecondHalfException(grant(),'synthetic-user',from,'2026-12-31')).toBe(false));
  it.each([{cycleYear:2027},{state:'revoked'},{evaluationType:'1st-half'},{employeeId:'someone-else'},{validTo:'2027-12-31'},{grantId:''}])('rejects a mismatched/revoked grant %j',patch=>expect(validSecondHalfException(grant(patch),'synthetic-user','2026-08-24','2026-12-31')).toBe(false));
  it('rejects 2027 and reversed dates',()=>{expect(validSecondHalfException(grant(),'synthetic-user','2027-07-01','2027-12-31')).toBe(false);expect(validSecondHalfException(grant(),'synthetic-user','2026-12-31','2026-08-24')).toBe(false)});
  it('rejects invalid calendar dates',()=>{expect(cycleDateKey('2026-02-30')).toBe(null);expect(cycleDateKey('not-a-date')).toBe(null)});
  it('returns actual hire-bounded exception dates rather than July 1',()=>expect(getSecondHalfExceptionWindow({_id:'synthetic-user',peCycleExceptions:[grant()]},2026)).toEqual({periodFrom:'2026-08-24',periodTo:'2026-12-31',grantId:'synthetic-grant'}));
  it('does not expose the 2026 option in a different cycle year',()=>expect(getSecondHalfExceptionWindow({_id:'synthetic-user',peCycleExceptions:[grant()]},2027)).toBe(null));
  it('adds one explicit option without changing classification or monthly options',()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-26T00:00:00Z'));
    const employee={_id:'synthetic-user',classification:'Contractual',peCycleExceptions:[grant()]};
    const before=JSON.stringify(employee),options=getAllowedEvaluationTypes(employee);
    expect(options).toHaveLength(6);expect(options.filter(o=>o.value==='2nd-half')).toHaveLength(1);expect(options[0].value).toBe('1st-month');expect(JSON.stringify(employee)).toBe(before);
  });
  it('does not grant non-Regular employees an exception without server-issued metadata',()=>expect(getAllowedEvaluationTypes({classification:'Contractual'}).some(o=>o.value==='2nd-half')).toBe(false));
});
