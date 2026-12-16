import { assertEquals } from "jsr:@std/assert@1";
import { keepHeldItems } from "./inbox-settle.ts";

const list = (s: string) => [...s].map((id) => ({ id }));
const ids = (l: { id: string }[]) => l.map((i) => i.id).join("");
const run = (shown: string, next: string, held: string) =>
  ids(keepHeldItems(list(shown), list(next), new Set(held)));

Deno.test("nothing held: the new list as it is", () => {
  assertEquals(run("abc", "ac", ""), "ac");
});

Deno.test("a held item the server dropped keeps its place", () => {
  assertEquals(run("abc", "bc", "a"), "abc");
  assertEquals(run("abc", "ac", "b"), "abc");
  assertEquals(run("abc", "ab", "c"), "abc");
});

Deno.test("several held items keep their order", () => {
  assertEquals(run("abcd", "d", "abc"), "abcd");
  assertEquals(run("abc", "", "abc"), "abc");
});

Deno.test("a held item still on the server is not duplicated, and takes the new order", () => {
  assertEquals(run("abc", "cba", "b"), "cba");
});

Deno.test("new items appear alongside a held one", () => {
  assertEquals(run("ab", "bx", "a"), "abx");
});
