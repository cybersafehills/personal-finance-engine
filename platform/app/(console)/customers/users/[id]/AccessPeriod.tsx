"use client";

import { useState } from "react";
import { inputCls } from "../../../../../components/ui/primitives";
import { PERIODS } from "../../../../../lib/console/access-grants";

/** How long the access lasts. The date box appears only when it is used. */
export function AccessPeriod() {
  const [period, setPeriod] = useState("3");
  return (
    <>
      <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">How long</span>
        <select name="period" value={period} onChange={(e) => setPeriod(e.target.value)} className={`${inputCls} w-full`}>
          {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select></label>
      {period === "custom" ? (
        <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Last day of access</span>
          <input type="date" name="end_day" required className={`${inputCls} w-full`} /></label>
      ) : null}
    </>
  );
}
