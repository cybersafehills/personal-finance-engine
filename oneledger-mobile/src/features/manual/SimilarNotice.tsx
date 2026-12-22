import { Button, Card, Text } from "@/components/ds";
import { duplicateSourceLabel } from "@/features/transactions/duplicates";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";

import type { SimilarEntry } from "./similar";

/** Shown instead of saving when the typed entry may already be recorded. The person decides. */
export function SimilarNotice({
  entries,
  saving,
  onOpen,
  onSaveAnyway,
}: {
  entries: SimilarEntry[];
  saving: boolean;
  onOpen: (transactionId: string) => void;
  onSaveAnyway: () => void;
}) {
  const t = useMessages().activity.manual;
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong" accessibilityRole="alert">
        {t.similarTitle}
      </Text>
      <Text variant="label" color="textSecondary">
        {t.similarDetail}
      </Text>
      {entries.map((entry) => {
        const what = `${entry.counterparty ?? duplicateSourceLabel(entry.source)} · ${formatDateTime(entry.occurredAt)}`;
        return (
          <Button
            key={entry.id}
            label={what}
            accessibilityLabel={t.openSimilar(what)}
            variant="secondary"
            fullWidth
            disabled={saving}
            onPress={() => onOpen(entry.id)}
          />
        );
      })}
      <Button label={t.saveAnyway} fullWidth loading={saving} onPress={onSaveAnyway} />
    </Card>
  );
}
