import { addHoursSkipWeekends } from '../utils/sla.js';

// Test the weekend skipping logic
console.log('Testing SLA weekend skipping logic...\n');

// Test 1: 24 hours (1 business day) starting Monday 9:50 AM
const test1Start = new Date('2026-07-27T09:50:00'); // Monday (day 1)
const test1Due = addHoursSkipWeekends(test1Start, 24);
console.log('Test 1: 24 hours from Monday 9:50 AM');
console.log('  Start:', test1Start.toLocaleString('en-PH'), '(Day:', test1Start.getDay(), ')');
console.log('  Due:', test1Due.toLocaleString('en-PH'), '(Day:', test1Due.getDay(), ')');
console.log('  Expected: Tuesday 9:50 AM (Day: 2)');
console.log('  Pass:', test1Due.getDay() === 2 && test1Due.getHours() === 9 ? '✅' : '❌');
console.log();

// Test 2: 42 hours starting Monday 9:50 AM
const test2Start = new Date('2026-07-27T09:50:00'); // Monday (day 1)
const test2Due = addHoursSkipWeekends(test2Start, 42);
console.log('Test 2: 42 hours from Monday 9:50 AM');
console.log('  Start:', test2Start.toLocaleString('en-PH'), '(Day:', test2Start.getDay(), ')');
console.log('  Due:', test2Due.toLocaleString('en-PH'), '(Day:', test2Due.getDay(), ')');
console.log('  Expected: Wednesday 3:50 AM (Day: 3)');
console.log('  Pass:', test2Due.getDay() === 3 && test2Due.getHours() === 3 ? '✅' : '❌');
console.log();

// Test 3: 72 hours starting Monday 9:50 AM
const test3Start = new Date('2026-07-27T09:50:00'); // Monday (day 1)
const test3Due = addHoursSkipWeekends(test3Start, 72);
console.log('Test 3: 72 hours from Monday 9:50 AM');
console.log('  Start:', test3Start.toLocaleString('en-PH'), '(Day:', test3Start.getDay(), ')');
console.log('  Due:', test3Due.toLocaleString('en-PH'), '(Day:', test3Due.getDay(), ')');
console.log('  Expected: Thursday 9:50 AM (Day: 4)');
console.log('  Pass:', test3Due.getDay() === 4 && test3Due.getHours() === 9 ? '✅' : '❌');
console.log();

// Test 4: 42 hours starting Friday 9:50 AM (skips weekend)
const test4Start = new Date('2026-07-31T09:50:00'); // Friday (day 5)
const test4Due = addHoursSkipWeekends(test4Start, 42);
console.log('Test 4: 42 hours from Friday 9:50 AM (skips weekend)');
console.log('  Start:', test4Start.toLocaleString('en-PH'), '(Day:', test4Start.getDay(), ')');
console.log('  Due:', test4Due.toLocaleString('en-PH'), '(Day:', test4Due.getDay(), ')');
console.log('  Expected: Tuesday 3:50 AM (Day: 2)');
console.log('  Pass:', test4Due.getDay() === 2 && test4Due.getHours() === 3 ? '✅' : '❌');
console.log();

// Test 5: 24 hours starting Saturday 9:50 AM (starts on weekend)
const test5Start = new Date('2026-08-01T09:50:00'); // Saturday (day 6)
const test5Due = addHoursSkipWeekends(test5Start, 24);
console.log('Test 5: 24 hours from Saturday 9:50 AM (starts on weekend)');
console.log('  Start:', test5Start.toLocaleString('en-PH'), '(Day:', test5Start.getDay(), ')');
console.log('  Due:', test5Due.toLocaleString('en-PH'), '(Day:', test5Due.getDay(), ')');
console.log('  Expected: Tuesday 9:50 AM (Day: 2)');
console.log('  Pass:', test5Due.getDay() === 2 && test5Due.getHours() === 9 ? '✅' : '❌');
console.log();

console.log('All tests completed!');
