import { assertEquals } from "jsr:@std/assert@1";
import { resolveStatementJobAccess } from "./statement-job-access.ts";

const household = {
  workspaceKind: "household",
  isActiveMember: true,
  visibleSourceIds: ["mine", "shared"],
};

Deno.test("household 'all accounts' is limited to what the creator may see", () => {
  assertEquals(
    resolveStatementJobAccess({ ...household, requestedSourceIds: [] }),
    { ok: true, sourceIds: ["mine", "shared"], restrictToSources: true },
  );
});

Deno.test("household job refuses an account the creator cannot see", () => {
  assertEquals(
    resolveStatementJobAccess({
      ...household,
      requestedSourceIds: ["shared", "someone-elses"],
    }),
    { ok: false, reason: "account_unavailable" },
  );
});

Deno.test("household job with no visible account reads nothing", () => {
  assertEquals(
    resolveStatementJobAccess({
      ...household,
      visibleSourceIds: [],
      requestedSourceIds: [],
    }),
    { ok: false, reason: "account_unavailable" },
  );
});

Deno.test("a failed visibility lookup fails closed", () => {
  assertEquals(
    resolveStatementJobAccess({
      ...household,
      visibleSourceIds: null,
      requestedSourceIds: [],
    }),
    { ok: false, reason: "no_access" },
  );
});

Deno.test("a removed member's queued job is refused in every kind of Space", () => {
  for (const workspaceKind of ["household", "organization", "personal", null]) {
    assertEquals(
      resolveStatementJobAccess({
        workspaceKind,
        isActiveMember: false,
        visibleSourceIds: ["mine"],
        requestedSourceIds: [],
      }),
      { ok: false, reason: "no_access" },
    );
  }
});

Deno.test("personal and organization jobs keep their scope", () => {
  for (const workspaceKind of ["personal", "organization"]) {
    assertEquals(
      resolveStatementJobAccess({
        workspaceKind,
        isActiveMember: true,
        visibleSourceIds: null,
        requestedSourceIds: [],
      }),
      { ok: true, sourceIds: [], restrictToSources: false },
    );
  }
});
