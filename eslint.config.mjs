import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // The React Compiler reads a closure's dependencies (e.g. `x.y` in `() => load(x!.y)`) on
      // every render, so `x!` crashes while x is still null. Narrow with a check or `?.` instead.
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  // Tests aren't compiled by the React Compiler, and `find(...)!` is a fine way to say "must exist".
  { files: ["tests/**"], rules: { "@typescript-eslint/no-non-null-assertion": "off" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
