import { base } from '@innovo/config/eslint';

/**
 * apps/api lint rules on top of the shared base (CONTRIBUTING.md §2b, §4, §5; ADR-0014).
 * Module boundaries and vendor-SDK confinement are checked by dependency-cruiser (`pnpm arch:check`).
 */
export default [
  ...base,
  { ignores: ['dist/**', 'src/database/generated/**', 'var/**'] },
  {
    // Nest modules are decorated classes without members (`@Module({...}) class X {}`) by design.
    // The parser options make `consistent-type-imports` keep value imports that decorator metadata needs (Nest DI).
    files: ['**/*.ts'],
    languageOptions: { parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true } },
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] },
  },
  {
    // CONTRIBUTING.md §2b: all configuration through validated env vars. Only src/platform/config reads process.env;
    // CLI tools outside the app (Prisma CLI, seed, build config) read their own variables.
    files: ['**/*.ts'],
    ignores: [
      'src/platform/config/**',
      'src/database/seed/**',
      'prisma.config.ts',
      'tsdown.config.ts',
      '**/*.test.ts',
      'test/**',
    ],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'process', property: 'env', message: 'Inject APP_CONFIG (src/platform/config) instead.' },
        { object: 'globalThis', property: 'fetch', message: 'Use an infrastructure adapter.' },
      ],
    },
  },
  {
    // CONTRIBUTING.md §5: business failures are typed domain errors (DomainError subclasses), never a bare Error.
    files: ['src/modules/**/domain/**/*.ts', 'src/modules/**/application/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "ThrowStatement > NewExpression[callee.name='Error']",
          message: 'Throw a typed DomainError subclass (CONTRIBUTING.md §5).',
        },
      ],
    },
  },
];
