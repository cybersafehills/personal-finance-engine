import { priceRwf, formatRwf, type PlanId, type Interval } from "./plans";
import { PRICING_PUBLISHED } from "../config";
const PLANS_TBC = "Plans and prices are being finalised and will be published before OneLedger opens and before any payment is taken.";
const price = (plan: PlanId, interval: Interval) => formatRwf(priceRwf(plan, interval)!);
export const QUESTIONS = [
  { q: "What is OneLedger?", a: "OneLedger is a personal finance app for organising wallets and transactions, understanding spending, and planning with budgets and reports.", topic: "Getting started" },
  { q: "Does OneLedger hold my money?", a: "OneLedger is a tracking and insight tool. It does not hold your funds. Payment utilities depend on the providers and features available in your account.", topic: "Your money" },
  { q: "Can I use it on my phone?", a: "OneLedger is built for iOS, Android and the web, so your wallets, spending and plans fit into everyday life. Visit the app page for mobile downloads, or get started in your browser.", topic: "Getting started" },
  { q: "How much does it cost?", a: !PRICING_PUBLISHED ? PLANS_TBC : `Personal is ${price("personal", "weekly")} a week or ${price("personal", "monthly")} a month. VIP is ${price("vip", "weekly")} a week or ${price("vip", "monthly")} a month. Business is ${price("business", "monthly")} a month and is not offered weekly. All three are also offered yearly. Online subscription checkout has not launched yet.`, topic: "Plans" },
  { q: "What can I do with a business workspace?", a: PRICING_PUBLISHED ? "Keep business wallets and categories separate from personal money. The features and pricing pages show what the Business plan includes." : "Keep business wallets and categories separate from personal money. The features page shows what OneLedger can do.", topic: "Spaces" },
  { q: "Can I start without a capture connection?", a: "Manual transaction recording is available. Supported SMS capture depends on a supported device and provider. You can begin with manual records.", topic: "Getting started" },
  { q: "Can I share a plan with my partner or family?", a: !PRICING_PUBLISHED ? "Shared Spaces support shared goals, an inbox and selected accounts. Which plans include them will be published with plans and prices." : "Shared Spaces are listed on VIP and Business. They support shared goals, an inbox and selected accounts. What each plan includes and its limits are listed on the features and pricing pages.", topic: "Spaces" },
  { q: "Does a savings goal set money aside?", a: "A savings goal tracks the progress you record. It does not reserve funds or transfer money between accounts.", topic: "Your money" },
  { q: "Why can’t I see a feature in my account?", a: "Some features depend on your plan, your device or supported providers. Check what your plan includes and its limits before relying on a feature.", topic: "Plans" },
  { q: "How do I recover access to my account?", a: "Use the Forgot your password link on the customer app’s sign-in page. Follow the recovery instructions sent to the email address you use for your account.", topic: "Your account" },
  { q: "Where can I review my account data?", a: "Sign in to the customer app to review your records and the controls under Settings → Privacy. The published privacy policy describes how the website, web app and phone apps handle data.", topic: "Your account" },
];
