import { base } from '@innovo/config/eslint';

export default [...base, { ignores: ['apps/**', 'packages/**', 'docs/**', 'source-data/**'] }];
