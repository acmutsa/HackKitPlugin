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
	let rows: AdminUserExportRow[];
	try {
		rows = await hackkit.admin.exportUsers({ actorAuthId: authId });
	} catch (error) {
		if (error instanceof HackKitError && error.code === "FORBIDDEN")
			return forbidden();
		throw error;
	}
	const columns = Object.keys(rows[0] ?? {}) as (keyof AdminUserExportRow)[];
	const lines = [columns.join(",")];
	for (const row of rows)
		lines.push(columns.map((column) => csvCell(row[column])).join(","));
	const timestamp = new Date().toISOString().replaceAll(":", "-");
	return new Response(lines.join("\r\n"), {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="hackkit-users-${timestamp}.csv"`,
			"Cache-Control": "private, no-store",
		},
	});
}
