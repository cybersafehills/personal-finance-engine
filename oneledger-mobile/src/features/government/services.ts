// The government and public services people pay for in Rwanda, and how each one is really paid.
// Checked on the organisations' own pages on 26 December 2026: docs/government-services-rwanda.md
// has the source of every line. Names and hints are in the message catalogs, by id.
//
// Rules for adding one:
//  - `*code#` with a number inside it only when the organisation itself documents that exact
//    code. Otherwise the menu it starts from, or the official website: never a guessed step.
//  - a fee only when the organisation publishes one fixed amount; else leave it out ("varies").

export type GovernmentGroup = "police" | "health" | "identity" | "family" | "justice" | "education" | "land" | "taxes";

export const GOVERNMENT_GROUPS: readonly GovernmentGroup[] = ["police", "health", "identity", "family", "justice", "education", "land", "taxes"];

export type GovernmentService = {
  id: GovernmentServiceId;
  group: GovernmentGroup;
  /** Who provides it, as people know it. */
  by: string;
  /** Fixed published fee, whole RWF. Absent = it varies. */
  fee?: number;
  /** The official page it starts on. */
  url: string;
  /** A menu code the organisation documents for this service. */
  menu?: string;
};

const IREMBO = "https://irembo.gov.rw/home/citizen/all_services";
const NEW_IREMBO = "https://new.irembo.gov.rw/service/details?";
const LOCAL_TAX = "https://localgov.rra.gov.rw";

const SERVICES = [
  { id: "traffic_fines", group: "police", by: "Rwanda National Police", url: `${NEW_IREMBO}keyword=Traffic%20Fines&id=8431a2ed-87f5-416a-90d3-fc48e230393c`, menu: "*909#" },
  { id: "driving_test_provisional", group: "police", by: "Rwanda National Police", fee: 5000, url: IREMBO },
  { id: "driving_test_definitive", group: "police", by: "Rwanda National Police", url: IREMBO },
  { id: "licence_renewal", group: "police", by: "Rwanda National Police", fee: 5000, url: IREMBO },
  { id: "licence_replacement", group: "police", by: "Rwanda National Police", fee: 50000, url: IREMBO },
  { id: "vehicle_inspection", group: "police", by: "Rwanda National Police", url: IREMBO },

  { id: "mutuelle", group: "health", by: "RSSB", url: `${NEW_IREMBO}keyword=Community%20Based%20Health%20Insurance(Mutuelle)&id=96a74ce0-7cff-4210-b1f2-38cd7f30d1fb`, menu: "*909#" },
  { id: "ejo_heza", group: "health", by: "RSSB", url: "https://ejoheza.rssb.rw/en/about", menu: "*506#" },
  { id: "yellow_fever", group: "health", by: "RBC", fee: 15000, url: IREMBO },

  { id: "national_id", group: "identity", by: "NIDA", fee: 500, url: IREMBO },
  { id: "national_id_replacement", group: "identity", by: "NIDA", fee: 1500, url: IREMBO },
  { id: "passport", group: "identity", by: "DGIE", url: IREMBO },
  { id: "passport_replacement", group: "identity", by: "DGIE", url: IREMBO },
  { id: "laissez_passer", group: "identity", by: "DGIE", url: IREMBO },
  { id: "visa", group: "identity", by: "DGIE", url: IREMBO },
  { id: "immigration_penalties", group: "identity", by: "DGIE", url: IREMBO },

  { id: "birth_certificate", group: "family", by: "MINALOC", fee: 500, url: IREMBO, menu: "*909#" },
  { id: "birth_record", group: "family", by: "MINALOC", fee: 1500, url: IREMBO },
  { id: "marriage_certificate", group: "family", by: "MINALOC", fee: 500, url: IREMBO },
  { id: "civil_marriage", group: "family", by: "MINALOC", url: IREMBO },
  { id: "single_certificate", group: "family", by: "MINALOC", fee: 500, url: IREMBO, menu: "*909#" },
  { id: "residence_certificate", group: "family", by: "MINALOC", fee: 1500, url: IREMBO },

  { id: "criminal_record", group: "justice", by: "NPPA", fee: 1200, url: IREMBO },
  { id: "notary", group: "justice", by: "MINIJUST", url: IREMBO },
  { id: "apostille", group: "justice", by: "MINAFFET", url: IREMBO },

  { id: "equivalence_school", group: "education", by: "NESA", fee: 1000, url: IREMBO },
  { id: "equivalence_higher", group: "education", by: "HEC", url: `${NEW_IREMBO}keyword=Application%20for%20Equating%20Foreign%20Qualifications%20-%20Higher%20Education&id=6a1fb75c-f118-404c-9a78-338cd4326c6f` },

  { id: "land_transfer", group: "land", by: "NLA", url: IREMBO },
  { id: "construction_permit", group: "land", by: "RHA", url: `${NEW_IREMBO}keyword=New%20Construction%20Permit&id=959e4951-b87f-4b02-b63d-0eb9a0ee3a23` },
  { id: "water_connection", group: "land", by: "WASAC", fee: 20000, url: `${NEW_IREMBO}keyword=Water%20Connection%20Request&id=a12cef5a-f9c6-4f86-9d11-a016f5a68243` },

  { id: "domestic_taxes", group: "taxes", by: "RRA", url: "https://etax.rra.gov.rw" },
  { id: "property_tax", group: "taxes", by: "RRA", url: LOCAL_TAX },
  { id: "rental_tax", group: "taxes", by: "RRA", url: LOCAL_TAX },
  { id: "trading_licence", group: "taxes", by: "RRA", url: LOCAL_TAX },
  { id: "road_levy", group: "taxes", by: "RRA", url: "https://www.rra.gov.rw", menu: "*800#" },
] as const;

