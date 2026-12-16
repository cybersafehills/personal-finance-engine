/** The journey is what people get unless a build turns it off by name. */
const FLAGS = ["EXPO_PUBLIC_JOURNEY_ONBOARDING", "EXPO_PUBLIC_GROWTH_ONBOARDING"] as const;
const before = FLAGS.map((name) => process.env[name]);

function flowWith(values: Partial<Record<(typeof FLAGS)[number], string>>): boolean {
  for (const name of FLAGS) {
    if (values[name] === undefined) delete process.env[name];
    else process.env[name] = values[name];
  }
  let on = false;
  jest.isolateModules(() => { on = jest.requireActual<typeof import("../enabled")>("../enabled").journeyFlow(); });
  return on;
}

afterAll(() => FLAGS.forEach((name, i) => {
  if (before[i] === undefined) delete process.env[name];
  else process.env[name] = before[i];
}));

it("is on when a build sets nothing", () => expect(flowWith({})).toBe(true));
it("can be turned off for a build", () => {
  expect(flowWith({ EXPO_PUBLIC_JOURNEY_ONBOARDING: "false" })).toBe(false);
  expect(flowWith({ EXPO_PUBLIC_GROWTH_ONBOARDING: "false" })).toBe(false);
});
