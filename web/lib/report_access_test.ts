import {
  assertEquals,
  assertRejects,
} from "jsr:@std/assert@1";
import {
  balanceScopeFor,
  payloadWithinScope,
  type ReportAccess,
  ReportAccessError,
  type ReportScope,
  resolveReportAccess,
  sourceScopeRecord,
  transactionSourceLimit,
  usablePriorPayloads,
} from "./report-access.ts";

type Row = Record<string, unknown>;
type World = {
  workspaces: Row[];
  workspace_memberships: Row[];
  /** What visible_source_ids_for_user returns. */
  visible: unknown;
  /** What balance_visible_source_ids_for_user returns. */
  balanceVisible: unknown;
  /** Table or function names whose lookup returns an error. */
  failing?: string[];
};

// A just-enough PostgREST double: `.eq` really filters, so a query that forgot
// a filter would return the other rows and fail these tests.
function client(world: World) {
  const failure = { message: "connection reset" };
  const fails = (name: string) => world.failing?.includes(name) ?? false;
  return {
    from(table: string) {
      let rows =
        (world[table as keyof World] as Row[] | undefined) ?? [] as Row[];
      const builder = {
        select: () => builder,
        eq(column: string, value: unknown) {
          rows = rows.filter((r) => r[column] === value);
          return builder;
        },
        maybeSingle: () =>
          Promise.resolve(
            fails(table)
              ? { data: null, error: failure }
              : { data: rows[0] ?? null, error: null },
          ),
        then(resolve: (value: unknown) => unknown) {
          return Promise.resolve(
            fails(table)
              ? { data: null, error: failure }
              : { data: rows, error: null },
          ).then(resolve);
        },
      };
      return builder;
    },
    rpc(fn: string) {
      const data = fn === "balance_visible_source_ids_for_user"
        ? world.balanceVisible
        : world.visible;
      return Promise.resolve(
        fails(fn) ? { data: null, error: failure } : { data, error: null },
      );
    },
  };
}

function household(overrides: Partial<World> = {}): World {
  return {
    workspaces: [{ id: "home", kind: "household" }],
    workspace_memberships: [
      { id: "m1", workspace_id: "home", user_id: "ana", status: "active" },
    ],
    visible: ["ana-wallet", "ben-full", "ben-txns"],
    balanceVisible: ["ana-wallet", "ben-full"],
    ...overrides,
  };
}

const resolve = (world: World, workspaceId = "home", userId = "ana") =>
  resolveReportAccess(client(world), workspaceId, userId);

async function scopeOf(world: World): Promise<ReportScope> {
  const access = await resolve(world);
  if (access.status !== "allowed") throw new Error("expected access");
  return access.scope;
}

for (
  const lookup of [
    "workspaces",
    "workspace_memberships",
    "visible_source_ids_for_user",
    "balance_visible_source_ids_for_user",
  ]
) {
  Deno.test(`a failed ${lookup} lookup refuses the report`, async () => {
    await assertRejects(
      () => resolve(household({ failing: [lookup] })),
      ReportAccessError,
      "report_access_unknown",
    );
  });
}

Deno.test("a missing workspace is not unrestricted", async () => {
  await assertRejects(
    () => resolve(household({ workspaces: [] })),
    ReportAccessError,
  );
});

Deno.test("an unknown workspace kind is not unrestricted", async () => {
  await assertRejects(
    () => resolve(household({ workspaces: [{ id: "home", kind: "club" }] })),
    ReportAccessError,
  );
});

Deno.test("a missing or malformed source list refuses the report", async () => {
  for (const visible of [null, undefined, [null], [{ id: "x" }]]) {
    await assertRejects(
      () => resolve(household({ visible })),
      ReportAccessError,
    );
    await assertRejects(
      () => resolve(household({ balanceVisible: visible })),
      ReportAccessError,
    );
  }
});

Deno.test("only active members get a report, in every kind of Space", async () => {
  for (const kind of ["personal", "organization", "household"]) {
    for (const status of ["removed", "suspended", "invited"]) {
      const access: ReportAccess = await resolve(household({
        workspaces: [{ id: "home", kind }],
        workspace_memberships: [
          { id: "m1", workspace_id: "home", user_id: "ana", status },
        ],
      }));
      assertEquals(access, { status: "not_member" }, `${kind}/${status}`);
    }
  }
});

Deno.test("membership of another workspace or user does not count", async () => {
  const access = await resolve(household({
    workspace_memberships: [
      { id: "m2", workspace_id: "other", user_id: "ana", status: "active" },
      { id: "m3", workspace_id: "home", user_id: "ben", status: "active" },
    ],
  }));
  assertEquals(access, { status: "not_member" });
});

Deno.test("personal and organization members see the whole ledger", async () => {
  for (const kind of ["personal", "organization"]) {
    const scope = await scopeOf(
      household({ workspaces: [{ id: "home", kind }] }),
    );
    assertEquals(scope, { kind: "unrestricted" });
    assertEquals(transactionSourceLimit(scope), null);
    assertEquals(balanceScopeFor(scope), { kind: "unrestricted" });
    assertEquals(sourceScopeRecord(scope), undefined);
  }
});

Deno.test("a transactions-only share never contributes a balance", async () => {
  const scope = await scopeOf(household());
  assertEquals(transactionSourceLimit(scope), [
    "ana-wallet",
    "ben-full",
    "ben-txns",
  ]);
  assertEquals(balanceScopeFor(scope), {
    kind: "sources",
    sourceIds: ["ana-wallet", "ben-full"],
  });
});

Deno.test("no visible sources means nothing, not everything", async () => {
  const scope = await scopeOf(household({ visible: [], balanceVisible: [] }));
  assertEquals(transactionSourceLimit(scope), []);
  assertEquals(balanceScopeFor(scope), { kind: "none" });
});

const restricted = (
  transactionSourceIds: string[],
  balanceSourceIds = transactionSourceIds,
): ReportScope => ({
  kind: "restricted",
  transactionSourceIds,
  balanceSourceIds,
});
const built = (
  transactionSourceIds: string[],
  balanceSourceIds = transactionSourceIds,
) => ({ sourceScope: { transactionSourceIds, balanceSourceIds } });

Deno.test("a stored report is refused once a source in it is unshared", () => {
  assertEquals(payloadWithinScope(built(["a", "b"]), restricted(["a"])), false);
});

Deno.test("a stored report is refused once a balance is downgraded", () => {
  assertEquals(
    payloadWithinScope(built(["a", "b"]), restricted(["a", "b"], ["a"])),
    false,
  );
});

Deno.test("gaining access keeps earlier reports usable", () => {
  assertEquals(
    payloadWithinScope(built(["a"]), restricted(["a", "b"])),
    true,
  );
});

Deno.test("a household report with no recorded scope is refused", () => {
  assertEquals(payloadWithinScope({}, restricted(["a"])), false);
  assertEquals(payloadWithinScope(null, restricted(["a"])), false);
  assertEquals(payloadWithinScope({}, { kind: "unrestricted" }), true);
});

Deno.test("earlier reports are reused only up to the first blocked one", () => {
  const priors = [built(["a"]), built(["a", "b"]), built(["a"])];
  assertEquals(usablePriorPayloads(priors, restricted(["a"])), [priors[0]]);
  assertEquals(
    usablePriorPayloads(priors, restricted(["a", "b"])),
    priors,
  );
  assertEquals(
    usablePriorPayloads(priors, { kind: "unrestricted" }),
    priors,
  );
});
