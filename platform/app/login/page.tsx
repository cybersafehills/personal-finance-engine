import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, AuthStage } from "../../components/auth/AuthStage";
import { PasswordField } from "../../components/auth/PasswordField";
import { signIn } from "./actions";
import { SubmitButton } from "../../components/ui/SubmitButton";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <AuthStage
      title="Platform Console"
      lead="Authorised staff only."
      pose="seated"
      line="Every session needs a second step before any data is shown."
    >
      <form action={signIn} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className={AUTH_LABEL}>Work email</label>
          <input id="email" name="email" type="email" autoComplete="username" required className={AUTH_INPUT} />
        </div>
        <PasswordField />
        {error ? (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
            Sign-in failed. Check your details and try again.
          </p>
        ) : null}
        <SubmitButton type="submit" className={AUTH_BUTTON}>Continue</SubmitButton>
      </form>
      <p className="text-center text-sm text-text-3">A second step is required every session.</p>
    </AuthStage>
  );
}
