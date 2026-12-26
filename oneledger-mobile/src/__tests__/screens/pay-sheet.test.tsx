import * as Linking from "expo-linking";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { NavigationChromeContext, type NavigationChromeValue } from "@/components/shell/NavigationChromeContext";
import { PayLauncher } from "@/components/shell/PayLauncher";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://www.example.test" } }));
// The sheet always sits in the signed-in area; the Pay suggestion at its top reads the session.
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: { id: "u1" } } }), useSessionUserId: () => "u1" }));

const onClose = jest.fn();
const ON = { pay: true, assistedPay: true, ussdDirectory: true, scanToPay: true };

beforeEach(() => {
  resetRouterMock();
  onClose.mockReset();
  (Linking.openURL as jest.Mock).mockReset();
});

describe("Pay launcher", () => {
  it("prepares a person payment in the app and closes", async () => {
    await render(<PayLauncher onClose={onClose} config={ON} />);
    await fireEvent.press(screen.getByRole("button", { name: "Pay a person" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/pay-new", params: { type: "pay_person" } });
    expect(onClose).toHaveBeenCalled();
  });

  it("leaves out the prepare-here actions where assisted pay is off, with no placeholder in their place", async () => {
    await render(<PayLauncher onClose={onClose} config={{ pay: true, assistedPay: false }} />);
    expect(screen.queryByRole("button", { name: "Pay a person" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pay a merchant" })).toBeNull();
    expect(screen.queryByText(/coming later/i)).toBeNull();
    // Everything still offered can be pressed.
    for (const name of ["Buy electricity", "Buy airtime or data", "Government services"]) expect(screen.getByRole("button", { name })).toBeEnabled();
  });

  it.each([
    ["Buy airtime or data", "airtime_data"],
  ])("%s opens the in-app directory on %s, not the web", async (label, category) => {
    await render(<PayLauncher onClose={onClose} config={ON} />);
    await fireEvent.press(screen.getByRole("button", { name: label }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/ussd", params: { category, title: label } });
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("opens the Government services page, even where the directory is off", async () => {
    await render(<PayLauncher onClose={onClose} config={{ pay: true }} />);
    await fireEvent.press(screen.getByRole("button", { name: "Government services" }));
    expect(router.push).toHaveBeenCalledWith("/government");
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("no longer offers Pay a bill, and lays the tiles out as person, merchant, electricity, airtime, government, eKash", async () => {
    await render(<PayLauncher onClose={onClose} config={ON} />);
    expect(screen.queryByRole("button", { name: "Pay a bill" })).toBeNull();
    const order = ["Pay a person", "Pay a merchant", "Buy electricity", "Buy airtime or data", "Government services", "Use eKash"];
    const labels = screen.getAllByRole("button").map((b) => b.props.accessibilityLabel).filter((l) => order.includes(l));
    expect(labels).toEqual(order);
  });

  it("opens the eKash page from its own tile, even where assisted pay is off", async () => {
    await render(<PayLauncher onClose={onClose} config={{ pay: true }} />);
    await fireEvent.press(screen.getByRole("button", { name: "Use eKash" }));
    expect(router.push).toHaveBeenCalledWith("/ekash");
    expect(onClose).toHaveBeenCalled();
  });

  it("falls back to the web page for those tiles only where the directory is off", async () => {
    await render(<PayLauncher onClose={onClose} config={{ pay: true, assistedPay: true }} />);
    await fireEvent.press(screen.getByRole("button", { name: "Buy electricity" }));
    expect(Linking.openURL).toHaveBeenCalledWith("https://www.example.test/pay/new/buy_electricity");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("opens Utilities and the electricity form in the app, only where the directory is on", async () => {
    const view = await render(<PayLauncher onClose={onClose} config={ON} />);
    await fireEvent.press(screen.getByRole("button", { name: "Utilities" }));
    expect(router.push).toHaveBeenCalledWith("/utilities");
    await fireEvent.press(screen.getByRole("button", { name: "Buy electricity" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/pay-utility", params: { type: "buy_electricity" } });
    await view.unmount();
    await render(<PayLauncher onClose={onClose} config={{ pay: true }} />);
    expect(screen.queryByRole("button", { name: "Utilities" })).toBeNull();
  });

  it.each([
    ["nothing can be paid or is saved", { any: false, electricity: false }, false, false],
    ["only another utility can be paid", { any: true, electricity: false }, true, false],
    ["electricity can be paid or a meter is saved", { any: true, electricity: true }, true, true],
    // Loading, offline or a failed read.
    ["it isn't known", null, true, true],
  ])("Utilities and electricity when %s", async (_when, utilities, list, electricity) => {
    await render(
      <NavigationChromeContext.Provider value={{ utilities } as NavigationChromeValue}>
        <PayLauncher onClose={onClose} config={ON} />
      </NavigationChromeContext.Provider>,
    );
    expect(!!screen.queryByRole("button", { name: "Utilities" })).toBe(list);
    expect(!!screen.queryByRole("button", { name: "Buy electricity" })).toBe(electricity);
    expect(screen.getByRole("button", { name: "Buy airtime or data" })).toBeTruthy();
  });

  it("opens the directory in the app where it is on", async () => {
    await render(<PayLauncher onClose={onClose} config={ON} />);
    await fireEvent.press(screen.getByRole("button", { name: "Open USSD directory" }));
    expect(router.push).toHaveBeenCalledWith("/ussd");
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("opens the directory on the web where it is off", async () => {
    await render(<PayLauncher onClose={onClose} config={{ pay: true }} />);
    await fireEvent.press(screen.getByRole("button", { name: "Open USSD directory" }));
    expect(Linking.openURL).toHaveBeenCalledWith("https://www.example.test/pay/ussd");
  });

  it("opens My Banks, only where the directory is on", async () => {
    const view = await render(<PayLauncher onClose={onClose} config={ON} />);
    await fireEvent.press(screen.getByRole("button", { name: "My Banks" }));
    expect(router.push).toHaveBeenCalledWith("/my-banks");
    expect(onClose).toHaveBeenCalled();
    await view.unmount();
    await render(<PayLauncher onClose={onClose} config={{ pay: true }} />);
    expect(screen.queryByRole("button", { name: "My Banks" })).toBeNull();
  });

  it("offers Scan to pay only where the server has it on", async () => {
    await render(<PayLauncher onClose={onClose} config={{ pay: true }} />);
    expect(screen.queryByRole("button", { name: "Scan to pay" })).toBeNull();
  });

  it("opens the scanner", async () => {
    await render(<PayLauncher onClose={onClose} config={ON} />);
    await fireEvent.press(screen.getByRole("button", { name: "Scan to pay" }));
    expect(router.push).toHaveBeenCalledWith("/scan");
  });

  it("holds only what is needed to start a payment: no activity, templates, recipients or favourites", async () => {
    await render(<PayLauncher onClose={onClose} config={{ ...ON, trustedRecipients: true }} />);
    for (const gone of ["View payment activity", "Use a payment template", "Saved recipients"]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
  });

  it("closes", async () => {
    await render(<PayLauncher onClose={onClose} config={{ pay: true }} />);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  describe("Request payment shortcut", () => {
    it("is offered only where payment requests are on", async () => {
      await render(<PayLauncher onClose={onClose} config={ON} />);
      expect(screen.queryByRole("button", { name: "Request payment" })).toBeNull();
    });

    it("opens the request form and closes the sheet", async () => {
      await render(<PayLauncher onClose={onClose} config={{ ...ON, paymentRequests: true }} />);
      await fireEvent.press(screen.getByRole("button", { name: "Request payment" }));
      expect(router.push).toHaveBeenCalledWith("/request-new");
      expect(onClose).toHaveBeenCalled();
    });

    it("has an info button that explains why, in plain words, and can be dismissed", async () => {
      await render(<PayLauncher onClose={onClose} config={{ ...ON, paymentRequests: true }} />);
      expect(screen.queryByText("Why request a payment?")).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "About requesting payment" }));
      expect(await screen.findByText("Why request a payment?")).toBeTruthy();
      expect(screen.getByText(/Use it when someone owes you money/)).toBeTruthy();
      // Opening the explanation does not navigate or close the sheet.
      expect(router.push).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole("button", { name: "Got it" }));
      expect(screen.queryByText("Why request a payment?")).toBeNull();
    });
  });

  it("puts Close below the content, not in the header", async () => {
    await render(<PayLauncher onClose={onClose} config={ON} />);
    const nodes = screen.getAllByRole("button").map((n) => n.props.accessibilityLabel);
    // Close is the last control, after the USSD directory button.
    expect(nodes[nodes.length - 1]).toBe("Close");
    expect(nodes.indexOf("Close")).toBeGreaterThan(nodes.indexOf("Open USSD directory"));
  });

  describe("highlighted shortcuts", () => {
    const BOTH = { ...ON, paymentRequests: true };

    it("have no arrow: they are features, not links to follow", async () => {
      await render(<PayLauncher onClose={onClose} config={BOTH} />);
      expect(screen.queryByTestId("icon-chevron-right")).toBeNull();
    });

    it("Request payment has its own hand-and-coin icon, not the generic arrow", async () => {
      await render(<PayLauncher onClose={onClose} config={BOTH} />);
      expect(screen.getByTestId("icon-hand-coin")).toBeTruthy();
    });

    it("Scan to pay has an info button too, with its own plain-words explanation", async () => {
      await render(<PayLauncher onClose={onClose} config={BOTH} />);
      await fireEvent.press(screen.getByRole("button", { name: "About scan to pay" }));
      expect(await screen.findByText("When to use Scan to pay")).toBeTruthy();
      expect(screen.getByText(/no photo is taken or saved/)).toBeTruthy();
      expect(router.push).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole("button", { name: "Got it" }));
      expect(screen.queryByText("When to use Scan to pay")).toBeNull();
    });

    it("shows one explanation at a time", async () => {
      await render(<PayLauncher onClose={onClose} config={BOTH} />);
      await fireEvent.press(screen.getByRole("button", { name: "About requesting payment" }));
      expect(await screen.findByText("Why request a payment?")).toBeTruthy();
      expect(screen.queryByText("When to use Scan to pay")).toBeNull();
    });
  });
});

