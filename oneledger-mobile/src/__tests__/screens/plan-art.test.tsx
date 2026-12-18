import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ART, PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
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
  expect(select).toHaveBeenCalledWith("business");
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(select).toHaveBeenLastCalledWith("personal");
});

it("shows only the plans on sale: Personal and Business, never retired VIP", async () => {
  await render(<PlanCardCarousel tileSize={234} selected="personal" onSelect={jest.fn()} width={390} />);
  expect(screen.getByTestId("paywall-card-personal", { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByTestId("paywall-card-business", { includeHiddenElements: true })).toBeTruthy();
  expect(screen.queryByTestId("paywall-card-vip", { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByRole("button", { name: "Show VIP" })).toBeNull();
  // Business keeps its own scene, not the one that used to sit second in the deck.
  expect(screen.getByTestId("paywall-art-business", { includeHiddenElements: true }).props.source).toBe(ART[2].source);
});

it("does not crash on a stored VIP selection, and shows the first plan on sale", async () => {
  await render(<PlanCardCarousel tileSize={234} selected="vip" onSelect={jest.fn()} width={390} />);
  expect(screen.getByRole("header", { name: "OneLedger Personal" })).toBeTruthy();
});

it("keeps plan navigation usable when an image fails or the brand is switched off", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel tileSize={234} selected="business" onSelect={select} width={390} />);
  await fireEvent(screen.getByTestId("paywall-art-business", { includeHiddenElements: true }), "error", {});
  expect(screen.queryByTestId("paywall-art-business", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText("Give your business a clear view.", { includeHiddenElements: true })).toBeTruthy();
  await act(() => setFoldAllowedByServer(false));
  expect(screen.queryByTestId("paywall-art-personal", { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(select).toHaveBeenCalledWith("personal");
});

it("fills a square mascot box, overriding the bundled image dimensions", async () => {
  const { rerender } = await render(<PlanCardCarousel tileSize={234} selected="business" onSelect={jest.fn()} width={390} />);
  const image = () => screen.getByTestId("paywall-art-business", { includeHiddenElements: true });
  expect(screen.getByTestId("paywall-card-business")).toHaveStyle({ width: 234, height: 234 });
  // Business's scene keeps a little more of its right side (focus 0.55).
  expect(image()).toHaveStyle({ width: 312, height: 234, marginLeft: -(234 / 3) * 0.55 });
  expect(image().props.resizeMode).toBe("cover");
  await rerender(<PlanCardCarousel tileSize={150} selected="business" onSelect={jest.fn()} width={375} />);
  expect(image()).toHaveStyle({ width: 200, height: 150 });
});

it("can retry an asset error without dropping the selected plan", async () => {
  const select = jest.fn();
  await render(<PlanCardCarousel tileSize={234} selected="business" onSelect={select} width={390} />);
  await fireEvent(screen.getByTestId("paywall-art-business"), "error", {});
  expect(screen.getByRole("header", { name: "OneLedger Business" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Retry Business illustration" }));
  expect(screen.getByTestId("paywall-art-business")).toBeTruthy();
  expect(select).not.toHaveBeenCalled();
});
