import { reportError, resetErrorReportsForTests, startErrorReports } from "../report-error";

const DSN = "https://key@example.test/1";
beforeEach(() => resetErrorReportsForTests());

it("loads nothing without an address, or in development", () => {
  const load = jest.fn();
  startErrorReports("", false, load);
  startErrorReports(DSN, true, load);
  reportError(new Error("x"), "screen");
  expect(load).not.toHaveBeenCalled();
});

it("sends only what the shared filter allows, with no native half", () => {
  const sdk = { init: jest.fn(), captureException: jest.fn() };
  startErrorReports(DSN, false, () => sdk as never);
  const options = sdk.init.mock.calls[0][0];
  expect(options).toMatchObject({ enableNative: false, sendDefaultPii: false, maxBreadcrumbs: 0 });
  const sent = options.beforeSend({
    message: "SECRET", user: { id: "SECRET" }, breadcrumbs: [{ message: "SECRET" }],
    exception: { values: [{ type: "TypeError", value: "Jane SECRET 84,500 RWF" }] },
  });
  expect(JSON.stringify(sent)).not.toContain("SECRET");
  expect(sent.exception.values[0].type).toBe("TypeError");
  expect(sent.contexts.app).toBeTruthy();
  reportError(new Error("x"), "screen");
  expect(sdk.captureException).toHaveBeenCalledWith(expect.any(Error), { tags: { where: "screen" } });
});

it("lets the app open when the reporter fails", () => {
  expect(() => startErrorReports(DSN, false, () => { throw new Error("broken"); })).not.toThrow();
  expect(() => reportError(new Error("x"), "app")).not.toThrow();
});
