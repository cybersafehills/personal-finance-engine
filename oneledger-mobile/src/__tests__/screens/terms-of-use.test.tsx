import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import TermsOfUse from "@/app/terms-of-use";
import { TERMS_OF_USE } from "@/features/legal/content";
import { router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));

it("shows the whole Terms of Use inside the app", async () => {
  await render(<TermsOfUse />);
  expect(screen.getByRole("header", { name: "OneLedger Terms of Use" })).toBeTruthy();
  expect(screen.getByText(`Last updated: ${TERMS_OF_USE.updated}`)).toBeTruthy();
  for (const section of TERMS_OF_USE.sections) if (section.title) expect(screen.getByRole("header", { name: section.title })).toBeTruthy();
  // Apple asks for the renewal terms to be readable from the plans page.
  expect(screen.getByText(/cancel at least 24 hours before the current period ends/)).toBeTruthy();
});

it("leads to the Privacy Policy and writes to the address the Terms name", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await render(<TermsOfUse />);
  await fireEvent.press(screen.getByRole("link", { name: /Privacy Policy/ }));
  expect(router.push).toHaveBeenCalledWith("/privacy-policy");
  await fireEvent.press(screen.getByRole("button", { name: "Email contact@cybersafehills.com" }));
  expect(openURL).toHaveBeenCalledWith("mailto:contact@cybersafehills.com");
  openURL.mockRestore();
});
