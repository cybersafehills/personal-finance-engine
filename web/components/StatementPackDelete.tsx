"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteStatementPackAction } from "../app/reports/statements/actions";
import { DestructiveConfirm } from "./ds/DestructiveConfirm";

export function StatementPackDelete({ packUuid }: { packUuid: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    setError(null);
    return new Promise<void>((done) => {
      start(async () => {
        try {
          const result = await deleteStatementPackAction(packUuid);
          if (result.ok) router.refresh();
          else setError(result.error ?? "Couldn't delete this pack. Try again.");
        } finally {
          done();
        }
      });
    });
  }

  return (
    <>
      <DestructiveConfirm
        triggerLabel={pending ? "…" : "Delete"}
        triggerClassName="text-xs font-medium text-attention disabled:opacity-50"
        title="Delete this pack?"
        body="The pack is removed. The statements inside it are kept."
        confirmLabel="Delete"
        holdToConfirm
        disabled={pending}
        onConfirm={remove}
      />
      {error && <p role="alert" className="basis-full text-xs text-attention">{error}</p>}
    </>
  );
}
