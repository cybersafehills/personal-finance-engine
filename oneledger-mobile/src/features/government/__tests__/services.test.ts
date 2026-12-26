import { BUNDLED } from "@/features/app-content/bundled";
import { resetAppContentForTests } from "@/features/app-content/content";

import { billCode, findServices, readBill } from "../services";

afterEach(() => resetAppContentForTests());

const ids = (query: string) => findServices(query).flatMap((g) => g.list.map((s) => s.id));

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

test("uses the published bill code and bill numbers", () => {
  resetAppContentForTests({ ...BUNDLED, settings: { ...BUNDLED.settings, irembo_bill_mtn: "*182*9*{bill}#", bill_starts: ["99"] } });
  expect(billCode("mtn", "990123456789")).toBe("*182*9*990123456789#");
  expect(readBill("990123456789").kind).toBe("ready");
  expect(readBill("880123456789").kind).toBe("wrong_start");
});

test("search ignores accents and case, and looks at the organisation too", () => {
  expect(ids("SANTE mutuelle")).toEqual(["mutuelle"]);
  expect(ids("wasac")).toEqual(["water_connection"]);
  expect(ids("  ")).toHaveLength(BUNDLED.services.length);
});
