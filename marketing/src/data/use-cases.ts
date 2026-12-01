export const USE_CASES = [
  {
    slug: "personal", label: "For you", title: "Everyday money. A little more clarity.",
    summary: "Bring your wallets, purchases and plans into one picture.",
    intro: "Money moves between the accounts you use every day. Keep a record you can return to, understand your spending and give the next month some direction.",
    preview: "spending", previewTitle: "An ordinary month, easier to follow.",
    previewCopy: "A category view turns a list of transactions into something you can act on. Review the details before changing your budget.",
    steps: [
      { title: "Start with your wallets", text: "Add the financial accounts you want to track. Manual records give you a starting point without waiting for a supported capture connection." },
      { title: "Put spending in context", text: "Record income and expenses, review categories and use search to find the transaction behind a total." },
      { title: "Make a plan you can revisit", text: "Set a budget or savings goal. Check progress against the activity you have recorded and adjust as life changes." },
    ],
    features: ["Wallets / financial accounts", "Manual transaction recording", "Active budgets", "Active savings goals"],
    note: "The Personal plan includes up to 5 wallets, 5 active budgets and 3 active savings goals. Compare plans for the full limits.",
  },
  {
    slug: "shared", label: "With your people", title: "Shared plans. A clearer conversation.",
    summary: "Make room for the goals and accounts you manage together.",
    intro: "A household plan works better when everyone knows what it includes. Use a Shared Space for the financial information you choose to manage with a partner or family.",
    preview: "shared", previewTitle: "A shared goal, without the guesswork.",
    previewCopy: "Keep the selected accounts and goals that belong to the household in a shared context. An illustrative goal can make the next conversation easier to start.",
    steps: [
      { title: "Choose what belongs together", text: "Decide which accounts and goals are part of your shared plan. Keep the purpose of the Space clear." },
      { title: "Review the same picture", text: "Use the shared inbox, selected accounts and goals to follow the records you manage together." },
      { title: "Return to the plan", text: "Review progress together and update the records as circumstances change. A goal tracks progress; it does not move or reserve funds." },
    ],
    features: ["Shared Space with a partner or family", "Active savings goals", "Transaction categories", "Role-based access"],
    note: "Shared Spaces are listed on VIP and Business. Role-based access is in limited rollout; check what is enabled in your account.",
  },
  {
    slug: "business", label: "For your business", title: "Business money. In its own space.",
    summary: "Keep business wallets and records separate from personal activity.",
    intro: "A clearer business record starts with a clear boundary. Organise the wallets, categories and transactions that belong to your business in a dedicated workspace.",
    preview: "business", previewTitle: "A place for the business details.",
    previewCopy: "Use categories and a dedicated workspace to make income and expenses easier to review. Reports and supported exports help you take the recorded picture with you.",
    steps: [
      { title: "Set the boundary", text: "Use a dedicated business workspace for the wallets and activity that belong to the business." },
      { title: "Keep the record useful", text: "Categorise business income and expenses. Review transactions regularly so the record reflects what happened." },
      { title: "Review and export", text: "Use available reports and supported export formats to review your recorded activity outside the app when needed." },
    ],
    features: ["Dedicated business workspace", "Business wallets and categorisation", "Financial reports", "Business cash-flow analysis and summaries", "Authorised users"],
    note: "Business team seats and business cash-flow summaries are planned. OneLedger does not replace accounting, tax or professional advice.",
  },
] as const;
