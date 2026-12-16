import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['**/dist/**', '**/coverage/**', '**/.vite/**'] },
  js.configs.recommended,
  {
    files: ['backend/**/*.js', '*.config.js', 'frontend/vite.config.js'],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    files: ['frontend/{src,tests}/**/*.{js,jsx}'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
];
