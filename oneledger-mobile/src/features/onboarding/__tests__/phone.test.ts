import { internationalPhone } from "../phone";

test.each([
  ["0788 123 456", "RW", "+250788123456"],
  ["788123456", "RW", "+250788123456"],
  ["250788123456", "RW", "+250788123456"],
  ["+44 20 7946 0958", "RW", "+442079460958"],
  ["00254712345678", "KE", "+254712345678"],
  ["(212) 555-0100", "US", "+12125550100"],
])("reads %s in %s as %s", (typed, country, expected) => {
  expect(internationalPhone(typed, country)).toBe(expected);
});

test.each(["", "12", "call me", "+0788123456", "1234567890123456"])("refuses %s", (typed) => {
  expect(internationalPhone(typed, "RW")).toBeNull();
});
