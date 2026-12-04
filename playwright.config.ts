import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // El tablero de medición usa su propio backend de prueba: playwright.measurement.config.ts.
  testIgnore: ['measurement-dashboard.spec.ts'],
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run build && npx cross-env PORT=3100 npm run start',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_TELEMETRY_DISABLED: '1',
      DISABLE_INTERNAL_BACKGROUND_REFRESH: '1',
      DISABLE_LIVE_SCRAPING: '1',
      ENABLE_ON_DEMAND_REFRESH: '0',
      // Las rutas de autenticación se simulan en cada prueba, sin cuentas reales.
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55440',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'e2e-public-key',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'e2e-public-key',
      SUPABASE_URL: 'http://127.0.0.1:55440',
      SUPABASE_SECRET_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      CRON_SECRET: '',
      CATALOG_REFRESH_CRON_SECRET: '',
      NEXT_PUBLIC_GA4_MEASUREMENT_ID: 'G-QA123456',
      E2E_STABLE_MODE: '1',
      CI_E2E: '1',
      SUPPORT_EMAIL: 'qa@example.test',
      // Activado como en producción (wrangler.jsonc) y en verify: con '0' fallaban ~22 pruebas de
      // Eneba en `npm run test:e2e`. Para probar el sitio sin el piloto: ENEBA_AFFILIATE_PILOT_ENABLED=0.
      ENEBA_AFFILIATE_PILOT_ENABLED: process.env.ENEBA_AFFILIATE_PILOT_ENABLED ?? '1',
    },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
      },
    },
  ],
});
