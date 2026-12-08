import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.vitest.test.js"],
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 25000,
  },
});
