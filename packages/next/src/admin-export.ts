import { HackKitError, type AdminUserExportRow } from "@hackkit/core";
import type { HackkitRuntime } from "./runtime";

function csvCell(value: AdminUserExportRow[keyof AdminUserExportRow]) {
	const text = String(value);
	// Treat formula-like text as data when opening the export in a spreadsheet.
	const literal =
		typeof value === "string" && /^\s*[=+@-]/.test(text)
			? "'" + text
			: text;
	return /[",\n\r]/.test(literal)
		? `"${literal.replaceAll('"', '""')}"`
		: literal;
}

/** Export every user, independently of the current table search and page. */
export async function exportUsersCsv({
	authId,
	hackkit,
}: Pick<HackkitRuntime, "authId" | "hackkit">): Promise<Response> {
	if (!authId)
		return Response.json({ error: "Unauthorized" }, { status: 401 });
	const forbidden = () =>
		Response.json({ error: "Forbidden" }, { status: 403 });
	if (await hackkit.users.getUserBan(authId)) return forbidden();
	const batches = hackkit.admin.exportUserBatches({ actorAuthId: authId });
	let first: AdminUserExportRow[] | undefined;
	try {
		// Check authorization and load the first batch before sending any headers.
		const batch = await batches.next();
		if (!batch.done) first = batch.value;
	} catch (error) {
		if (error instanceof HackKitError && error.code === "FORBIDDEN")
			return forbidden();
		throw error;
	}
	const columns = Object.keys(
		first?.[0] ?? {},
	) as (keyof AdminUserExportRow)[];
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const rows = first ?? (await batches.next()).value;
			if (!rows) {
				controller.close();
				return;
			}
			const lines = [first ? columns.join(",") : ""];
			first = undefined;
			for (const row of rows) {
				lines.push(
					columns.map((column) => csvCell(row[column])).join(","),
				);
			}
			controller.enqueue(encoder.encode(lines.join("\r\n")));
		},
		async cancel() {
			await batches.return(undefined);
		},
	});
	const timestamp = new Date().toISOString().replaceAll(":", "-");
	return new Response(stream, {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="hackkit-users-${timestamp}.csv"`,
			"Cache-Control": "private, no-store",
		},
	});
}
