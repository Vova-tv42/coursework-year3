import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "html",
  use: {
    browserName: "chromium",
    baseURL: "http://localhost:8090",
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "seed", testMatch: "seed.setup.ts" },
    { name: "e2e", dependencies: ["seed"] },
  ],
});
