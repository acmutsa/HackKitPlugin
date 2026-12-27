import {
	serialize,
	type EntityManager,
	type FilterQuery,
	type InferEntity,
} from "@mikro-orm/core";
import { HackKitError } from "../errors";
import { HackKitUser } from "../models";
import type { User } from "../types";

/** Read the canonical user row as a plain DTO using native serialization. */
export async function readUser(
	em: EntityManager,
	where: FilterQuery<InferEntity<typeof HackKitUser>>,
): Promise<User | null> {
	const user = await em.findOne(HackKitUser, where);
	return user ? serialize(user) : null;
}

/** Obtain the managed row for a write within the current unit of work. */
export async function requireUserEntity(em: EntityManager, id: string) {
	const user = await em.findOne(HackKitUser, { id });
	if (!user) throw new HackKitError("NOT_FOUND", "User not found.");
	return user;
}
