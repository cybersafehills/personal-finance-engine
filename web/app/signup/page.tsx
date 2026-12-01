import { ConversionMilestone } from "../../components/auth/ConversionMilestone";
import Link from "next/link";
import { FoldFigure } from "../../components/brand/FoldFigure";
import { OneLedgerLogo } from "../../components/brand/OneLedgerLogo";
import styles from "../../components/auth/AuthForm.module.css";
import { isFoldEnabled } from "../../lib/brand/flags";
import { internalRedirectPath } from "../../lib/internal-redirect";
import { SignUpForm } from "./SignUpForm";

export const dynamic = "force-dynamic";

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const { next } = await searchParams;
  const nextPath = internalRedirectPath(typeof next === "string" ? next : null);

  return (
    <section className={styles.page} aria-labelledby="signup-heading">
      <ConversionMilestone />
      <div className={styles.content}>
        <OneLedgerLogo theme="white" height={30} className={styles.logo} />
        {isFoldEnabled() && (
          <div className={`${styles.mascot} ${styles.signupMascot}`}>
            <FoldFigure pose="guide" height={88} />
          </div>
        )}
        <div className={styles.heading}>
          <h1 id="signup-heading">Create your account.</h1>
          <p>Bring your money together. See what comes next.</p>
        </div>
        <SignUpForm next={nextPath} />
        <p className={styles.signup}>
          <Link href="/login">Already have an account? Sign in</Link>
        </p>
      </div>
    </section>
  );
}
