import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PlanArtCarousel } from "@/features/plan/PlanArtCarousel";
import { setFoldAllowedByServer } from "@/components/brand/flags";

beforeEach(() => setFoldAllowedByServer(true));
afterEach(() => setFoldAllowedByServer(true));

it("selects the snapped plan after a user swipe, without treating programmatic scrolling as input", async () => {
  const select = jest.fn();
  await render(<PlanArtCarousel selected="personal" onSelect={select} width={390} />);
  const carousel = screen.getByTestId("paywall-art-carousel", { includeHiddenElements: true });
  const end = { nativeEvent: { contentOffset: { x: 338, y: 0 } } };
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
  await render(<PlanArtCarousel selected="vip" onSelect={select} width={390} />);
  await fireEvent(screen.getByTestId("paywall-art-vip", { includeHiddenElements: true }), "error", {});
  expect(screen.queryByTestId("paywall-art-vip", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText("More room for your goals.", { includeHiddenElements: true })).toBeTruthy();
  await act(() => setFoldAllowedByServer(false));
  expect(screen.queryByTestId("paywall-art-personal", { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId("paywall-art-business", { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(select).toHaveBeenCalledWith("personal");
});
