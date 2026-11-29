import * as Linking from "expo-linking";
import { useContext } from "react";

import { WelcomeContext } from "@/features/welcome/WelcomeContext";
import { WelcomePages } from "@/features/welcome/WelcomePages";
import { config } from "@/lib/config";

export default function Welcome() {
  const done = useContext(WelcomeContext);
  return (
    <WelcomePages
      onSignIn={done}
      onCreateAccount={
        config.apiBaseUrl
          ? () => {
              // Accounts are made on the web for now; come back to sign in.
              done();
              void Linking.openURL(`${config.apiBaseUrl}/signup`);
            }
          : undefined
      }
    />
  );
}
