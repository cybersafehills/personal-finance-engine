import { readReceiver } from "../receiver";

describe("paying from MTN", () => {
  const read = (text: string, choice?: "phone" | "account") => readReceiver(text, "mtn", choice ?? null);

  it.each(["0780531062", "078 053 1062", "+250 790 000 000"])("%s is an ordinary MoMo send", (text) => {
    expect(read(text).kind).toBe("momo");
  });

  it.each(["0725885223", "073 123 4567", "+250 725 885 223"])("%s is Airtel, so it goes over eKash", (text) => {
    expect(read(text)).toMatchObject({ kind: "ekash_wallet", local: expect.stringMatching(/^07[23]\d{7}$/) });
  });

  it.each(["000123456789", "4001234567", "100-22-3344", "ABC12345"])("%s is a bank account over eKash, kept as typed", (text) => {
    expect(read(text)).toEqual({ kind: "ekash_account", account: text });
  });

  it.each(["0", "07", "078053106", "+2507805"])("%s waits: an unfinished number is never sent as an account", (text) => {
    expect(read(text).kind).toBe("incomplete");
  });

  it.each(["781234567", "250781234567", "00250781234567", "0771234567"])("%s is unclear, so it is asked about", (text) => {
    expect(read(text).kind).toBe("ambiguous");
    expect(read(text, "account")).toEqual({ kind: "ekash_account", account: text });
  });

  it("follows the answer when it is a phone number", () => {
    expect(read("781234567", "phone")).toEqual({ kind: "momo", msisdn: "250781234567" });
  });

  it.each(["*182#", "12#34", "abc", "12345", "445566"])("refuses %s", (text) => {
    expect(read(text).kind).toBe("invalid");
  });
});

describe("paying from Airtel", () => {
  it("sends to Airtel directly, and asks for an MTN account for anything else", () => {
    expect(readReceiver("0725885223", "airtel").kind).toBe("momo");
    expect(readReceiver("0780531062", "airtel").kind).toBe("needs_mtn");
    expect(readReceiver("000123456789", "airtel").kind).toBe("needs_mtn");
  });
});
