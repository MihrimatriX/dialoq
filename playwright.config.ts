import { defineConfig } from "@playwright/test";

const BACKEND_PORT = 3101;
const WEB_PORT = 8095;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;

/**
 * End-to-end tests: the real backend + the web build of the app, with two
 * browser users talking over real WebRTC (Chromium's fake microphone).
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: "retain-on-failure",
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
  webServer: [
    {
      command: "node -r ts-node/register/transpile-only src/index.ts",
      cwd: "backend",
      env: { PORT: String(BACKEND_PORT), HOST: "127.0.0.1" },
      url: `${BACKEND_URL}/status`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `node e2e/web-server.mjs ${WEB_PORT} ${BACKEND_URL}`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 600_000,
    },
  ],
});
