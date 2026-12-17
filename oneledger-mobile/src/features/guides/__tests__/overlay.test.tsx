import { render, screen } from "@testing-library/react-native";
import { Platform, View } from "react-native";

import { GuideOverlay } from "../GuideOverlay";

jest.mock("react-native-safe-area-context", () => ({ ...jest.requireActual("react-native-safe-area-context"), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockWindow = jest.fn(({ children }: { children: React.ReactNode }) => <View testID="guide-window">{children}</View>);
jest.mock("react-native-screens", () => ({ ...jest.requireActual("react-native-screens"), FullWindowOverlay: (p: { children: React.ReactNode }) => mockWindow(p) }));

const noop = () => undefined;
const overlay = (visible = true, onShow = noop) => (
  <GuideOverlay mode="coach" title="Choose the right payment tool" body="Choose a payment or service here." label="Find the Pay tools" action="Next" step={1} total={3}
    target={{ x: 20, y: 300, width: 300, height: 80 }} visible={visible} onShow={onShow} onNext={noop} onBack={noop} onClose={noop} onGuides={noop} />
);

afterEach(() => jest.restoreAllMocks());

it("uses its own window on iOS, so it can show over the Pay sheet", async () => {
  jest.replaceProperty(Platform, "OS", "ios");
  const onShow = jest.fn();
  const view = await render(overlay(true, onShow));
  expect(screen.getByTestId("guide-window")).toBeTruthy();
  expect(screen.getByText("Choose the right payment tool")).toBeTruthy();
  expect(onShow).not.toHaveBeenCalled();
  await view.rerender(overlay(false));
  expect(screen.queryByTestId("guide-window")).toBeNull();
});

it("stays a Modal on Android, where Back closes it", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await render(overlay());
  expect(screen.queryByTestId("guide-window")).toBeNull();
  expect(screen.getByText("Choose the right payment tool")).toBeTruthy();
});
