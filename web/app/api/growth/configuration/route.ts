import { NextResponse } from "next/server";
import { questionOrder } from "../../../../shared/growth-flow";

/** Public, cacheable configuration contains only approved step identifiers and a version. */
export async function GET() {
  if (process.env.GROWTH_CONFIGURATION_ENABLED !== "true") return NextResponse.json({configuration:null});
  const { supabaseServer } = await import("../../../../lib/supabase-server");
  const {data,error} = await supabaseServer().from("growth_presentations").select("id,question_order").eq("status","active").maybeSingle();
  if (error || !data) return NextResponse.json({configuration:null});
  return NextResponse.json({configuration:{id:data.id,question_order:questionOrder(data.question_order)}},
    {headers:{"Cache-Control":"public, max-age=30, stale-while-revalidate=30"}});
}
