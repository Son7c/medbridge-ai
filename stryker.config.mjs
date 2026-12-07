const config = {
  packageManager: "npm",
  testRunner: "vitest",
  coverageAnalysis: "perTest",
  ignoreStatic: true,
  mutate: ["src/engine/verificationEngine.ts"],
  vitest: {
    configFile: "vitest.config.mts",
  },
  reporters: ["clear-text", "progress"],
  thresholds: {
    high: 90,
    low: 85,
    break: 85,
  },
  tempDirName: ".stryker-tmp",
  cleanTempDir: "always",
};

export default config;
