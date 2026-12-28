import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const pure = [
  'window',
  'document',
  'process',
  'fetch',
  'Date',
  'setTimeout',
  'setInterval',
  'crypto',
];

export default tseslint.config(
  { ignores: ['local/**', '**/dist/**', '**/node_modules/**', '**/.data/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  {
    files: ['packages/engine/src/**', 'packages/fees/src/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['node:*', 'preact*', '@pennytold/web*', '@pennytold/worlds*'],
        },
      ],
      'no-restricted-globals': ['error', ...pure],
    },
  },
);
