import ts from "typescript";

type PluginImport = { packageName: string; importName: string };

function manualEdit(): never {
	throw new Error(
		"Cannot safely edit this config. Update the plugins array manually, then run hackkit plugin sync.",
	);
}

function pluginsArray(file: ts.SourceFile) {
	const entry = file.statements.find(ts.isExportAssignment)?.expression;
	if (!entry) return manualEdit();
	const config = ts.isCallExpression(entry) ? entry.arguments[0] : entry;
	if (!config || !ts.isObjectLiteralExpression(config)) return manualEdit();
	const property = config.properties.find(
		(item) =>
			ts.isPropertyAssignment(item) &&
			(ts.isIdentifier(item.name) || ts.isStringLiteral(item.name)) &&
			item.name.text === "plugins",
	);
	if (
		!property ||
		!ts.isPropertyAssignment(property) ||
		!ts.isArrayLiteralExpression(property.initializer)
	)
		return manualEdit();
	return property.initializer;
}

function references(node: ts.Node, name: string, skip?: ts.Node): boolean {
	if (node === skip) return false;
	if (ts.isIdentifier(node)) return node.text === name;
	return (
		ts.forEachChild(node, (child) => references(child, name, skip)) ?? false
	);
}

// Use syntax offsets to keep formatting, comments and nested function bodies intact.
function withoutItem(source: string, item: ts.Node) {
	const tokens = item.parent
		.getChildren()
		.find((child) => child.kind === ts.SyntaxKind.SyntaxList)
		?.getChildren();
	if (!tokens) return manualEdit();
	const index = tokens.indexOf(item);
	if (index < 0) return manualEdit();
	const following = tokens[index + 1];
	const preceding = tokens[index - 1];
	const comma = following ?? preceding;
	if (comma && comma.kind !== ts.SyntaxKind.CommaToken) return manualEdit();
	const start =
		following || !preceding ? item.getStart() : preceding.getStart();
	const end = following?.end ?? item.end;
	const prefix = source.slice(0, start);
	const suffix = source.slice(end);
	// Avoid leaving a blank line or a leading space after a removed first item.
	return (prefix.endsWith("\n") || /\n[ \t]+$/.test(prefix)) &&
		suffix.startsWith("\n")
		? prefix.replace(/\n[ \t]*$/, "") + suffix
		: prefix + (following ? suffix.replace(/^[ \t]+/, "") : suffix);
}

export function editPluginConfig(
	source: string,
	{ packageName, importName }: PluginImport,
	action: "add" | "remove",
) {
	const file = ts.createSourceFile(
		"hackkit.config.ts",
		source,
		ts.ScriptTarget.Latest,
		true,
	);
	const plugins = pluginsArray(file);
	const imports = file.statements
		.filter(ts.isImportDeclaration)
		.filter(
			(statement) =>
				ts.isStringLiteral(statement.moduleSpecifier) &&
				statement.moduleSpecifier.text === packageName,
		);
	const bindings = imports.flatMap((statement) => {
		const named = statement.importClause?.namedBindings;
		if (
			!named ||
			!ts.isNamedImports(named) ||
			statement.importClause?.isTypeOnly
		)
			return [];
		return named.elements.filter(
			(item) =>
				!item.isTypeOnly &&
				(item.propertyName ?? item.name).text === importName,
		);
	});
	if (bindings.length > 1) return manualEdit();
	const binding = bindings[0];
	const name = binding?.name.text ?? importName;
	const calls = plugins.elements.filter(
		(item) =>
			ts.isCallExpression(item) &&
			ts.isIdentifier(item.expression) &&
			item.expression.text === name,
	);
	if (calls.length > 1 || (!binding && references(file, name)))
		return manualEdit();

	if (action === "add") {
		if (calls.length) return source;
		const position = plugins.getStart() + 1;
		const call = name + "()" + (plugins.elements.length ? ", " : "");
		const next = source.slice(0, position) + call + source.slice(position);
		if (binding) return next;
		const start = file.statements[0].getStart();
		return (
			next.slice(0, start) +
			`import { ${name} } from "${packageName}";\n` +
			next.slice(start)
		);
	}

	const call = calls[0];
	if (!call || !binding) return manualEdit();
	const next = withoutItem(source, call);
	const statement = binding.parent.parent.parent;
	if (!ts.isImportDeclaration(statement) || statement.end > call.getStart())
		return manualEdit();
	if (
		file.statements.some(
			(item) => item !== statement && references(item, name, call),
		)
	)
		return next;
	if (statement.importClause?.name || binding.parent.elements.length > 1)
		return withoutItem(next, binding);
	return (
		next.slice(0, statement.getStart()) +
		next.slice(statement.end).replace(/^\r?\n/, "")
	);
}
