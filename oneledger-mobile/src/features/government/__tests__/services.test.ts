import { billCode, findServices, GOVERNMENT_GROUPS, GOVERNMENT_SERVICES, readBill } from "../services";

test("dials Irembo's documented code for each network", () => {
  expect(billCode("mtn", "880123456789")).toBe("*182*3*7*880123456789#");
  expect(billCode("airtel", "880123456789")).toBe("*182*4*5*1*880123456789#");
});

test("accepts bill numbers and nothing that could dial something else", () => {
  expect(readBill("88 0123-456 789")).toEqual({ kind: "ready", bill: "880123456789" });
  expect(readBill("870123456789").kind).toBe("ready");
  expect(readBill("").kind).toBe("empty");
  expect(readBill("8").kind).toBe("short");
  expect(readBill("8801").kind).toBe("short");
  expect(readBill("8".repeat(21)).kind).toBe("short");
  expect(readBill("B2 0123456").kind).toBe("application");
  expect(readBill("0781234567").kind).toBe("wrong_start");
  expect(readBill("880123456#*1").kind).toBe("wrong_start");
});

test("every service is unique, in a group that shows, on an official https page", () => {
  expect(new Set(GOVERNMENT_SERVICES.map((s) => s.id)).size).toBe(GOVERNMENT_SERVICES.length);
  for (const s of GOVERNMENT_SERVICES) {
    expect(GOVERNMENT_GROUPS).toContain(s.group);
    expect(new URL(s.url).hostname).toMatch(/(^|\.)(irembo|rra|rssb)\.(gov\.)?rw$/);
    // Menus only: a code that carries a value is never a service's own shortcut.
    if (s.menu) expect(s.menu).toMatch(/^\*\d{3}#$/);
  }
});

test("search ignores accents and case, and looks at the organisation too", () => {
  const words = (s: { id: string }) => (s.id === "mutuelle" ? "Mutuelle de Santé" : s.id);
  expect(findServices("SANTE mutuelle", words).map((s) => s.id)).toEqual(["mutuelle"]);
  expect(findServices("wasac", words).map((s) => s.id)).toEqual(["water_connection"]);
  expect(findServices("  ", words)).toHaveLength(GOVERNMENT_SERVICES.length);
});
