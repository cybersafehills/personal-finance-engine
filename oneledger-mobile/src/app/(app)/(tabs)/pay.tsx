import { ExpressHome } from "@/features/app-experience/ExpressHome";

// Pay as a destination: the Express start screen (features/app-experience).
// It is not a slot in the dock - the centre Pay button still opens the quick
// Pay sheet - but it is where an Express launch lands, and where "Open Pay"
// links go. Reaching it never changes the saved App Experience.
export default function PayTab() {
  return <ExpressHome />;
}
