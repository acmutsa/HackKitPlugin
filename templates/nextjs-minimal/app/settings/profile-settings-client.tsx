"use client";

import { UserProfileSettingsForm, uploadProfilePhotoFile } from "@hackkit/ui";
import type { User } from "@hackkit/core";

export function ProfileSettingsClient({ currentUser }: { currentUser: User }) {
	return (
		<UserProfileSettingsForm
			currentUser={currentUser}
			showDiscordHandle={false}
			uploadProfilePhoto={uploadProfilePhotoFile}
		/>
	);
}
