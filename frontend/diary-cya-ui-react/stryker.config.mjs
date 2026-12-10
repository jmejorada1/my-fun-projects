// Used by scripts/quality/mutation-report.sh, which passes the files to mutate in
// STRYKER_FILES (space-separated, relative to this directory).
const files = (process.env.STRYKER_FILES ?? '').split(' ').filter(Boolean);

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  // Stryker rewrites tsconfig.json through TypeScript's JS API, which
  // TypeScript 7 doesn't have. Nothing in it points outside the app, so a
  // missing file makes Stryker skip the rewrite.
  tsconfigFile: 'no-tsconfig-rewrite.json',
  mutate: files,
  coverageAnalysis: 'perTest',
  reporters: ['json', 'clear-text'],
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
};
