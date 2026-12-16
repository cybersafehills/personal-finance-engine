import type { IntentId } from "./flow";

// What the preview says for each intent. Only capabilities the catalogue lists are named, and
// there are no numbers, scores or predictions: this is not an analysis of anyone's money.
export const PREVIEW_POINTS: Record<IntentId, readonly string[]> = {
  personal_finances: ["Record and search everyday transactions", "Organise your wallets in one place", "Set budgets and savings goals"],
  understand_spending: ["See where your money goes, by category", "Daily summaries and spending analysis", "Search and filter your history"],
  household: ["Share goals and selected accounts in a Shared Space", "Budget together with people you trust", "Keep your own accounts private"],
  business: ["A dedicated business workspace, separate from personal money", "Business wallets and categories", "Business summaries and up to 3 people, including you"],
  multiple_wallets: ["See every wallet side by side", "Understand activity across wallets together", "Capture supported mobile money transactions"],
  build_habits: ["Budgets and savings goals you set yourself", "Recurring transaction tracking", "Gentle summaries to keep you on track"],
};
