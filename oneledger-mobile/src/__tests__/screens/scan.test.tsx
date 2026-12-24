import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import Scan from "@/app/(app)/scan";
import { resetRouterMock, router } from "@/test/router-mock";

const mockRecognize = jest.fn();
const mockTakePicture = jest.fn();
const mockPoster = { available: true };
jest.mock("@/features/scan/poster-recognition", () => ({
  get canReadPoster() { return mockPoster.available; },
  recognizePoster: (uri: string) => mockRecognize(uri),
}));

const mockPhoto = jest.fn();
jest.mock("@/features/scan/poster-photo", () => ({
  preparePosterPhoto: (...a: unknown[]) => mockPhoto(...a),
}));

const mockClassify = jest.fn();
const mockPrepare = jest.fn();
const mockHandoff = jest.fn();
const mockCamera = { permission: { granted: true, canAskAgain: true } as { granted: boolean; canAskAgain: boolean } | null, request: jest.fn(), onScanned: undefined as undefined | ((e: { data: string }) => void) };

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn(), openSettings: jest.fn() }));
jest.mock("expo-camera", () => ({
  useCameraPermissions: () => [mockCamera.permission, mockCamera.request],
  CameraView: (props: { ref?: { current: unknown }; onCameraReady?: () => void; onBarcodeScanned?: (e: { data: string }) => void }) => {
    const React = jest.requireActual("react");
    React.useImperativeHandle(props.ref, () => ({ takePictureAsync: mockTakePicture }), []);
    const notifyReady = React.useRef(props.onCameraReady);
    React.useEffect(() => { notifyReady.current?.(); }, []);
    mockCamera.onScanned = props.onBarcodeScanned;
    return null;
  },
}));
jest.mock("@/api/mobile-api", () => ({
  classifyScan: (raw: string) => mockClassify(raw),
  prepareScan: (raw: string, amount?: number) => mockPrepare(raw, amount),
  recordPayHandoff: (...a: unknown[]) => mockHandoff(...a),
}));

const model = (over: Record<string, unknown> = {}) => ({
  class: "verified_ussd",
  route: { kind: "ussd", template: "*182*1*1*{phone}*{amount}#", literal: "*182*1*1*0788123456*1500#" },
  providerLabel: "MTN",
  providerVerified: true,
  recipientMasked: "•••• ••• 3456",
  amount: { minor: 1500, currency: "RWF" },
  amountEditable: false,
  reference: null,
  warnings: [],
  ...over,
});

async function scan(raw = "*182*1*1*0788123456*1500#") {
  await render(<Scan />);
  await act(async () => {
    mockCamera.onScanned?.({ data: raw });
  });
}

beforeEach(() => {
  resetRouterMock();
  mockPoster.available = true;
  mockRecognize.mockReset().mockResolvedValue("Izina ry’Umucuruzi:\nAIMEE\nKanda\n*182*8*1* 0 2 5 4 0 6 #");
  mockPhoto.mockReset().mockResolvedValue({ readUri: "file:///cache/cropped.jpg", photo: { uri: "data:image/jpeg;base64,AA", width: 4, height: 3 } });
  mockTakePicture.mockReset().mockResolvedValue({ uri: "file:///cache/poster.jpg" });
  [mockClassify, mockPrepare, mockHandoff, mockCamera.request, Linking.openURL as jest.Mock].forEach((m) => m.mockReset());
  mockCamera.permission = { granted: true, canAskAgain: true };
  mockCamera.onScanned = undefined;
  mockClassify.mockResolvedValue({ ok: true, result: { ok: true, model: model() } });
  mockPrepare.mockResolvedValue({ ok: true, outcome: { status: "prepared", intentId: "i1", telHref: "tel:*182*1*1*0788123456*1500%23", existed: false } });
  mockHandoff.mockResolvedValue({ ok: true });
  Platform.OS = "android";
});

