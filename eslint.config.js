import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    // Co-located helpers and components are intentional.
    rules: {
      'react-refresh/only-export-components': 'off',
      // Leading-underscore names mark intentionally unused values.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // Server and build scripts use Node globals.
    files: ['server/**/*.{js,mjs}', 'scripts/**/*.js', 'vite.config.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    // Vendored animation components intentionally use refs during render.
    files: ['src/components/charts/**/*.{js,jsx}', 'src/features/assistant/ai-elements/**/*.{js,jsx}'],
    rules: {
      'react-hooks/refs': 'off',
    },
  },
  {
    // Allow the app's established fetch-on-mount effect pattern.
    files: ['src/**/*.{js,jsx}'],
    rules: {
      'react-hooks/set-state-in-effect': 'off',
    },
  },
])
