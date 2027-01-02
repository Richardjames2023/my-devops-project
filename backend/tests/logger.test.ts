import { afterEach, describe, expect, it, vi } from "vitest";
import { logger, runWithRequestContext } from "../src/config/logger";

describe("structured logger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes JSON logs with level, timestamp, service and request ID", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    runWithRequestContext("req-test-123", () => logger.info("request completed", { statusCode: 200 }));
    const entry = JSON.parse(String(write.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(entry).toMatchObject({
      level: "info",
      service: "my-devops-project-api",
      requestId: "req-test-123",
      message: "request completed",
      statusCode: 200,
    });
    expect(typeof entry.timestamp).toBe("string");
  });

  it("does not allow caller context to overwrite reserved metadata", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    logger.info("trusted message", {
      level: "error",
      message: "forged message",
      service: "attacker-service",
      timestamp: "not-a-date",
      requestId: "forged-request",
    });
    const entry = JSON.parse(String(write.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(entry).toMatchObject({ level: "info", message: "trusted message", service: "my-devops-project-api" });
    expect(entry.timestamp).not.toBe("not-a-date");
    expect(entry.requestId).not.toBe("forged-request");
  });

  it("redacts nested secret fields and sensitive URL query parameters", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    logger.warn("credential check", {
      nested: [{ password: "do-not-log", invitationToken: "raw-token-value" }],
      url: "https://example.test/callback?code=secret-code&state=safe",
      authorization: "Bearer abc.def.ghi",
      note: "Authorization: Bearer abc.def.ghi",
    });
    const line = String(write.mock.calls[0]?.[0]);
    expect(line).not.toContain("do-not-log");
    expect(line).not.toContain("raw-token-value");
    expect(line).not.toContain("secret-code");
    expect(line).not.toContain("abc.def.ghi");
    expect(line).toContain("state=safe");
    expect(line).toContain("[REDACTED]");
  });


  it("redacts client secrets and hyphenated API keys in URL query strings", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    logger.info("callback received", {
      url: "https://example.test/callback?client_secret=client-value&api-key=api-value&state=safe",
      encoded: "https://example.test/callback?client%5Fsecret=encoded-value",
    });
    const line = String(write.mock.calls[0]?.[0]);
    expect(line).not.toContain("client-value");
    expect(line).not.toContain("api-value");
    expect(line).not.toContain("encoded-value");
    expect(line).toContain("state=safe");
  });

  it("absorbs asynchronous stdout stream errors", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    expect(() => process.stdout.emit("error", new Error("EPIPE"))).not.toThrow();
    logger.info("logging remains non-fatal");
    expect(write).toHaveBeenCalledOnce();
  });

  it("logs sanitized exception messages without exposing secrets or stacks outside development", () => {
    const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test";
    try {
      const error = Object.assign(
        new Error("Database operation failed token=secret-token password=hunter2"),
        { code: "P2002" },
      );
      logger.error("Database operation failed", error);
      const line = String(write.mock.calls[0]?.[0]);
      const entry = JSON.parse(line) as {
        error?: { name?: string; code?: string; message?: string; stack?: string };
      };
      expect(entry.error).toMatchObject({
        name: "Error",
        code: "P2002",
        message: "Database operation failed token=[REDACTED] password=[REDACTED]",
      });
      expect(entry.error?.stack).toBeUndefined();
      expect(line).not.toContain("secret-token");
      expect(line).not.toContain("hunter2");
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it("includes a redacted stack trace in development logs", () => {
    const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const error = new Error("Request failed?access_token=secret-value");
      logger.error("Request failed", error);
      const line = String(write.mock.calls[0]?.[0]);
      const entry = JSON.parse(line) as { error?: { message?: string; stack?: string } };
      expect(entry.error?.message).toBe("Request failed?access_token=[REDACTED]");
      expect(entry.error?.stack).toContain("Error: Request failed?access_token=[REDACTED]");
      expect(line).not.toContain("secret-value");
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it("handles circular references", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const circular: Record<string, unknown> = { value: "safe" };
    circular.self = circular;
    logger.info("circular context", { circular });
    const line = String(write.mock.calls[0]?.[0]);
    expect(line).toContain("[Circular]");
    expect(() => JSON.parse(line)).not.toThrow();
  });

  it("does not throw when context serialization fails", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const proxy = new Proxy({}, { ownKeys: () => { throw new Error("blocked"); } });
    expect(() => logger.info("safe fallback", { proxy })).not.toThrow();
    expect(String(write.mock.calls[0]?.[0])).toContain("[Unserializable]");
  });
});
