import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";

import { PageHeader } from "../../../../components/PageHeader";
import { NewRequestForm } from "../../../../components/support/SupportForms";
import { supabaseSession } from "../../../../lib/supabase-session-server";
import { supportEnabled } from "../../../../lib/support/model";
import { createRequestAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "New support request" };

export default async function NewSupportRequestPage() {
  if (!supportEnabled(process.env.SUPPORT_ENABLED)) notFound();
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fsettings%2Fsupport%2Fnew");
  return (
    <div>
      <PageHeader backHref="/settings/support" title="New request" subtitle="Tell us what you need help with." />
      <NewRequestForm action={createRequestAction} clientToken={randomUUID()} />
    </div>
  );
}
