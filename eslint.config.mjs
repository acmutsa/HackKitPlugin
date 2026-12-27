import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig(
	globalIgnores([
		"**/{.next,.source,.turbo,.vinext,.wrangler,dist,out,playwright-report,test-results}/**",
		"experiments/**",
		"**/next-env.d.ts",
		"apps/demo/lib/generated/**",
		"apps/demo/worker/env.d.ts",
	]),
	{
		files: ["**/*.{js,mjs,cjs}"],
		extends: [js.configs.recommended],
		languageOptions: { globals: globals.node },
	},
	{
		files: ["**/*.{ts,tsx}"],
		extends: [js.configs.recommended, ts.configs.recommended],
		rules: {
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ argsIgnorePattern: "^_", ignoreRestSiblings: true },
			],
		},
	},
	// Playwright discovers fixtures through the first destructured argument.
	{
		files: ["e2e/support/fixtures.ts"],
		rules: {
			"no-empty-pattern": [
				"error",
				{ allowObjectPatternsAsParameters: true },
			],
		},
	},
);
