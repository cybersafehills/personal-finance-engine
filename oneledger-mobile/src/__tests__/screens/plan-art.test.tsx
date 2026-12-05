import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { setFoldAllowedByServer } from "@/components/brand/flags";

beforeEach(() => setFoldAllowedByServer(true));
afterEach(() => setFoldAllowedByServer(true));

it("selects the snapped plan after a user swipe, without treating programmatic scrolling as input", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel interval="monthly" selected="personal" onSelect={select} width={390} />);
  const carousel = screen.getByTestId("paywall-plan-carousel", { includeHiddenElements: true });
  const end = { nativeEvent: { contentOffset: { x: 346, y: 0 } } };
  await fireEvent(carousel, "momentumScrollEnd", end);
  expect(select).not.toHaveBeenCalled();
  await fireEvent(carousel, "scrollBeginDrag");
  await fireEvent(carousel, "momentumScrollEnd", end);
  expect(select).toHaveBeenCalledWith("vip");
  await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
  expect(select).toHaveBeenLastCalledWith("business");
});

it("keeps plan navigation usable when an image fails or the brand is switched off", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel interval="monthly" selected="vip" onSelect={select} width={390} />);
  await fireEvent(screen.getByTestId("paywall-art-vip", { includeHiddenElements: true }), "error", {});
  expect(screen.queryByTestId("paywall-art-vip", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText("More room for your goals.", { includeHiddenElements: true })).toBeTruthy();
  await act(() => setFoldAllowedByServer(false));
  expect(screen.queryByTestId("paywall-art-personal", { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId("paywall-art-business", { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(select).toHaveBeenCalledWith("personal");
});

it("overrides bundled image dimensions and resizes the complete scene with the card", async () => {
  const { rerender } = await render(<PlanCardCarousel interval="monthly" selected="vip" onSelect={jest.fn()} width={390} />);
  const image = () => screen.getByTestId("paywall-art-vip", { includeHiddenElements: true });
  expect(image()).toHaveStyle({ width: 334, height: 250.5 });
  expect(image().props.resizeMode).toBe("contain");
  await rerender(<PlanCardCarousel interval="yearly" selected="vip" onSelect={jest.fn()} width={430} />);
  expect(image()).toHaveStyle({ width: 374, height: 280.5 });
});

it("can retry an asset error without dropping the selected plan or its benefits", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel interval="yearly" selected="vip" onSelect={select} width={390} />);
  await fireEvent(screen.getByTestId("paywall-art-vip"), "error", {});
  expect(screen.getByText("OneLedger VIP")).toBeTruthy();
  expect(screen.getByText("60,000")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Retry VIP illustration" }));
  expect(screen.getByTestId("paywall-art-vip")).toBeTruthy();
  expect(select).not.toHaveBeenCalled();
});

it("bounds the horizontal deck to the measured card height so longer cards remain vertically reachable", async () => {
  await render(<PlanCardCarousel interval="monthly" selected="vip" onSelect={jest.fn()} width={390} />);
  const card = screen.getByTestId("paywall-card-vip");
  await fireEvent(card, "layout", { nativeEvent: { layout: { width: 334, height: 640, x: 0, y: 0 } } });
  expect(screen.getByTestId("paywall-plan-carousel")).toHaveStyle({ height: 640, flexGrow: 0, flexShrink: 0 });
});

it("fits the full mascot scene inside a shorter display frame without cropping it", async () => {
  await render(<PlanCardCarousel interval="monthly" selected="vip" onSelect={jest.fn()} width={390} artworkHeight={160} />);
  const image = screen.getByTestId("paywall-art-vip");
  expect(image).toHaveStyle({ width: 334, height: 160 });
  expect(image.props.resizeMode).toBe("contain");
});
