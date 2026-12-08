// Fails when the seeded price catalogue differs from the one the website and app
// read (marketing/src/data/plans.ts). Called by pricing_catalogue.sh.
//
// stdin: {"<product_id>": [published amounts, oldest first], ...}
// argv:  path to the plans.ts to compare with.
//
// plans.ts has two shapes. With PRICE_HISTORY_RWF, every product's whole
// history must match. The earlier shape (MONTHLY_RWF only) holds the prices the
// 8 December 2026 revision replaced, so it must match each monthly and yearly
// product's first version. Anything else fails: this check never skips.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const database = JSON.parse(readFileSync(0, "utf8"));
const catalogue = await import(pathToFileURL(resolve(process.argv[2])).href);
const problems = [];

function expect(product, got, want) {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    problems.push(
      `${product}: database ${JSON.stringify(got)}, plans.ts ${
        JSON.stringify(want)
      }`,
    );
  }
}

if (catalogue.PRICE_HISTORY_RWF) {
  const history = catalogue.PRICE_HISTORY_RWF;
  const products = new Set([
    ...Object.keys(history),
    ...Object.keys(database),
  ]);
  for (const id of products) expect(id, database[id], history[id]);
} else if (catalogue.MONTHLY_RWF && catalogue.priceRwf) {
  for (const plan of Object.keys(catalogue.MONTHLY_RWF)) {
    for (const interval of ["monthly", "yearly"]) {
      const id = `${plan}_${interval}`;
      expect(id, database[id]?.[0], catalogue.priceRwf(plan, interval));
    }
  }
} else {
  problems.push("plans.ts exports neither PRICE_HISTORY_RWF nor MONTHLY_RWF");
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  catalogue.PRICE_HISTORY_RWF
    ? "full price history matches"
    : "earlier prices match (plans.ts does not carry the revision yet)",
);
