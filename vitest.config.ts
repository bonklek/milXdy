import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Temporary checkouts, generated fixtures and local review snapshots must not join workspace tests.
    exclude: [...configDefaults.exclude, 'tmp/**', 'internal/**'],
  },
});
