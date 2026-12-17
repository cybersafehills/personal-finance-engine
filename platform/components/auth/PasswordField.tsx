"use client";

import { useState } from "react";
import { AUTH_INPUT, AUTH_LABEL } from "./AuthStage";

export function PasswordField() {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="password" className={AUTH_LABEL}>Password</label>
      <div className="relative">
        <input
          id="password"
          name="password"
          type={shown ? "text" : "password"}
          autoComplete="current-password"
          required
          className={`${AUTH_INPUT} pr-20`}
        />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? "Hide password" : "Show password"}
          className="absolute right-1 top-1 flex h-11 min-w-11 items-center justify-center px-2 text-sm font-semibold text-text-2"
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}
