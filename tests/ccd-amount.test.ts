import { describe, expect, it } from "vitest";
import { ccdToAtomic } from "../src/pages/workspace/Activity";

describe("CCD decimal conversion", () => {
  it.each([
    ["1", "1000000"],
    ["0.1", "100000"],
    ["1.000001", "1000001"],
    ["12.34", "12340000"],
    ["0.000001", "1"],
    ["18446744073709.551615", "18446744073709551615"],
  ])("converts %s CCD exactly to microCCD", (input, expected) => {
    expect(ccdToAtomic(input)).toBe(expected);
  });

  it.each(["0", "0.000000", "-1", "1.0000001", "1.", ".5", "1e3", "NaN", "18446744073710"])(
    "rejects invalid or out-of-range amount %s",
    (input) => {
      expect(() => ccdToAtomic(input)).toThrow();
    },
  );
});
