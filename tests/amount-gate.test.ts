import { expect, test } from "bun:test";
import { checkAmount, pressAmountKey, type AmountKey } from "../src/web/lib/amount-gate";

test("only the exact payable amount passes", () => {
  for (const good of ["9.90", " 9.90 ", "¥9.90", "９。９０"]) expect(checkAmount(good, "9.90").ok).toBe(true);
  for (const bad of ["", "9", "10", "10.", "9.9", "9.09", "10.00", "9.89", "09.90", "9.900", "9,90", "-9.90", "9.90a", "1e1"]) expect(checkAmount(bad, "9.90").ok).toBe(false);
  expect(checkAmount("10.00", "9.90")).toEqual({ format: true, match: false, ok: false, message: "金额不对，多了 ¥0.10，应为 ¥9.90" });
  expect(checkAmount("9.90", "").ok).toBe(false);
  expect(checkAmount("1999.87", "1999.87").ok).toBe(true);
});

test("keypad types amounts like a payment app", () => {
  const type = (...keys: AmountKey[]) => keys.reduce(pressAmountKey, "");
  expect(type("9", ".", "8", "8")).toBe("9.88");
  expect(type("9", ".", ".", "8", "8", "5")).toBe("9.88");
  expect(type(".", "5")).toBe("0.5");
  expect(type("0", "9")).toBe("9");
  expect(type("9", ".", "back", "back", "back")).toBe("");
});