export type GovernmentServiceId = (typeof SERVICES)[number]["id"];
export const GOVERNMENT_SERVICES: readonly GovernmentService[] = SERVICES;

export type BillNetwork = "mtn" | "airtel";

/** Irembo's own codes for paying a bill, from support.irembo.gov.rw (28 April and 4 May 2026). */
const BILL_CODES: Record<BillNetwork, (bill: string) => string> = {
  mtn: (bill) => `*182*3*7*${bill}#`,
  airtel: (bill) => `*182*4*5*1*${bill}#`,
};

export type BillReading = { kind: "empty" } | { kind: "ready"; bill: string } | { kind: "application" } | { kind: "wrong_start" } | { kind: "short" };

/**
 * A typed Irembo bill number. Bills start with 88 (87 for some police and vehicle ones); B2 and
 * C2 are application numbers, which can't be paid. Irembo doesn't publish the length, so only a
 * number too short or long to be one is stopped: the phone shows the bill before the PIN.
 */
export function readBill(input: string): BillReading {
  const text = input.replace(/[\s-]/g, "").toUpperCase();
  if (!text) return { kind: "empty" };
  if (/^[BC]/.test(text)) return { kind: "application" };
  if (!/^\d+$/.test(text) || !(/^8[78]/.test(text) || text === "8")) return { kind: "wrong_start" };
  return text.length >= 8 && text.length <= 20 ? { kind: "ready", bill: text } : { kind: "short" };
}

export const billCode = (network: BillNetwork, bill: string): string => BILL_CODES[network](bill);

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Services whose name, hint or organisation holds every word typed. Accents and case don't matter. */
export function findServices(query: string, words: (service: GovernmentService) => string): GovernmentService[] {
  const asked = plain(query).split(/\s+/).filter(Boolean);
  return GOVERNMENT_SERVICES.filter((service) => {
    const text = plain(`${words(service)} ${service.by}`);
    return asked.every((word) => text.includes(word));
  });
}
