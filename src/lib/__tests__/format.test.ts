import { describe, expect, it } from "vitest";
import { fmtRelative, toCsv } from "../format";

describe("toCsv", () => {
  it("escapes quotes, commas and newlines", () => {
    expect(toCsv([{ a: 'say "hi"', b: "x,y", c: "l1\nl2" }])).toBe('a,b,c\r\n"say ""hi""","x,y","l1\nl2"');
  });
  it("neutralizes spreadsheet formula injection", () => {
    expect(toCsv([{ label: '=HYPERLINK("evil")' }]).split("\r\n")[1]).toMatch(/^"'=HYPERLINK/);
    expect(toCsv([{ label: "@SUM(A1)" }]).split("\r\n")[1]).toBe("'@SUM(A1)");
  });
  it("handles empty input", () => {
    expect(toCsv([])).toBe("");
  });
});

describe("fmtRelative", () => {
  const now = Date.UTC(2026, 11, 30, 12);
  it("is relative to the given time, not to this device's clock", () => {
    expect(fmtRelative(now + 2 * 86_400_000, now)).toBe("in 2 days");
    expect(fmtRelative(now - 3 * 3_600_000, now)).toBe("3 hours ago");
  });
});
