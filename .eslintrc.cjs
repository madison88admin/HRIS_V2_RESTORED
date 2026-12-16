module.exports = {
  root: true,
  env: {
    browser: true,
    es2022: true,
    node: true,
  },
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  extends: ['eslint:recommended'],
  plugins: ['import'],
  globals: {
    after: 'readonly',
    afterAll: 'readonly',
    afterEach: 'readonly',
    before: 'readonly',
    beforeAll: 'readonly',
    beforeEach: 'readonly',
    describe: 'readonly',
    expect: 'readonly',
    it: 'readonly',
    test: 'readonly',
    vi: 'readonly',
  },
  rules: {
    // Keep correctness-oriented checks enabled while allowing established
    // legacy style patterns in the restored codebase to remain untouched.
    'no-unused-vars': 'off',
    'no-constant-condition': ['error', { checkLoops: false }],
    'no-control-regex': 'off',
    'no-extra-semi': 'off',
    'no-useless-escape': 'off',
    'no-case-declarations': 'off',
    'no-empty': 'off',
    'no-useless-catch': 'off',
  },
};
