"use server";
import { redirect } from "next/navigation";
import { generateOwnDailyReport } from "../../lib/report-on-demand";

export async function requestDailyReport(): Promise<void> {
  const result = await generateOwnDailyReport();
  if (result.status === "generated" || result.status === "already_exists") redirect(`/reports/${result.reportRunId}`);
  redirect(`/reports?generation=${result.status}`);
}
