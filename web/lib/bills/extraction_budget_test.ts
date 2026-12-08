import { assertEquals } from "jsr:@std/assert@1";

import {
  createExtractionBudget,
  extractionLimits,
} from "./extraction-budget.ts";

Deno.test("extractionLimits: defaults, overrides, garbage and the ceiling", () => {
  assertEquals(extractionLimits({}), { perWorkspace: 50, global: 500 });
  assertEquals(extractionLimits({ perWorkspace: "5", global: "20" }), {
    perWorkspace: 5,
    global: 20,
  });
  assertEquals(extractionLimits({ perWorkspace: "-1", global: "lots" }), {
    perWorkspace: 50,
    global: 500,
  });
  assertEquals(extractionLimits({ global: "999999" }).global, 1000);
});

Deno.test("extractionLimits: zero is an emergency stop, not a default", () => {
  const budget = createExtractionBudget(
    [],
    extractionLimits({ global: "0" }),
  );
  assertEquals(budget.globalExhausted(), true);
  assertEquals(budget.take("a"), false);
  assertEquals(
    createExtractionBudget([], extractionLimits({ perWorkspace: "0" }))
      .globalExhausted(),
    true,
  );
});

Deno.test("budget: one workspace at its limit does not block another", () => {
  const budget = createExtractionBudget(["a", "a"], {
    perWorkspace: 2,
    global: 10,
  });
  assertEquals(budget.exhaustedWorkspaces(), ["a"]);
  assertEquals(budget.take("a"), false);
  assertEquals(budget.take("b"), true);
});

Deno.test("budget: reservations within one tick count", () => {
  const budget = createExtractionBudget([], { perWorkspace: 2, global: 3 });
  assertEquals(budget.take("a"), true);
  assertEquals(budget.take("a"), true);
  assertEquals(budget.take("a"), false);
  assertEquals(budget.take("b"), true);
  assertEquals(budget.take("c"), false);
  assertEquals(budget.globalExhausted(), true);
});
