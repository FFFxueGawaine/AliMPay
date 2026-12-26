export type AmountCheck = { format: boolean; match: boolean; ok: boolean; message: string };

const cents = (money: string) => Number(money.replace(".", ""));
const money = (value: number) => `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;

// Chinese keyboards produce full-width digits and "。" for the decimal point.
export function normalizeAmount(input: string) {
  return input
    .replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/[。．]/g, ".")
    .replace(/[\s¥￥]/g, "");
}

// Check 1: written to the cent. Check 2: equal to the payable amount.
export function checkAmount(input: string, payable: string): AmountCheck {
  const value = normalizeAmount(input);
  const fail = (message: string, format = false): AmountCheck => ({ format, match: false, ok: false, message });
  if (!/^\d+\.\d{2}$/.test(payable)) return fail("订单金额读取失败，请刷新页面");
  if (!value) return fail("请输入本单应付金额");
  if (/^\d+\.?$/.test(value)) return fail(`少了小数，应输入 ${payable}`);
  if (/^\d+\.\d$/.test(value)) return fail("小数点后要有两位，0 也要输入");
  if (!/^(0|[1-9]\d*)\.\d{2}$/.test(value)) return fail(`格式不对，应输入 ${payable}`);
  if (value !== payable) {
    const difference = cents(value) - cents(payable);
    return fail(`金额不对，${difference > 0 ? "多了" : "少了"} ¥${money(Math.abs(difference))}，应为 ¥${payable}`, true);
  }
  return { format: true, match: true, ok: true, message: "" };
}

export type AmountKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

// Same rules as a payment keypad: one decimal point, at most two decimals, no leading zeros.
export function pressAmountKey(input: string, key: AmountKey) {
  const value = normalizeAmount(input);
  if (key === "back") return value.slice(0, -1);
  if (key === ".") return value.includes(".") ? value : `${value || "0"}.`;
  if (/\.\d{2}$/.test(value) || value.length >= 10) return value;
  return value === "0" ? key : value + key;
}
