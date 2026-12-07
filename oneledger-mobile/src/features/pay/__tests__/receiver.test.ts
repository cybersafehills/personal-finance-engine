import { readReceiver } from "../receiver";

describe("paying from MTN", () => {
  const read = (text: string, choice?: "phone" | "account" | "merchant") => readReceiver(text, "mtn", choice ?? null);

  it.each(["0780531062", "078 053 1062", "+250 790 000 000"])("%s is an ordinary MoMo send", (text) => {
    expect(read(text).kind).toBe("momo");
  });

  it.each(["0725885223", "073 123 4567", "+250 725 885 223"])("%s is Airtel, so it goes over eKash", (text) => {
    expect(read(text)).toMatchObject({ kind: "ekash_wallet", local: expect.stringMatching(/^07[23]\d{7}$/) });
  });

  it.each(["000123456789", "4001234567", "100-22-3344", "ABC12345"])("%s is a bank account over eKash, kept as typed", (text) => {
    expect(read(text)).toMatchObject({ kind: "ekash_account", account: text, via: "mtn" });
  });

  it.each([["078", 7], ["0798", 6], ["072345", 4], ["07312345", 2], ["078053106", 1]])(
    "%s starts like a phone: it can be paid as a merchant code, with %i digits pointed out",
    (text, missing) => {
      expect(read(text as string)).toMatchObject({ kind: "merchant", code: text, missing });
    },
  );

  it.each(["0701234", "0755", "445566"])("%s is not a mobile prefix, so nothing is said to be missing", (text) => {
    const r = read(text);
    expect(r).toMatchObject({ kind: "merchant", code: text });
    expect(r).not.toHaveProperty("missing");
  });

  it("doesn't question a code that a scan or a saved merchant already knows", () => {
    expect(read("078123", "merchant")).not.toHaveProperty("missing");
  });

  it("treats a phone-like short code as unfinished from Airtel", () => {
    expect(readReceiver("0798", "airtel").kind).toBe("incomplete");
  });

  it.each(["0", "07", "12", "+2507805", "250780"])("%s waits: an unfinished number is never sent", (text) => {
    expect(read(text).kind).toBe("incomplete");
  });

  it.each(["123", "44556", "012345"])("%s is a merchant code, which can be corrected to an account", (text) => {
    expect(read(text)).toEqual({ kind: "merchant", code: text, canBe: ["account"] });
    expect(read(text, "account")).toMatchObject({ kind: "ekash_account", account: text });
  });

  it("lets a long run of digits be corrected to a merchant code, and honours a known one", () => {
    expect(read("40012345")).toMatchObject({ kind: "ekash_account", canBe: ["merchant"] });
    expect(read("40012345", "merchant")).toMatchObject({ kind: "merchant", code: "40012345" });
    expect(read("4004100123456789")).toMatchObject({ kind: "ekash_account", canBe: [] });
  });

  it.each(["781234567", "250781234567", "00250781234567", "0771234567"])("%s is unclear, so it is asked about", (text) => {
    expect(read(text).kind).toBe("ambiguous");
    expect(read(text, "account")).toMatchObject({ kind: "ekash_account", account: text });
  });

  it("follows the answer when it is a phone number", () => {
    expect(read("781234567", "phone")).toEqual({ kind: "momo", msisdn: "250781234567" });
  });

  it("reads a typed *…# as a dial code to pass on as written", () => {
    expect(read("*182*1*1*0788123456#")).toEqual({ kind: "ussd", code: "*182*1*1*0788123456#", complete: true });
    expect(read("*182*1")).toEqual({ kind: "ussd", code: "*182*1", complete: false });
  });

  it.each(["12#34", "abc", "07*8"])("refuses %s", (text) => {
    expect(read(text).kind).toBe("invalid");
  });
});

describe("paying from Airtel", () => {
  it("sends to Airtel directly, and treats MTN numbers and banks as Airtel's eKash", () => {
    expect(readReceiver("0725885223", "airtel").kind).toBe("momo");
    expect(readReceiver("0780531062", "airtel")).toMatchObject({ kind: "ekash_wallet", via: "airtel" });
    expect(readReceiver("000123456789", "airtel")).toMatchObject({ kind: "ekash_account", via: "airtel" });
  });

  it("needs MTN for a merchant code", () => {
    expect(readReceiver("445566", "airtel").kind).toBe("needs_mtn");
  });
});
