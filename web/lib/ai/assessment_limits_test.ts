import { assertEquals } from "jsr:@std/assert@1";
import { ASSESSMENT_LIMITS, assessmentAllowed } from "./assessment-limits.ts";

function counter() {
  const counts = new Map<string, number>();
  const consume = (scope: string, subject: string, limit: number) => {
    const key = `${scope}:${subject}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return Promise.resolve(counts.get(key)! <= limit);
  };
  return { counts, consume };
}

Deno.test("one person is stopped at the hourly limit and others are not", async () => {
  const { consume } = counter();
  for (let i = 0; i < ASSESSMENT_LIMITS.userHour; i++) {
    assertEquals(await assessmentAllowed(consume, "a", "ip"), true);
  }
  assertEquals(await assessmentAllowed(consume, "a", "ip"), false);
  assertEquals(await assessmentAllowed(consume, "b", "ip"), true);
});

Deno.test("many accounts behind one address are stopped at the address limit", async () => {
  const { consume } = counter();
  for (let i = 0; i < ASSESSMENT_LIMITS.ipHour; i++) {
    assertEquals(await assessmentAllowed(consume, `user-${i}`, "ip"), true);
  }
  assertEquals(await assessmentAllowed(consume, "one-more", "ip"), false);
  assertEquals(await assessmentAllowed(consume, "one-more", "other-ip"), true);
});

Deno.test("a person over their own limit does not use up the address's", async () => {
  const { consume, counts } = counter();
  for (let i = 0; i < ASSESSMENT_LIMITS.userHour + 10; i++) await assessmentAllowed(consume, "a", "ip");
  assertEquals(counts.get("ai-assessment-ip-hour:ip"), ASSESSMENT_LIMITS.userHour);
});
