import { MinimalPay } from "@/features/app-experience/MinimalPay";

// Pay as a destination: Minimal mode's start screen (features/app-experience).
// In Minimal it is the first of three tabs; in Classic it is not in the dock - the
// centre Pay button still opens the quick Pay sheet - but "Open Pay" links land here.
// Reaching it never changes the saved App Experience.
export default function PayTab() {
  return <MinimalPay />;
}
