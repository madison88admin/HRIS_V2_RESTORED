import {fileURLToPath} from 'node:url';
export default {
  resolve: {alias: {'@shared': fileURLToPath(new URL('../shared',import.meta.url))}},
  test: {
    environment: 'node',
    globals: true,
    threads: false,
    include: ['src/test/unit/performanceSummary.test.js', 'src/test/unit/buildPESteps.test.js', 'src/test/unit/employeeDirectory.test.js', 'src/test/unit/peCycleException.test.js'],
  },
};
