import { mayDownloadSpaceFile, resolveSourceScope, withSourceScope, narrowToScope } from "./integrations/source-scope.ts";

function equal(actual: unknown, expected: unknown, label: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label}: got ${JSON.stringify(actual)}`);
  }
}

type Reply = { data: unknown; error: unknown };
function admin(kind: Reply, member: Reply, sources: Reply) {
  const chain = (reply: Reply) => {
    const q = { select: () => q, eq: () => q, maybeSingle: () => Promise.resolve(reply) };
    return q;
  };
  return {
    from: (table: string) => chain(table === "workspaces" ? kind : member),
    rpc: () => Promise.resolve(sources),
  } as never;
}
const ok = (data: unknown): Reply => ({ data, error: null });
const failed: Reply = { data: null, error: { message: "down" } };
const household = ok({ kind: "household" });

async function refuses(run: () => Promise<unknown>, label: string) {
  try {
    await run();
  } catch {
    return;
  }
  throw new Error(`${label}: was allowed`);
}

Deno.test("personal and organisation Spaces are not narrowed", async () => {
  for (const kind of ["personal", "organization"]) {
    equal(await resolveSourceScope(admin(ok({ kind }), failed, failed), "w", null), null, kind);
  }
});

Deno.test("a household is narrowed to the creator's visible sources", async () => {
  const scope = await resolveSourceScope(admin(household, ok({ user_id: "u" }), ok(["a"])), "w", "u");
  equal(scope, { sourceIds: ["a"] }, "scope");
  const seen: unknown[] = [];
  const query = { in: (c: string, v: string[]) => (seen.push([c, v]), query) };
  withSourceScope(query, scope);
  withSourceScope(query, { sourceIds: [] });
  withSourceScope(query, null);
  equal(seen, [["financial_source_id", ["a"]], ["financial_source_id", []]], "filters");
});

Deno.test("it refuses when it cannot tell", async () => {
  const cases: [string, Reply, Reply, Reply, string | null][] = [
    ["Space lookup fails", failed, ok({}), ok([]), "u"],
    ["no creator", household, ok({}), ok([]), null],
    ["creator left", household, ok(null), ok([]), "u"],
    ["membership lookup fails", household, failed, ok([]), "u"],
    ["sources lookup fails", household, ok({}), failed, "u"],
  ];
  for (const [label, kind, member, sources, user] of cases) {
    await refuses(() => resolveSourceScope(admin(kind, member, sources), "w", user), label);
  }
});

Deno.test("only the creator downloads a household file", () => {
  equal(mayDownloadSpaceFile("household", "a", "a"), true, "creator");
  equal(mayDownloadSpaceFile("household", "a", "b"), false, "other admin");
  equal(mayDownloadSpaceFile("household", null, "b"), false, "no creator");
  equal(mayDownloadSpaceFile("personal", "a", "b"), true, "personal");
  equal(mayDownloadSpaceFile(undefined, "a", "a"), false, "unknown Space");
});

Deno.test("a saved request is narrowed to what its maker can see", () => {
  const household = { sourceIds: ["mine", "shared"] };
  equal(narrowToScope(["mine", "theirs"], household), { sourceIds: ["mine"], restrict: true }, "case 1");
  equal(narrowToScope([], household), { sourceIds: ["mine", "shared"], restrict: true }, "case 2");
  // Nothing visible must mean no account, never every account.
  equal(narrowToScope(["theirs"], household), { sourceIds: [], restrict: true }, "case 3");
  equal(narrowToScope([], { sourceIds: [] }), { sourceIds: [], restrict: true }, "case 4");
  equal(narrowToScope([], null), { sourceIds: [], restrict: false }, "case 5");
  equal(narrowToScope(["a"], null), { sourceIds: ["a"], restrict: true }, "case 6");
});
