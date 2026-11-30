import Link from "next/link";
import { FoldFigure } from "../../components/brand/FoldFigure";
import { isFoldEnabled } from "../../lib/brand/flags";
import styles from "../../components/auth/AuthForm.module.css";
import { OneLedgerLogo } from "../../components/brand/OneLedgerLogo";
import { internalRedirectPath } from "../../lib/internal-redirect";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = internalRedirectPath(typeof next === "string" ? next : null);

  return (
    <section className={styles.page} aria-labelledby="login-heading">
      <div className={styles.content}>
        <OneLedgerLogo theme="white" height={30} className={styles.logo} />
        {isFoldEnabled() && (
          <div className={styles.mascot}>
            <FoldFigure pose="welcome" height={104} />
          </div>
        )}
        <div className={styles.heading}>
          <h1 id="login-heading">Welcome back.</h1>
          <p>Sign in to see your money.</p>
        </div>
        <LoginForm next={nextPath} />
        <p className={styles.signup}>
          <Link href="/signup">New here? Create your account</Link>
        </p>
      </div>
    </section>
  );
}
