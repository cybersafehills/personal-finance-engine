import {
  DEFAULT_ENGAGEMENT_SETTINGS,
  nextHour,
  nextPrivacy,
  settingsSummary,
  steppedQuietTime,
  parseEngagementSettings,
} from "../engagement-settings";

jest.mock("@/api/supabase", () => ({ supabase: null }));

describe("parseEngagementSettings", () => {
  it("falls back to private, opt-in defaults on junk", () => {
    expect(parseEngagementSettings(null)).toEqual(DEFAULT_ENGAGEMENT_SETTINGS);
    expect(parseEngagementSettings("x")).toEqual(DEFAULT_ENGAGEMENT_SETTINGS);
    expect(DEFAULT_ENGAGEMENT_SETTINGS.pushPrivacy).toBe("private");
    expect(DEFAULT_ENGAGEMENT_SETTINGS.engagementPushEnabled).toBe(false);
  });

  it("maps a database payload and trims seconds from times", () => {
    const s = parseEngagementSettings({
      engagement_enabled: false,
      engagement_push_enabled: true,
      fold_enabled: false,
      push_privacy: "detailed",
      quiet_hours_enabled: false,
      quiet_start: "22:30:00",
      quiet_end: "06:15:00",
      timezone: "America/New_York",
    });
    expect(s).toMatchObject({
      engagementEnabled: false,
      foldEnabled: false,
      pushPrivacy: "detailed",
      quietStart: "22:30",
      quietEnd: "06:15",
      timezone: "America/New_York",
    });
  });

  it("rejects an unknown privacy mode", () => {
    expect(parseEngagementSettings({ push_privacy: "everything" }).pushPrivacy).toBe("private");
  });
});

describe("nextPrivacy", () => {
  it("cycles private -> standard -> detailed -> private", () => {
    expect(nextPrivacy("private")).toBe("standard");
    expect(nextPrivacy("standard")).toBe("detailed");
    expect(nextPrivacy("detailed")).toBe("private");
  });
});

describe("quiet hour stepping", () => {
  it("moves by an hour and wraps at midnight", () => {
    expect(nextHour("21:00")).toBe("22:00");
    expect(nextHour("23:30")).toBe("00:00");
  });
  it("never lands on the other edge (the database refuses equal times)", () => {
    expect(steppedQuietTime("06:00", "07:00")).toBe("08:00");
    expect(steppedQuietTime("20:00", "21:00")).toBe("22:00");
    expect(steppedQuietTime("21:00", "07:00")).toBe("22:00");
  });
});

test("the closed settings row says what is on", () => {
  expect(settingsSummary(DEFAULT_ENGAGEMENT_SETTINGS)).toBe("Tips on · Quiet 21:00 to 07:00");
  expect(settingsSummary({ ...DEFAULT_ENGAGEMENT_SETTINGS, engagementEnabled: false, quietHoursEnabled: false })).toBe("Tips off · No quiet hours");
  expect(settingsSummary(null)).toBe("Tips, Fold's notes and quiet hours");
});
