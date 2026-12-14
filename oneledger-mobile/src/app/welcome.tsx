import { useContext } from "react";

import { journeyFlow } from "@/features/journey/enabled";
import { JourneyQuestions } from "@/features/journey/JourneyQuestions";
import { setPendingSignUp } from "@/features/welcome/pending-sign-up";
import { WelcomeContext } from "@/features/welcome/WelcomeContext";
import { WelcomePages } from "@/features/welcome/WelcomePages";

export default function Welcome() {
  const done = useContext(WelcomeContext);
  // The journey marks the welcome as seen only when the person signs in: until then a
  // restart brings them back to the step they were on.
  if (journeyFlow()) return <JourneyQuestions entry="welcome" onSignIn={done} />;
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
