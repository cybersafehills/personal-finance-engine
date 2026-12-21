import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { setFoldAllowedByServer } from "@/components/brand/flags";

beforeEach(() => setFoldAllowedByServer(true));
afterEach(() => setFoldAllowedByServer(true));

it("selects the snapped plan after a user swipe, without treating programmatic scrolling as input", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel tileSize={234} selected="personal" onSelect={select} width={390} />);
  const carousel = screen.getByTestId("paywall-plan-carousel", { includeHiddenElements: true });
  const end = { nativeEvent: { contentOffset: { x: 250, y: 0 } } };
  await fireEvent(carousel, "momentumScrollEnd", end);
  expect(select).not.toHaveBeenCalled();
  await fireEvent(carousel, "scrollBeginDrag");
  await fireEvent(carousel, "momentumScrollEnd", end);
  expect(select).toHaveBeenCalledWith("vip");
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal Plus" }));
  expect(select).toHaveBeenLastCalledWith("vip");
  expect(screen.queryByRole("button", { name: "Show Business" })).toBeNull();
});

it("keeps plan navigation usable when an image fails or the brand is switched off", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel tileSize={234} selected="vip" onSelect={select} width={390} />);
  await fireEvent(screen.getByTestId("paywall-art-vip", { includeHiddenElements: true }), "error", {});
  expect(screen.queryByTestId("paywall-art-vip", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText("More room for your goals.", { includeHiddenElements: true })).toBeTruthy();
  await act(() => setFoldAllowedByServer(false));
  expect(screen.queryByTestId("paywall-art-personal", { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId("paywall-art-business", { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(select).toHaveBeenCalledWith("personal");
});

it("fills a square mascot box, overriding the bundled image dimensions", async () => {
  const { rerender } = await render(<PlanCardCarousel tileSize={234} selected="vip" onSelect={jest.fn()} width={390} />);
  const image = () => screen.getByTestId("paywall-art-vip", { includeHiddenElements: true });
  expect(screen.getByTestId("paywall-card-vip")).toHaveStyle({ width: 234, height: 234 });
  expect(image()).toHaveStyle({ width: 312, height: 234, marginLeft: -39 });
  expect(image().props.resizeMode).toBe("cover");
  await rerender(<PlanCardCarousel tileSize={150} selected="vip" onSelect={jest.fn()} width={375} />);
  expect(image()).toHaveStyle({ width: 200, height: 150 });
});

it("can retry an asset error without dropping the selected plan", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel tileSize={234} selected="vip" onSelect={select} width={390} />);
  await fireEvent(screen.getByTestId("paywall-art-vip"), "error", {});
  expect(screen.getByRole("header", { name: "OneLedger Personal Plus" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Retry Personal Plus illustration" }));
  expect(screen.getByTestId("paywall-art-vip")).toBeTruthy();
  expect(select).not.toHaveBeenCalled();
});