describe("Scan to pay", () => {
  it("asks for camera access first, and explains that nothing is saved", async () => {
    mockCamera.permission = { granted: false, canAskAgain: true };
    await render(<Scan />);
    expect(await screen.findByText(/deleted after reading/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Allow camera" }));
    expect(mockCamera.request).toHaveBeenCalled();
  });

  it("points to settings when camera access was refused for good", async () => {
    mockCamera.permission = { granted: false, canAskAgain: false };
    await render(<Scan />);
    await fireEvent.press(await screen.findByRole("button", { name: "Open settings" }));
    expect(Linking.openSettings).toHaveBeenCalled();
  });

  it("classifies a scanned code and shows what it is before anything is prepared", async () => {
    await scan();
    expect(await screen.findByText("Review this payment")).toBeTruthy();
    expect(mockClassify).toHaveBeenCalledWith("*182*1*1*0788123456*1500#");
    expect(screen.getByText("RWF 1,500")).toBeTruthy();
    expect(mockPrepare).not.toHaveBeenCalled();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("only acts on the first code the camera reports", async () => {
    await scan();
    await act(async () => {
      mockCamera.onScanned?.({ data: "second" });
    });
    expect(mockClassify).toHaveBeenCalledTimes(1);
  });

  it("explains a rejected code in plain words and offers to scan again", async () => {
    mockClassify.mockResolvedValue({ ok: true, result: { ok: false, class: "suspicious", reason: "unsafe_scheme" } });
    await scan("javascript:alert(1)");
    expect(await screen.findByText("That code tries to open something that isn't a payment. It was blocked.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Scan again" })).toBeTruthy();
  });

  it("says when the check could not be made", async () => {
    mockClassify.mockResolvedValue({ ok: false, disabled: false, reason: "unavailable", message: "x" });
    await scan();
    expect(await screen.findByText(/couldn't check this code/)).toBeTruthy();
  });

  it("says so when Scan to pay is off for the account", async () => {
    mockClassify.mockResolvedValue({ ok: false, disabled: true, reason: "unavailable", message: "x" });
    await scan();
    expect(await screen.findByText(/isn't available on your account/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Scan again" })).toBeNull();
  });

  it("prepares a payment on tap, shows the code, and opens the dialer only on a further tap", async () => {
    await scan();
    await fireEvent.press(await screen.findByRole("button", { name: "Prepare payment" }));
    expect(await screen.findByLabelText("Code to dial: *182*1*1*0788123456*1500#")).toBeTruthy();
    expect(Linking.openURL).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Open phone dialer" }));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith("tel:*182*1*1*0788123456*1500%23"));
    expect(mockHandoff).toHaveBeenCalledWith("i1", { method: "dialer", outcome: "dialer_opened" });
    expect(await screen.findByText("Awaiting confirmation")).toBeTruthy();
    // Never claims the payment went through.
    expect(screen.queryByText(/payment (was )?(successful|complete|sent)/i)).toBeNull();
    expect(router.dismissTo).toHaveBeenCalledWith("/");
  });

  it("stays on this page when the hand-off couldn't be recorded, since Home could not follow it", async () => {
    mockHandoff.mockResolvedValue({ ok: false, message: "x" });
    await scan();
    await fireEvent.press(await screen.findByRole("button", { name: "Prepare payment" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open phone dialer" }));
    expect(await screen.findByText("Awaiting confirmation")).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("asks for an amount when the code has none, and validates it before sending", async () => {
    mockClassify.mockResolvedValue({
      ok: true,
      result: { ok: true, model: model({ class: "oneledger_payment", route: { kind: "oneledger", provider: "mtn", merchantIdMasked: "••12", currency: "RWF" }, amount: null, amountEditable: true, warnings: ["merchant_unverified"] }) },
    });
    await scan("OLPAY");
    const prepare = await screen.findByRole("button", { name: "Prepare payment" });
    expect(prepare.props.accessibilityState.disabled).toBe(true);

    await fireEvent.changeText(screen.getByLabelText("Amount to pay (RWF)"), "12.5");
    await fireEvent.press(screen.getByRole("button", { name: "Prepare payment" }));
    expect(await screen.findByText("Enter a whole RWF amount, digits only.")).toBeTruthy();
    expect(mockPrepare).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText("Amount to pay (RWF)"), "2,500");
    await fireEvent.press(screen.getByRole("button", { name: "Prepare payment" }));
    await waitFor(() => expect(mockPrepare).toHaveBeenCalledWith("OLPAY", 2500));
  });

  it("opens a menu code without recording a payment", async () => {
    mockClassify.mockResolvedValue({ ok: true, result: { ok: true, model: model({ amount: null, route: { kind: "ussd", template: "*182*6*1#", literal: "*182*6*1#" } }) } });
    mockPrepare.mockResolvedValue({ ok: true, outcome: { status: "info_only", telHref: "tel:*182*6*1%23" } });
    await scan("*182*6*1#");
    await fireEvent.press(await screen.findByRole("button", { name: "Open USSD menu" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open USSD menu" }));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith("tel:*182*6*1%23"));
    expect(mockHandoff).not.toHaveBeenCalled();
  });

  it("explains a code with no verified route instead of offering to continue", async () => {
    mockClassify.mockResolvedValue({
      ok: true,
      result: { ok: true, model: model({ class: "provider_link", route: { kind: "provider_link", provider: "x", url: "https://x" }, amount: null }) },
    });
    await scan("https://x");
    expect(await screen.findByText(/no verified USSD path/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Prepare payment" })).toBeNull();
  });

  it("opens the phone dialer on iPhone too, like Pay does", async () => {
    Platform.OS = "ios";
    await scan();
    await fireEvent.press(await screen.findByRole("button", { name: "Prepare payment" }));
    const dial = await screen.findByRole("button", { name: "Open phone dialer" });
    expect(screen.getByRole("button", { name: "Share or copy code" })).toBeTruthy();
    expect(screen.queryByText(/On iPhone/)).toBeNull();
    await fireEvent.press(dial);
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/^tel:/)));
  });

  it("puts its title in the navigation header (the back arrow is native)", async () => {
    await render(<Scan />);
    expect(screen.getByRole("header", { name: "Scan to pay" })).toBeTruthy();
  });
});

describe("merchant posters", () => {
  async function capture() {
    await render(<Scan />);
    await fireEvent.press(screen.getByRole("button", { name: "Merchant poster" }));
    await fireEvent.press(screen.getByRole("button", { name: "Read merchant poster" }));
  }

  it("reads locally, preserves leading zero, and requires review before prefilling payment", async () => {
    await capture();
    expect(await screen.findByLabelText("Merchant code")).toHaveProp("value", "025406");
    expect(screen.getByLabelText("Merchant name (optional)")).toHaveProp("value", "AIMEE");
    expect(mockRecognize).toHaveBeenCalledWith("file:///cache/cropped.jpg");
    expect(mockClassify).not.toHaveBeenCalled();
    expect(mockPrepare).not.toHaveBeenCalled();
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Merchant code"), "025408");
    await fireEvent.press(screen.getByRole("button", { name: "Continue to merchant payment" }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay-new", params: { type: "pay_merchant", merchantCode: "025408", merchantName: "AIMEE" } });
  });

  it("rejects unreadable or unsupported codes and offers retry or manual entry", async () => {
    mockRecognize.mockResolvedValue("*182*1*1*0781234567#");
    await capture();
    expect(await screen.findByText(/Couldn't find an MTN MoMoPay merchant code/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enter merchant code" })).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("shows the photo and asks for a count when the code came from handwritten boxes", async () => {
    mockRecognize.mockResolvedValue("Kanda *182*3# kode\nMoMoPay\n000 08\nNta yandi mafaranga wishyuzwa");
    await capture();
    expect(await screen.findByLabelText("Merchant code")).toHaveProp("value", "00008");
    expect(screen.getByLabelText("Your photo of the poster")).toBeTruthy();
    expect(screen.getByText(/Count the digits on the poster/)).toBeTruthy();
    expect(screen.getByText("5 digits")).toBeTruthy();
  });

  it("lets the person type the code beside the photo when the boxes were not read", async () => {
    mockRecognize.mockResolvedValue("Kanda *182*3# kode\nMoMo Pay\nNta yandi mafaranga wishyuzwa");
    await capture();
    expect(await screen.findByLabelText("Merchant code")).toHaveProp("value", "");
    expect(screen.getByLabelText("Your photo of the poster")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue to merchant payment" })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Merchant code"), "000081");
    await fireEvent.press(screen.getByRole("button", { name: "Continue to merchant payment" }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay-new", params: { type: "pay_merchant", merchantCode: "000081", merchantName: "" } });
  });

  it("explains a Ugandan poster instead of offering its code", async () => {
    mockRecognize.mockResolvedValue("Pay with\nMoMoPay\n*165*3#\nMERCHANT CODE\n149707\nMTN MoMo");
    await capture();
    expect(await screen.findByText(/MTN Uganda poster/)).toBeTruthy();
    expect(screen.queryByLabelText("Merchant code")).toBeNull();
  });

  it("recovers from a camera or recognizer failure", async () => {
    mockRecognize.mockRejectedValue(new Error("OCR failed"));
    await capture();
    expect(await screen.findByText(/Couldn't read the poster/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Scan again" }));
    expect(await screen.findByRole("button", { name: "Read merchant poster" })).toBeTruthy();
  });

  it("blocks an invalid correction before leaving review", async () => {
    await capture();
    await fireEvent.changeText(await screen.findByLabelText("Merchant code"), "O25406");
    expect(screen.getByRole("button", { name: "Continue to merchant payment" })).toBeDisabled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("captures only once while recognition is pending", async () => {
    let finish!: (text: string) => void;
    mockRecognize.mockReturnValue(new Promise<string>((resolve) => { finish = resolve; }));
    await capture();
    expect(screen.getByRole("button", { name: "Read merchant poster" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "Read merchant poster" }));
    expect(mockTakePicture).toHaveBeenCalledTimes(1);
    await act(async () => { finish("*182*8*1*025406#"); });
    expect(await screen.findByLabelText("Merchant code")).toHaveProp("value", "025406");
  });

  it("offers manual entry when the native module is unavailable", async () => {
    mockPoster.available = false;
    await render(<Scan />);
    await fireEvent.press(screen.getByRole("button", { name: "Merchant poster" }));
    expect(screen.queryByRole("button", { name: "Read merchant poster" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Enter merchant code" }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay-new", params: { type: "pay_merchant" } });
  });
});
