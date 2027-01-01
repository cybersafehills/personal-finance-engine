/** Fixes today's date and leaves every timer real: the example partner offers have an end date, so they disappear from the real calendar. */
export function fixToday(now: string): void {
  jest.useFakeTimers({
    now: new Date(now),
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
}
