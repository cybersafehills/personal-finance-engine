import { useContext } from "react";

import { setPendingSignUp } from "@/features/welcome/pending-sign-up";
import { WelcomeContext } from "@/features/welcome/WelcomeContext";
import { WelcomePages } from "@/features/welcome/WelcomePages";

export default function Welcome() {
  const done = useContext(WelcomeContext);
  return (
    <WelcomePages
      onSignIn={done}
      onCreateAccount={() => {
        // Accounts are made in the app: finish the welcome, then open sign-up.
        setPendingSignUp();
        done();
      }}
    />
  );
}
