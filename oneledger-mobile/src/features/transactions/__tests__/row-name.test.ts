import { rowName } from "../display";

it.each([
  ["Anselme MVUKIYEHE", "Anselme Mvukiyehe"],
  ["Kenia Charlene Umutesi", "Kenia Charlene Umutesi"],
  ["Jean de la CROIX", "Jean de la Croix"],
  ["SIMBA SUPERMARKET", "SIMBA SUPERMARKET"],
  ["Payment to MTN", "Payment to MTN"],
  ["MTN Airtime", "MTN Airtime"],
])("shows %s as %s", (raw, shown) => {
  expect(rowName(raw)).toBe(shown);
});
