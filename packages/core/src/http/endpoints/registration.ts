import {
	createCompleteUserDataSchema,
	resolveUserDataOptions,
} from "../../user-data-options";
import { registerHackerSchema } from "../../schemas";
import { parseUploadedFileKey, storedFileReference } from "../../adapters/blob";
import { HackKitError } from "../../errors";
import {
	createMutationFactory,
	type AuthenticatedScope,
	type RequestRunner,
} from "../mutation";

// Apps with custom storage routes own their reference format.
const viewRoute = "/api/files/view?";

async function assertResumeOwner(
	{ hackkit, actorAuthId }: AuthenticatedScope,
	reference: string,
) {
	const params = new URLSearchParams(reference.slice(viewRoute.length));
	const file = parseUploadedFileKey(params.get("key"));
	if (
		file?.location === "resumes" &&
		reference === storedFileReference(file.key)
	) {
		if (file.owner === actorAuthId) return;
		// A legacy reference may only be retained on its original registration.
		if (
			!file.owner &&
			(await hackkit.hackers.getHacker(actorAuthId))?.resumeUrl ===
				reference
		)
			return;
	}
	throw new HackKitError(
		"VALIDATION_ERROR",
		"Upload a resume for this account.",
	);
}

export function createRegistrationEndpoints(
	run: RequestRunner,
	userDataOptions = resolveUserDataOptions(),
) {
	const post = createMutationFactory(run);
	return {
		completeUserData: post(
			"/user-data/complete",
			createCompleteUserDataSchema(userDataOptions)
				.omit({ authId: true })
				.strict(),
			async ({ hackkit, actorAuthId }, input) =>
				hackkit.userData.completeUserData({
					...input,
					authId: actorAuthId,
				}),
		),
		registerHacker: post(
			"/hackers/register",
			registerHackerSchema.omit({ userId: true, group: true }).strict(),
			async (scope, input) => {
				if (input.resumeUrl?.startsWith(viewRoute)) {
					await assertResumeOwner(scope, input.resumeUrl);
				}
				return scope.hackkit.hackers.registerHacker({
					...input,
					userId: scope.actorAuthId,
				});
			},
		),
	};
}
