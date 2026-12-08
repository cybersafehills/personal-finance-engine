import { MONTHLY_RWF, formatRwf } from "./plans";
export const QUESTIONS = [
  { q: "What is OneLedger?", a: "OneLedger is a personal finance app for organising wallets and transactions, understanding spending, and planning with budgets and reports.", topic: "Getting started" },
  { q: "Does OneLedger hold my money?", a: "OneLedger is a tracking and insight tool. It does not hold your funds. Payment utilities depend on the providers and features available in your account.", topic: "Your money" },
  { q: "Can I use it on my phone?", a: "OneLedger is built for iOS, Android and the web, so your wallets, spending and plans fit into everyday life. Visit the app page for mobile downloads, or get started in your browser.", topic: "Getting started" },
  { q: "How much does it cost?", a: `Personal is ${formatRwf(MONTHLY_RWF.personal)} a month, VIP is ${formatRwf(MONTHLY_RWF.vip)} and Business is ${formatRwf(MONTHLY_RWF.business)}. Switch between monthly and yearly pricing to compare the full plan totals. Online subscription checkout has not launched yet.`, topic: "Plans" },
  { q: "What can I do with a business workspace?", a: "Keep business wallets and categories separate from personal money. Some business capabilities are in limited rollout; the features page lists availability.", topic: "Spaces" },
  { q: "Can I start without a capture connection?", a: "Manual transaction recording is available. Supported SMS capture is in limited rollout and depends on a supported device and provider. You can begin with manual records.", topic: "Getting started" },
  { q: "Can I share a plan with my partner or family?", a: "Shared Spaces are listed on VIP and Business. They support shared goals, an inbox and selected accounts. Feature availability and plan limits are listed on the features and pricing pages.", topic: "Spaces" },
  { q: "Does a savings goal set money aside?", a: "A savings goal tracks the progress you record. It does not reserve funds or transfer money between accounts.", topic: "Your money" },
  { q: "Why can’t I see a feature in my account?", a: "Some features are in limited rollout, or depend on supported providers. Check the availability labels and the limits for your plan before relying on a feature.", topic: "Plans" },
  { q: "How do I recover access to my account?", a: "Use the Forgot your password link on the customer app’s sign-in page. Follow the recovery instructions sent to the email address you use for your account.", topic: "Your account" },
  { q: "Where can I review my account data?", a: "Sign in to the customer app to review your records and the controls under Settings → Privacy. The published mobile app privacy policy describes the mobile app’s data handling.", topic: "Your account" },
];
