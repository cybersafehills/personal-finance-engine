import fs from "fs";
import path from "path";

// A pushed screen with no title shows its file name ("growth-preferences") in the header.
const APP = path.join(__dirname, "../../app/(app)");
const layout = fs.readFileSync(path.join(APP, "_layout.tsx"), "utf8");
const TITLED = /ScreenHeader|MenuScreen|DocumentsHeader|BudgetsView|Stack\.Screen/;
const REDIRECTS = ["motion-lab.tsx", "pair.tsx"];

const screens = (fs.readdirSync(APP, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx") && !f.startsWith("(tabs)") && !f.includes("_layout"));

it.each(screens.filter((f) => !REDIRECTS.includes(f)))("%s has a title", (file) => {
  const name = file.replace(/\.tsx$/, "");
  expect(layout.includes(`name="${name}"`) || TITLED.test(fs.readFileSync(path.join(APP, file), "utf8"))).toBe(true);
});
