// Typechecked only. This file is outside the Vitest test pattern.
import { expectTypeOf } from "vitest";
import { z } from "zod";
import { createHackkitClient } from "../client";
import { createMutationFactory } from "../mutation";

const client = createHackkitClient();
// @ts-expect-error Paths derive from endpoint definitions.
client("@post/users/missing");
client("@post/users/claim-hack-tag", {
	// @ts-expect-error Body fields derive from the endpoint schema.
	body: { hackTag: 123 },
});
// @ts-expect-error Core clients have no plugin endpoint types by default.
client("@post/teams/create", { body: { name: "team", tag: "team" } });
// @ts-expect-error Bodyless endpoints reject object bodies.
client("@post/rsvp/confirm", { body: {} });
const result = await client("@post/users/claim-hack-tag", {
	body: { hackTag: "test" },
});
if (!result.error) {
	expectTypeOf(result.data.createdAt).toEqualTypeOf<string>();
}
const post = createMutationFactory(async () => {
	throw new Error("Compile-only factory");
});
export const endpoints = {
	create: post(
		"/probe/create",
		z.object({ value: z.string() }).strict(),
		async (_, input) => ({ value: input.value, createdAt: new Date() }),
	),
};
const withPlugin = createHackkitClient<typeof endpoints>();
const pluginResult = await withPlugin("@post/probe/create", {
	body: { value: "hello" },
});
if (!pluginResult.error) {
	expectTypeOf(pluginResult.data.createdAt).toEqualTypeOf<string>();
}
withPlugin("@post/probe/create", {
	// @ts-expect-error Plugin input types derive from the endpoint schema.
	body: { value: 123 },
});
