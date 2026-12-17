import { Skeleton } from "../../components/ui/primitives";

// Shown the moment a console link is clicked, while the server builds the page.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="mb-4 h-8 w-56" />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
