import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import RequestNew from "@/app/(app)/request-new";
import { createRequest } from "@/features/requests/actions";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-crypto", () => ({ getRandomBytes: (n: number) => new Uint8Array(n).fill(1) }));
jest.mock("@/features/requests/actions", () => ({ createRequest: jest.fn() }));

beforeEach(() => { (createRequest as jest.Mock).mockReset().mockResolvedValue({ ok: true, id: "new-id", url: null }); });
it("requires a fixed amount by default", async () => {
  await render(<RequestNew />);
  await fireEvent.press(screen.getByRole("button", { name: "Create request" }));
  expect(await screen.findByText("Enter an amount greater than zero.")).toBeTruthy();
  expect(createRequest).not.toHaveBeenCalled();
});
it("creates an explicit open-amount request without sending zero or a guessed amount", async () => {
  await render(<RequestNew />);
  await fireEvent.press(screen.getByRole("button", { name: "Payer chooses" }));
  expect(screen.queryByLabelText("Amount")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Mobile Money number"), "0788123456");
  await fireEvent.changeText(screen.getByLabelText("Name the payer will see"), "Test owner");
  await fireEvent.press(screen.getByRole("button", { name: "Create request" }));
  await waitFor(() => expect(createRequest).toHaveBeenCalledWith(expect.objectContaining({ open_amount: true, amount_minor: null, currency: "RWF", recipient_display: "Test owner" })));
  expect(await screen.findByText("Already created")).toBeTruthy();
});
