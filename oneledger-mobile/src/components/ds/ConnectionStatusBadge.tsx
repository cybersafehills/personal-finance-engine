import { Badge, type BadgeVariant } from "./Badge";
import { getMessages } from "@/i18n/messages";

// The canonical 7-state connection vocabulary. Labels and hints are copied
// from web/components/ds/StatusBadge.tsx and must stay identical, so
// "stale" never reads differently on the phone than on the web.

export const CONNECTION_STATUSES = [
  "setup",
  "testing",
  "healthy",
  "stale",
  "paused",
  "error",
  "revoked",
] as const;

export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

const VARIANTS: Record<ConnectionStatus, BadgeVariant> = {
  setup: "neutral", testing: "neutral", healthy: "positive", stale: "attention", paused: "neutral", error: "attention", revoked: "neutral",
};

/** Words in the chosen language, read when drawn. */
function display(status: ConnectionStatus) {
  const table = getMessages().insights.ds.connection;
  const key: ConnectionStatus = status in VARIANTS ? status : "error";
  return { ...table[key], variant: VARIANTS[key] };
}

export function connectionStatusLabel(status: ConnectionStatus): string {
  return display(status).label;
}

export function connectionStatusHint(status: ConnectionStatus): string {
  return display(status).hint;
}

export function ConnectionStatusBadge({ status }: { status: ConnectionStatus }) {
  const d = display(status);
  return <Badge variant={d.variant}>{d.label}</Badge>;
}
