import { AccountJourney } from "../../../components/auth/AccountJourney";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AccountJourney>{children}</AccountJourney>;
}
