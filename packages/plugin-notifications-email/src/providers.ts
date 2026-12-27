import type { EmailProvider } from "./api";

export type ResendEmailProviderOptions = {
	apiKey: string;
	endpoint?: string;
};

export function createResendEmailProvider(
	options: ResendEmailProviderOptions,
): EmailProvider {
	return {
		id: "resend",
		async send(message) {
			const response = await fetch(
				options.endpoint ?? "https://api.resend.com/emails",
				{
					method: "POST",
					signal: AbortSignal.timeout(15_000),
					headers: {
						Authorization: `Bearer ${options.apiKey}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						from: message.from,
						to: [message.to],
						reply_to: message.replyTo,
						subject: message.subject,
						text: message.text,
						html: message.html,
					}),
				},
			);
			if (!response.ok) {
				await response.body?.cancel();
				throw new Error(
					`Resend email request failed with ${response.status}.`,
				);
			}
			const body: unknown = await response.json();
			if (
				!body ||
				typeof body !== "object" ||
				!("id" in body) ||
				typeof body.id !== "string" ||
				!body.id
			)
				throw new Error("Resend did not return a message ID.");
			return {
				id: body.id,
				metadata: { providerStatus: response.status },
			};
		},
	};
}

export type SmtpEmailProviderOptions = {
	host: string;
	port?: number;
	secure?: boolean;
	username?: string;
	password?: string;
	heloName?: string;
};

export function createSmtpEmailProvider(
	options: SmtpEmailProviderOptions,
): EmailProvider {
	const { host, username, password } = options;
	if (Boolean(username) !== Boolean(password))
		throw new Error("Configure both SMTP username and password.");
	const auth =
		username && password ? { user: username, pass: password } : undefined;
	const secure = options.secure ?? options.port === 465;
	const port = options.port ?? (secure ? 465 : 587);
	const local = ["localhost", "127.0.0.1", "::1"].includes(host);

	async function createMailer() {
		const { createTransport } = await import("nodemailer");
		return createTransport({
			host,
			port,
			name: options.heloName,
			secure,
			auth,
			// Only unauthenticated loopback mail sinks may run without TLS.
			requireTLS: !secure && (!local || Boolean(auth)),
			disableFileAccess: true,
			disableUrlAccess: true,
			maxRecipients: 1,
			connectionTimeout: 10_000,
			greetingTimeout: 10_000,
			socketTimeout: 30_000,
		});
	}

	let mailer: ReturnType<typeof createMailer> | undefined;
	return {
		id: "smtp",
		async send(message) {
			const transport = await (mailer ??= createMailer());
			const result = await transport.sendMail({
				from: message.from,
				to: message.to,
				replyTo: message.replyTo,
				subject: message.subject,
				text: message.text,
				html: message.html,
			});
			return { id: result.messageId, metadata: { host, port } };
		},
	};
}
