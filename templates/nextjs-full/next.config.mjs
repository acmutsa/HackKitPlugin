/** @type {import('next').NextConfig} */
const nextConfig = {
	experimental: {
		optimizePackageImports: ["@hackkit/ui"],
		// SQL drivers load native modules and must execute through Node.
		serverComponentsExternalPackages: [
			"@mikro-orm/core",
			"@mikro-orm/sql",
			"@mikro-orm/sqlite",
			"@mikro-orm/libsql",
			"@mikro-orm/mysql",
			"@mikro-orm/postgresql",
			"@mikro-orm/migrations",
			"@a77ay/better-auth-mikro-orm",
			"jiti",
		],
	},
	// Core also exports synchronous React client helpers used during SSR.
	transpilePackages: [
		"@hackkit/core",
		"@hackkit/ui",
		"@hackkit/next",
		"@hackkit/plugin-teams",
		"@hackkit/plugin-discord",
	],
};

export default nextConfig;
