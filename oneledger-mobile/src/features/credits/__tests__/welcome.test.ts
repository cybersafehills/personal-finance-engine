import { setLocale } from "@/i18n";
import { claimWelcomeCredits } from "../welcome";
import { hasWelcome, noteName } from "../words";

const mockRpc = jest.fn();
jest.mock("@/api/supabase", () => ({ supabase: { rpc: (name: string) => mockRpc(name) } }));

afterEach(() => setLocale("en"));

it("asks the database and reports what it answered", async () => {
  mockRpc.mockResolvedValueOnce({ data: { granted: true }, error: null });
  expect(await claimWelcomeCredits()).toBe("granted");
  expect(mockRpc).toHaveBeenCalledWith("claim_welcome_credits");
  mockRpc.mockResolvedValueOnce({ data: { granted: false, reason: "unverified" }, error: null });
  expect(await claimWelcomeCredits()).toBe("unverified");
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: "no" } });
  expect(await claimWelcomeCredits()).toBe("error");
  mockRpc.mockRejectedValueOnce(new Error("offline"));
  expect(await claimWelcomeCredits()).toBe("error");
});

it("translates the server's reward names and keeps staff notes", () => {
  setLocale("fr");
  expect(noteName("Setup complete reward")).toBe("Récompense de fin de configuration");
  expect(noteName("Merci pour votre aide")).toBe("Merci pour votre aide");
  expect(hasWelcome([null, "Welcome credits"])).toBe(true);
  expect(hasWelcome(["Setup complete reward"])).toBe(false);
});
