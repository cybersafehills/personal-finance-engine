import { render, screen } from "@testing-library/react-native";

import Inbox from "@/app/(app)/(tabs)/inbox";
import Categories from "@/app/(app)/categories";
import { resetLocaleForTests, setLocale } from "@/i18n/store";
import { resetRouterMock } from "@/test/router-mock";

const mockFetchInbox = jest.fn();
const mockFetchCategories = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/mobile-api", () => ({ fetchInbox: () => mockFetchInbox(), fetchCategories: () => mockFetchCategories() }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://app.example.test" } }));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));

beforeEach(() => {
  resetRouterMock();
  setLocale("fr", { persist: false });
});
afterEach(() => resetLocaleForTests());

describe("Activity screens in French", () => {
  it("shows the Inbox, including the fixed sentences the server writes", async () => {
    mockFetchInbox.mockResolvedValue({
      ok: true,
      inbox: {
        total: 1,
        criticalCount: 1,
        highCount: 0,
        items: [{
          id: "conn-1", kind: "connector_health", priority: "critical",
          title: "MTN connection failed", description: "The connector has stopped delivering fresh data.",
          href: "/integrations/connections", actionableSince: null, affectedCount: 3, actions: [],
        }],
      },
    });
    await render(<Inbox />);

    expect(await screen.findByText("La connexion MTN a échoué")).toBeTruthy();
    expect(screen.getByText("La connexion ne transmet plus de nouvelles données.")).toBeTruthy();
    expect(screen.getByText("3 éléments")).toBeTruthy();
    expect(screen.getByText("Urgent (1)")).toBeTruthy();
    expect(screen.getByText("Ouvrir sur le Web")).toBeTruthy();
  });

  it("shows Categories with French counts and money, keeping the person's category names", async () => {
    mockFetchCategories.mockResolvedValue({
      ok: true,
      truncated: false,
      categories: [
        { category: "Food", totalRwf: 52_000, transactionCount: 12 },
        { category: "Uncategorized", totalRwf: 1_000, transactionCount: 1 },
      ],
    });
    await render(<Categories />);

    expect(await screen.findByText("Food")).toBeTruthy();
    expect(screen.getByText("Règles de classement")).toBeTruthy();
    expect(screen.getByText("Sans catégorie")).toBeTruthy();
    expect(screen.getByText("12 transactions")).toBeTruthy();
    expect(screen.getByText("1 transaction")).toBeTruthy();
    expect(screen.getByText(/^52\s000\sRWF$/)).toBeTruthy();
  });
});
