import Link from "next/link";
import { OneLedgerLogo } from "../brand/OneLedgerLogo";
import { FoldFigure } from "../brand/FoldFigure";
import { isFoldEnabled } from "../../lib/brand/flags";
import styles from "./AuthForm.module.css";

/** Shared presentation only: verification and recovery retain their own forms. */
export function AccountJourney({ children, setup = false }: { children: React.ReactNode; setup?: boolean }) {
  return <section className={`${styles.page} ${styles.journey} ${setup ? styles.setup : ""}`} aria-label={setup ? "Set up your OneLedger account" : "OneLedger account access"}>
    <div className={setup ? styles.setupContent : styles.content}>
      <Link href={setup ? "/" : "/login"} aria-label={setup ? "OneLedger home" : "OneLedger sign in"}><OneLedgerLogo theme="white" height={30} className={styles.logo} /></Link>
      {!setup && isFoldEnabled() && <div className={`${styles.mascot} ${styles.signupMascot}`}><FoldFigure pose="guide" height={88} /></div>}
      {children}
      <p className={styles.journeyHelp}><a href="https://www.oneledger.me/help">Need a little help?</a><span aria-hidden="true"> · </span><a href="https://www.oneledger.me/your-data">Your data & controls</a></p>
    </div>
  </section>;
}
