import { getMessages } from "@/i18n/messages";

// The forecast and spending-baseline endpoints send a small set of fixed English sentences
// (web/lib/intelligence). They are matched exactly and said in the chosen language; anything
// else, including payee names, is shown as it came.

const fixed = ["today", "billDue", "fromBalance", "everyday", "noEveryday", "income", "noIncome", "disclaimer", "tenPercent"] as const;
const ENGLISH: Record<(typeof fixed)[number], string> = {
  today: "Today",
  billDue: "Bill due",
  fromBalance: "Starting from your current balance.",
  everyday: "Less an estimated everyday spend from your recent history.",
  noEveryday: "No everyday-spending estimate (not enough history yet).",
  income: "Plus the money you typically receive, from the same history. Moves between your own wallets are not counted.",
  noIncome: "No estimate of money coming in (not enough history yet), so this path assumes none.",
  disclaimer: "Scheduled items are dated commitments from your history and bills. The rest is an estimate based on recent spending, not a guaranteed outcome.",
  tenPercent: "\"Above\" / \"below\" is a change of at least 10%.",
};

export function serverText(text: string): string {
  const words = getMessages().insights.server;
  const key = fixed.find((k) => ENGLISH[k] === text);
  if (key) return words[key];
  let m = /^Day (\d+)$/.exec(text);
  if (m) return words.day(Number(m[1]));
  m = /^No scheduled inflows or outflows detected in the next (\d+) days\.$/.exec(text);
  if (m) return words.noScheduled(Number(m[1]));
  m = /^(\d+) scheduled items? in the next (\d+) days \((money in and out|money out)\)\.$/.exec(text);
  if (m) return words.scheduled(Number(m[1]), Number(m[2]), m[3] === "money in and out");
  m = /^(\d+) unusually large receipts? (?:was|were) left out of the money-in estimate, because one-offs are not income you can plan on\.$/.exec(text);
  if (m) return words.leftOut(Number(m[1]));
  m = /^Your spending so far this month, through day (\d+)\.$/.exec(text);
  if (m) return words.soFar(Number(m[1]));
  m = /^Compared with the same first (\d+) days of your last (\d+) complete months\.$/.exec(text);
  if (m) return words.compared(Number(m[1]), Number(m[2]));
  // A dated point can name several commitments at once.
  return text.includes(", ") ? text.split(", ").map((part) => (part === ENGLISH.billDue ? words.billDue : part)).join(", ") : text.replace(/^Bill due$/, words.billDue);
}
