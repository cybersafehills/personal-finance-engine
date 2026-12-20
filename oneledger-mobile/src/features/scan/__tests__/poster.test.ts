import { posterPrefill, readMerchantPoster } from "../poster";
import { visibleArea } from "../poster-photo";

jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("expo-image-manipulator", () => ({ ImageManipulator: {}, SaveFormat: {} }));

const parseMerchantPoster = (text: string) => {
  const reading = readMerchantPoster(text);
  return reading.status === "found" ? reading.poster : null;
};

it("reads the example poster's boxed digits and handwritten name", () => {
  expect(parseMerchantPoster("MTN MoMo\nIshyura na MoMoPay.\nIzina ry’Umucuruzi:\nAIMEE\nKanda\n*182*8*1*\n0 2 5 4 0 6\n#\nNta yandi mafaranga wishyuzwa."))
    .toEqual({ merchantCode: "025406", name: "AIMEE" });
});

it("supports a name on the same line and a compact code", () => {
  expect(parseMerchantPoster("Merchant name: My Shop\n*182*8*1*123456#"))
    .toEqual({ merchantCode: "123456", name: "My Shop" });
});

it.each([
  "025406", "*182*1*1*025406#", "*182*8*1*O25406#", "*182*8*1*0254O6#",
  "*182*8*1*12#", "*182*8*1*1234567890123#",
  "*182*8*1*025406#\n*182*8*1*025407#", "*182*8*1*025406*1000#",
  "*182*8*1*025406*1000", "*182*8*1*025406 extra digits 12",
  "*182*8*1*025406#\n*182*8*1*025407",
])("does not guess or choose an ambiguous recipient: %s", (text) => {
  expect(parseMerchantPoster(text)).toBeNull();
});

it("reads the actual Vision output from the supplied photo, which omits the printed hash", () => {
  expect(parseMerchantPoster("MTN MoMo\nIshyura na MoMoPay.\nIzina ry'Umucuruzi:\nAIMEE\nKanda\n*182*8*1*\n025406\nMTN\nNła yandi mafaranga wishyuzwa."))
    .toEqual({ merchantCode: "025406", name: "AIMEE" });
});

it("accepts an otherwise complete merchant line when OCR misses the hash", () => {
  expect(parseMerchantPoster("*182*8*1*025406"))
    .toEqual({ merchantCode: "025406", name: "" });
});

it("does not mistake poster instructions for a merchant name", () => {
  expect(parseMerchantPoster("Izina ry'Umucuruzi:\nKanda\n*182*8*1*025406#"))
    .toEqual({ merchantCode: "025406", name: "" });
});

it("validates route prefills and keeps merchant suggestions out of person payments", () => {
  expect(posterPrefill({ type: "pay_person", merchantCode: "025406" }).merchantCode).toBe("");
  expect(posterPrefill({ type: "pay_merchant", merchantCode: "tel:123" }).merchantCode).toBe("");
  expect(posterPrefill({ type: "pay_merchant", merchantCode: "025406" }).merchantCode).toBe("025406");
});

describe("posters that print the code apart from the USSD line", () => {
  // Apple Vision's actual output for the two posters that failed on an iPhone.
  const uganda = "Facebook\n×\nPay with\nMoMoPay\n*165*3#\nFREE of charge\nMERCHANT CODE\n149707\nMTN MoMo";
  const boxesMissed = "RBA\nKanda *182*3# kode\nMoMo Pay\nNta yandi mafaranga wishyuzwa\nCELESTIN Degigh\niye gukata 0.5% bya MOMO Pay";
  const boxesPartly = "Kanda *182*3# kode\nMoMoPay\n000 08\nNta yandi mafaranga wishyuzwa\nCELESTIN Desigh";

  it("never offers a Ugandan merchant's code as a Rwandan one", () => {
    expect(readMerchantPoster(uganda)).toEqual({ status: "foreign" });
  });

  it("asks for the code by eye when the handwriting was not read", () => {
    expect(readMerchantPoster(boxesMissed)).toEqual({ status: "unreadable", name: "" });
  });

  it("marks a separate digit row as one to count, since OCR can drop a box", () => {
    expect(readMerchantPoster(boxesPartly)).toEqual({ status: "found", source: "boxes", poster: { merchantCode: "00008", name: "" } });
  });

  it.each(["149707", "1 4 9 7 0 7", "1|4|9|7|0|7", "Merchant code: 149707", "MERCHANT CODE\n149707"])("reads %s", (row) => {
    expect(readMerchantPoster(`Kanda *182*8*1# kode\nMoMoPay\n${row}`)).toMatchObject({ status: "found", source: "boxes", poster: { merchantCode: "149707" } });
  });

  it.each([
    ["two codes", "Kanda *182*3# kode\nMoMoPay\n149707\n149708"],
    ["a code split over two rows", "Kanda *182*3# kode\nMoMoPay\n14970\n7"],
    ["a phone number", "Kanda *182*3# kode\nMoMoPay\n0788 123 456"],
    ["a year", "Kanda *182*3# kode\nMoMoPay\n2026"],
    ["a letter read for a digit", "Kanda *182*3# kode\nMoMoPay\n14970A"],
    ["a refused merchant line", "MoMoPay\n*182*8*1*0254O6#\n149707"],
    ["no sign of which country", "MoMoPay\nMERCHANT CODE\n149707"],
    ["two networks", "Kanda *182*3# kode\nMoMoPay\nAirtel Money\n149707"],
  ])("leaves the code to the person for %s", (_, text) => {
    expect(readMerchantPoster(text).status).toBe("unreadable");
  });

  it("does not treat digits without an MTN poster around them as a merchant", () => {
    expect(readMerchantPoster("Kanda *182*3# kode\n149707").status).toBe("none");
  });
});

describe("visibleArea", () => {
  it("keeps the centred part an Android photo showed in the viewfinder", () => {
    expect(visibleArea({ width: 3000, height: 4000 }, { width: 360, height: 320 })).toEqual({ originX: 0, originY: 666, width: 3000, height: 2667 });
  });
  it("leaves a photo already cropped to the viewfinder alone", () => {
    expect(visibleArea({ width: 3000, height: 2667 }, { width: 360, height: 320 })).toEqual({ originX: 0, originY: 0, width: 3000, height: 2667 });
  });
  it("keeps the whole photo when the viewfinder was never measured", () => {
    expect(visibleArea({ width: 3000, height: 4000 }, { width: 0, height: 0 })).toEqual({ originX: 0, originY: 0, width: 3000, height: 4000 });
  });
});
