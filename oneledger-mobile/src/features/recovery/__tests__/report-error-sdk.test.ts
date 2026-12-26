import { installFatalRecovery, resetFatalForTests } from "../fatal";
import { reportError, resetErrorReportsForTests, startErrorReports } from "../report-error";

// The real SDK, without its native half, as in the built app.
it("starts without native code and sends errors, a fatal one included, with nothing personal", async () => {
  const sent: string[] = [];
  const realFetch = global.fetch;
  global.fetch = jest.fn(async (_url: string, init: { body: string | Uint8Array }) => {
    sent.push(typeof init.body === "string" ? init.body : Buffer.from(init.body).toString());
    return { status: 200, headers: { get: () => null } };
  }) as never;
  const handler = ErrorUtils.getGlobalHandler();
  const quiet = jest.fn();
  ErrorUtils.setGlobalHandler(quiet);
  resetFatalForTests();
  resetErrorReportsForTests();
  try {
    startErrorReports("https://key@example.test/1", false);
    installFatalRecovery();
    reportError(new TypeError("Jane SECRET 84,500 RWF"), "screen");
    ErrorUtils.getGlobalHandler()(new RangeError("SECRET fatal"), true);
    for (let i = 0; i < 40 && sent.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    const all = sent.join("\n");
    expect(all).toContain('"TypeError"');
    expect(all).toContain('"RangeError"');
    expect(all).toContain('"where":"screen"');
    expect(all).toContain('"platform":"javascript"');
    expect(all).toContain('"infer_ip":"never"');
    expect(all).not.toMatch(/SECRET|Jane|84,500/);
  } finally {
    ErrorUtils.setGlobalHandler(handler);
    global.fetch = realFetch;
  }
});
