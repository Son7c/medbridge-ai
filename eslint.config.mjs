import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/test/**"],
    rules: {
      complexity: ["error", { max: 12 }],
      "max-depth": ["error", { max: 3 }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    ".stryker-tmp/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
    ".agent/**",
    ".agents/**",
    ".gemini/**",
    ".impeccable/**",
  ]),
]);

export default eslintConfig;
