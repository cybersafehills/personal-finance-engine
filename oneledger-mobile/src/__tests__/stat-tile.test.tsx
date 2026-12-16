import { render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { StatPair, StatTile } from "@/components/ds";

const pair = <StatPair first={<StatTile label="Money in" value="RWF 20,700,000" />} second={<StatTile label="Money out" value="RWF 500" />} />;
const direction = () => StyleSheet.flatten(screen.getByTestId("stat-pair").props.style).flexDirection;

const window = (fontScale: number) => ({ width: 393, height: 852, scale: 3, fontScale });
const original = Dimensions.get("window");
afterEach(() => Dimensions.set({ window: original }));

it("keeps an amount on one line, so it never breaks inside a number", async () => {
  await render(pair);
  const amount = screen.getByText("RWF 20,700,000");
  expect(amount.props.numberOfLines).toBe(1);
  expect(amount.props.adjustsFontSizeToFit).toBe(true);
});

it.each([[1, "row"], [1.15, "row"], [1.2, "column"], [3.1, "column"]])("at text size %s the pair is a %s", async (fontScale, expected) => {
  Dimensions.set({ window: window(fontScale) });
  await render(pair);
  expect(direction()).toBe(expected);
});
