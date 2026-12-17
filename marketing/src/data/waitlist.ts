// Waitlist questions. The values are checked again by web/lib/waitlist.ts and
// the database (supabase/migrations/20270205000000_launch_waitlist.sql); the
// console labels them in platform/lib/waitlist.ts.
export const WAITLIST_QUESTIONS = [
  {
    name: "heard_from",
    legend: "Where did you hear about us?",
    options: [
      ["website", "Our website"],
      ["instagram", "Instagram"],
      ["x", "X (Twitter)"],
      ["threads", "Threads"],
      ["whatsapp", "WhatsApp"],
      ["friend", "A friend"],
      ["other", "Somewhere else"],
    ],
  },
  {
    name: "main_goal",
    legend: "What would you try first?",
    options: [
      ["one_view", "All my money in one view"],
      ["spending", "See where it goes"],
      ["fees", "Pay less in fees"],
      ["savings", "Budgets and savings goals"],
      ["get_paid", "Get paid with a link"],
    ],
  },
  {
    name: "phone",
    legend: "Which phone do you use?",
    options: [
      ["iphone", "iPhone"],
      ["android", "Android"],
      ["other", "Something else"],
    ],
  },
] as const;
