import { describe, expect, it, vi } from "vitest";
import { createLogger } from "../adapters/logger";
import { withDomainLog } from "../domain-log";

describe("HackKit Logger", () => {
	it("respects minimum log level", () => {
		const log = vi.fn();
		const logger = createLogger({ level: "warn", log });

		logger.log("debug", "debug message");
		logger.log("info", "info message");
		logger.log("warn", "warn message");
		logger.log("error", "error message");

		expect(log).toHaveBeenCalledTimes(2);
		expect(log.mock.calls[0]?.[0]).toBe("warn");
		expect(log.mock.calls[1]?.[0]).toBe("error");
	});

	it("does not log when disabled", () => {
		const log = vi.fn();
		const logger = createLogger({ disabled: true, level: "debug", log });

		logger.log("error", "silent");
		expect(log).not.toHaveBeenCalled();
	});

	it("reports failed operations without logging raw database errors", async () => {
		const log = vi.fn();
		const failure = new Error("duplicate key: person@example.com");
		await expect(
			withDomainLog(
				createLogger({ log }),
				"register",
				{ actorAuthId: "a1" },
				async () => {
					throw failure;
				},
			),
		).rejects.toBe(failure);
		expect(log).toHaveBeenCalledExactlyOnceWith("error", "register", {
			action: "register",
			actorAuthId: "a1",
			outcome: "error",
			errorCode: "INTERNAL_SERVER_ERROR",
		});
	});
});
