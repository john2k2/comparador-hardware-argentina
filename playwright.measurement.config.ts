import { defineConfig, devices } from '@playwright/test';

// Tablero de medición (/admin/seguimiento): necesita su propio backend de prueba en 3132/3133
// (scripts/measurement-fixture-server.mjs), así que no corre con la config base. Se borró en
// e34eaf2 por no tener script y la prueba quedó fallando en `npm run test:e2e`; se corre con
// `npm run test:e2e:measurement`.
export default defineConfig({
  testDir: './e2e', testMatch: 'measurement-dashboard.spec.ts', fullyParallel: false, workers: 1, timeout: 45_000,
  expect: { timeout: 10_000 },
  use: { baseURL: 'http://127.0.0.1:3132', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/measurement-fixture-server.mjs --build && node scripts/measurement-fixture-server.mjs', url: 'http://127.0.0.1:3132/auth', reuseExistingServer: false, timeout: 180_000 },
  projects: [{ name: 'measurement-chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
});
