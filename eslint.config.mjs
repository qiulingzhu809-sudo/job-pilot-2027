import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'out/**', 'build/**', 'dist/**', '.wrangler/**', '.runtime/**', 'browser-worker/.runtime/**', 'outputs/**', 'public/pdf.worker.min.mjs', 'next-env.d.ts']),
  {
    files: ['scripts/test-*.cjs'],
    // These Node-only regression loaders execute transpiled CommonJS in a VM.
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);

export default eslintConfig;
