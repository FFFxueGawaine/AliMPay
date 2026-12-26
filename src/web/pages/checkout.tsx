import { CheckCircle2, Delete, Clock3, ExternalLink, ScanLine, ShieldCheck, TriangleAlert } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import useSWR from "swr";
import { PAYMENT_POLL_INTERVAL_DEFAULT_SECONDS, type CheckoutData } from "@/shared/contracts";
import { swrFetcher } from "@/web/api";
import { Badge } from "@/web/components/ui/badge";
import { Button } from "@/web/components/ui/button";
import { Card, CardContent } from "@/web/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/web/components/ui/dialog";
import { Loading } from "@/web/components/ui/loading";
import { checkAmount, normalizeAmount, pressAmountKey, type AmountKey } from "@/web/lib/amount-gate";
import { paymentConfirmation } from "@/web/lib/payment-confirmation";
import { formatDate } from "@/web/lib/utils";

const AMOUNT_KEYS: AmountKey[] = ["1", "2", "3", "back", "4", "5", "6", "7", "8", "9", "0", "."];

function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function isMobileBrowser() {
  const browserNavigator = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  if (browserNavigator.userAgentData?.mobile === true) return true;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(browserNavigator.userAgent) ||
    (/Macintosh/i.test(browserNavigator.userAgent) && browserNavigator.maxTouchPoints > 1);
}

// Keep this callback stable so the one-second countdown does not reset SWR's polling timer.
function paymentRefreshInterval(latest: CheckoutData | undefined) {
  if (latest && (["paid", "late_paid"].includes(latest.status) || Date.parse(latest.monitor_until) <= Date.now())) return 0;
  return (latest?.payment_poll_interval_seconds ?? PAYMENT_POLL_INTERVAL_DEFAULT_SECONDS) * 1_000;
}

export function CheckoutPage() {
  const { token = "" } = useParams();
  const [now, setNow] = useState(Date.now());
  const [qrImageFailed, setQrImageFailed] = useState(false);
  const [confirmedKey, setConfirmedKey] = useState("");
  const [typedAmount, setTypedAmount] = useState("");
  const [amountError, setAmountError] = useState("");
  const [dismissedKey, setDismissedKey] = useState("");
  const confirmTrigger = useRef<HTMLButtonElement>(null);
  const paymentHeading = useRef<HTMLHeadingElement>(null);
  const mobileRedirectAttempted = useRef(false);
  const { data, error, isLoading } = useSWR<CheckoutData>(`/public-api/checkout/${encodeURIComponent(token)}`, swrFetcher, {
    refreshInterval: paymentRefreshInterval,
    shouldRetryOnError: false,
  });
  const confirmation = paymentConfirmation(data, token, now);
  const amountCheck = checkAmount(typedAmount, data?.payable_money ?? "");
  // Show the error while typing as soon as the input can no longer become the payable amount.
  const typingWrong = Boolean(typedAmount) && !(data?.payable_money ?? "").startsWith(normalizeAmount(typedAmount));
  const shownAmountError = amountError || (typingWrong ? amountCheck.message : "");
  // The typed amount is checked again here, so the QR code never renders on the button click alone.
  const amountConfirmed = confirmation.canPay && confirmedKey === confirmation.key && amountCheck.ok;
  const confirmationOpen = confirmation.canPay && !amountConfirmed && dismissedKey !== confirmation.key;
  const { data: generatedQr, error: generatedQrError } = useSWR(
    amountConfirmed && data?.collection_mode === "transfer" && data.payment_uri ? ["transfer-qr", data.payment_uri] : null,
    ([, uri]) => QRCode.toDataURL(uri, { scale: 10, margin: 4, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }),
  );

  useEffect(() => {
    setQrImageFailed(false);
  }, [data?.business_qr_url, generatedQr]);

  useEffect(() => {
    mobileRedirectAttempted.current = false;
    setTypedAmount("");
    setAmountError("");
  }, [confirmation.key]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (
      mobileRedirectAttempted.current ||
      !amountConfirmed ||
      !data ||
      data.collection_mode !== "transfer" ||
      data.status !== "pending" ||
      !data.payment_uri ||
      Date.parse(data.expires_at) <= Date.now() ||
      !isMobileBrowser()
    ) return;

    mobileRedirectAttempted.current = true;
    window.location.assign(data.payment_uri);
  }, [data, amountConfirmed]);

  if (isLoading) return <Loading label="正在读取支付订单" />;
  if (error || !data) return <main className="flex min-h-screen items-center justify-center bg-[#faf9f6] px-4 font-[system-ui]"><div className="max-w-sm text-center"><TriangleAlert className="mx-auto size-9 text-destructive" /><h1 className="mt-4 text-xl font-semibold">订单不存在</h1><p className="mt-2 text-sm text-muted">链接可能无效，或订单信息无法读取。</p></div></main>;

  const paid = data.status === "paid" || data.status === "late_paid";
  const checkoutExpired = now >= Date.parse(data.expires_at);
  const monitoringEnded = now >= Date.parse(data.monitor_until);

  if (paid) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf9f6] px-4 font-[system-ui] py-12">
        <Card className="w-full max-w-md rounded-[28px] border-[#e6ebf4] bg-white shadow-[0_4px_24px_-8px_rgba(24,34,59,0.12)]"><CardContent className="px-6 py-10 text-center"><CheckCircle2 className="mx-auto size-12 text-success" /><Badge className="mt-5" variant={data.status === "late_paid" ? "primary" : "success"}>{data.status === "late_paid" ? "迟到支付已确认" : "支付成功"}</Badge><h1 className="mt-4 text-2xl font-semibold tracking-tight">已收到 ¥{data.payable_money}</h1><p className="mt-2 break-all text-sm text-muted">订单 {data.out_trade_no} 已确认收款，正在同步商户订单。</p>{data.return_target ? <Button className="mt-6 w-full" asChild><a href={data.return_target}>返回商户页面<ExternalLink /></a></Button> : null}<p className="mt-5 text-xs text-muted">如商户订单尚未更新，请稍后查看，请勿重复付款。</p></CardContent></Card>
      </main>
    );
  }

  if (monitoringEnded) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf9f6] px-4 font-[system-ui] py-12"><Card className="w-full max-w-md rounded-[28px] border-[#e6ebf4] bg-white shadow-[0_4px_24px_-8px_rgba(24,34,59,0.12)]"><CardContent className="px-6 py-10 text-center"><Clock3 className="mx-auto size-10 text-destructive" /><h1 className="mt-4 text-xl font-semibold">订单确认窗口已结束</h1><p className="mt-2 text-sm leading-6 text-muted">系统未在 10 分钟内匹配到支付。请不要继续付款，并返回商户重新创建订单。</p><div className="mt-6 rounded-md border p-3 text-left text-xs text-muted">商户订单号：<span className="font-mono text-foreground">{data.out_trade_no}</span></div></CardContent></Card></main>
    );
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] px-4 py-6 font-[system-ui] text-[#18223b] sm:py-10">
      <Dialog open={confirmationOpen} onOpenChange={(open) => { if (!open) setDismissedKey(confirmation.key); }}>
        <DialogContent
          className="flex max-h-[calc(100dvh-2rem)] max-w-[480px] flex-col overflow-hidden rounded-[28px] border-[#e6ebf4] bg-white p-5 font-[system-ui] text-[#18223b] sm:p-8 [&>button:last-child]:size-11 [&>button:last-child]:p-3"
          onOpenAutoFocus={(event) => { if (isMobileBrowser()) event.preventDefault(); }}
          onCloseAutoFocus={(event) => { event.preventDefault(); (confirmedKey === confirmation.key ? paymentHeading.current : confirmTrigger.current)?.focus(); }}
        >
          <div className="min-h-0 overflow-y-auto overscroll-contain text-center">
            <DialogTitle className="text-base font-semibold text-slate-600">本单请准确支付</DialogTitle>
            <p className="mt-1 break-all text-5xl font-bold leading-tight tracking-tight tabular-nums sm:text-6xl">¥{data.payable_money.slice(0, -2)}<span className="text-red-700">{data.payable_money.slice(-2)}</span></p>
            {confirmation.adjustment ? <p className="mt-1 text-sm leading-6 text-slate-600">{confirmation.adjustmentNegative ? "本单为您随机优惠了" : "本单识别尾数增加"} {confirmation.adjustment} 元</p> : null}
            <DialogDescription className="sr-only">输入与应付金额完全一致的金额后，显示付款码。</DialogDescription>
          </div>
          <form
            className="mt-5 shrink-0"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (amountCheck.ok) { setAmountError(""); setConfirmedKey(confirmation.key); return; }
              setAmountError(amountCheck.message);
              document.getElementById("confirm-amount")?.focus();
            }}
          >
            <label htmlFor="confirm-amount" className={`flex h-[72px] cursor-text items-center gap-3 rounded-2xl border-2 bg-white px-5 ${shownAmountError ? "!border-red-600" : amountCheck.ok ? "!border-emerald-600" : "!border-slate-300 focus-within:!border-[#0758ce]"}`}>
              <span className="text-3xl font-semibold" aria-hidden="true">¥</span>
              <input
                id="confirm-amount"
                aria-label="输入付款金额"
                inputMode={isMobileBrowser() ? "none" : "decimal"}
                autoComplete="off"
                maxLength={12}
                placeholder="输入付款金额"
                value={typedAmount}
                aria-invalid={Boolean(shownAmountError)}
                aria-describedby="confirm-amount-status"
                className="h-full w-full min-w-0 bg-transparent !text-4xl !font-semibold tabular-nums !outline-none placeholder:!text-2xl placeholder:!font-normal placeholder:text-slate-500"
                onChange={(event) => { setTypedAmount(event.target.value); setAmountError(""); }}
                onPaste={(event) => { event.preventDefault(); setAmountError("请手动输入，不要粘贴"); }}
              />
            </label>
            <p id="confirm-amount-status" role={shownAmountError ? "alert" : undefined} className={`mt-2 min-h-6 text-sm leading-6 ${shownAmountError ? "font-semibold text-red-700" : amountCheck.ok ? "font-semibold text-emerald-700" : "text-slate-600"}`}>{shownAmountError || (amountCheck.ok ? "✓ 金额正确，扫码后也付这个数" : "输对金额才会显示付款码")}</p>
            <div className="mt-2 grid grid-cols-4 grid-rows-[repeat(4,52px)] gap-1.5 rounded-2xl bg-slate-100 p-1.5">
              {AMOUNT_KEYS.map((key) => <button
                key={key}
                type="button"
                aria-label={key === "back" ? "删除" : key === "." ? "小数点" : key}
                className={`flex touch-manipulation select-none items-center justify-center rounded-lg bg-white !text-2xl !font-semibold hover:bg-slate-50 active:bg-slate-200 ${key === "0" ? "col-span-2" : ""}`}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => { setTypedAmount((value) => pressAmountKey(value, key)); setAmountError(""); }}
              >{key === "back" ? <Delete className="size-6" aria-hidden="true" /> : key}</button>)}
              <button type="submit" aria-disabled={!amountCheck.ok} className={`col-start-4 row-span-3 row-start-2 touch-manipulation rounded-lg !text-lg !font-semibold !leading-7 ${amountCheck.ok ? "bg-[#0758ce] text-white hover:bg-[#0648a9] active:bg-[#0648a9]" : "bg-slate-200 text-slate-600"}`}>显示<br />付款码</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <div className="mx-auto max-w-[900px]">
        <header className="mb-7 flex items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-[14px] bg-[#007aff] text-white shadow-[0_4px_12px_-4px_rgba(0,122,255,0.4)]"><ScanLine className="size-6" aria-hidden="true" /></span><div><p className="text-lg font-semibold tracking-tight">支付宝付款</p><p className="mt-0.5 text-xs text-slate-500">AliMPay 收银台</p></div></div>
          <span className="flex items-center gap-1.5 text-xs text-slate-600"><ShieldCheck className="size-4 text-[#0758ce]" aria-hidden="true" />订单支付</span>
        </header>
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_300px]">
          <Card className="min-w-0 overflow-hidden rounded-[28px] border-[#e6ebf4] bg-white shadow-[0_4px_8px_-4px_rgba(24,34,59,0.05),0_18px_48px_-20px_rgba(24,34,59,0.14)]">
            <CardContent className="p-0">
              <div className="px-5 pb-5 pt-7 text-center sm:px-8 sm:pt-8">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${checkoutExpired ? "bg-red-50 text-red-700" : "bg-[#eef5ff] text-[#0758ce]"}`}><Clock3 className="size-3.5" aria-hidden="true" />{checkoutExpired ? "付款时间已过，等待到账确认" : <>请在 <span className="tabular-nums">{countdown(Date.parse(data.expires_at) - now)}</span> 内完成付款</>}</span>
                <p className="mt-6 text-[13px] font-medium text-slate-500">本单应付金额（元）</p>
                <h1 ref={paymentHeading} tabIndex={-1} className="!outline-none mt-1 break-all text-[48px] font-semibold leading-tight tracking-[-0.045em] text-[#18223b] tabular-nums sm:text-[60px]">¥{data.payable_money}</h1>
              </div>

              <div className="px-4 pb-6 pt-2 sm:px-8 sm:pb-8">
                {checkoutExpired ? <div className="rounded-[18px] bg-[#eef5ff] px-4 py-3.5 text-center">
                  <h2 className="text-balance text-sm font-semibold leading-6 text-[#0758ce]">付款时间已过，请勿继续付款</h2>
                  <p className="mt-1 text-xs leading-5 text-slate-600">已付款请等待确认，尚未付款请返回商户重新下单。</p>
                </div> : <div className="rounded-[18px] border-2 border-red-200 bg-red-50 px-4 py-4 text-center text-red-900">
                  {confirmation.adjustment ? <p className="text-sm leading-6">{confirmation.adjustmentNegative ? "本单为您随机优惠了" : "本单识别尾数增加"} <strong className="tabular-nums">{confirmation.adjustment}</strong> 元</p> : null}
                  <p className="mt-1 text-base font-bold leading-7">请在扫码后付款指定金额：<span className="whitespace-nowrap text-xl tabular-nums">¥{data.payable_money}</span></p>
                  <p className="text-sm font-semibold leading-6">否则会出现不到账的情况</p>
                  <p className="mt-2 text-balance text-xs leading-5 text-slate-600">如果不到账，我们会在工作日内帮您退款；急用请继续充值。</p>
                </div>}
                {amountConfirmed ? <>
                <div className="mx-auto mt-5 flex aspect-square w-full max-w-[280px] items-center justify-center overflow-hidden rounded-[22px] border border-[#e6ebf4] bg-white shadow-[0_4px_16px_-8px_rgba(24,34,59,0.12)]">
                  {qrImageFailed || generatedQrError || (data.collection_mode === "business_qr" && !data.business_qr_url) ? <div role="alert" className="p-5 text-center"><TriangleAlert className="mx-auto size-7 text-amber-600" aria-hidden="true" /><p className="mt-3 text-sm font-medium">二维码暂未加载</p><p className="mt-1 text-xs leading-5 text-slate-600">请检查网络后刷新页面。</p></div> : data.collection_mode === "business_qr" ? (
                    // ponytail: crop only this verified poster; future uploads retain the full image until crop metadata is supported.
                    data.business_qr_url.endsWith("/business-qr-971a63f59366fb3c.jpg") ? <svg viewBox="250 716 682 682" role="img" aria-label="支付宝经营码" className="block size-full overflow-hidden"><image href={data.business_qr_url} width="1182" height="1772" onError={() => setQrImageFailed(true)} /></svg> : <img src={data.business_qr_url} alt="支付宝经营码" className="max-h-[280px] max-w-full object-contain" onError={() => setQrImageFailed(true)} />
                  ) : generatedQr ? <img src={generatedQr} alt="支付宝转账二维码" className="size-full object-contain" onError={() => setQrImageFailed(true)} /> : <Loading label="正在生成二维码" />}
                </div>
                <p className="mt-4 flex items-center justify-center gap-2 text-sm font-semibold text-[#0758ce]"><ScanLine className="size-4" aria-hidden="true" />打开支付宝 · 扫一扫</p>
                <p className="mt-2 text-center text-xs leading-5 text-slate-600">手机浏览可截屏，在支付宝扫一扫中从相册选择。</p>
                {data.collection_mode === "transfer" && data.payment_uri ? <Button className="mt-4 h-12 w-full rounded-2xl bg-[#0758ce] text-white hover:bg-[#0648a9] md:hidden" asChild><a href={data.payment_uri}>打开支付宝付款<ExternalLink /></a></Button> : null}
                {data.collection_mode === "transfer" ? <p className="mt-5 break-all rounded-[18px] bg-[#fff8e9] px-4 py-3.5 text-sm leading-6 text-amber-950">转账备注请保留 <strong>{data.out_trade_no}</strong>，以便确认本单付款。</p> : null}
                </> : confirmation.canPay ? <div className="mt-5 rounded-[18px] border border-[#e6ebf4] bg-slate-50 p-5 text-center"><p className="text-sm leading-6 text-slate-600">输对应付金额后，显示付款码。</p><button type="button" ref={confirmTrigger} className="mt-4 min-h-12 w-full rounded-2xl bg-[#0758ce] px-3 py-3 font-medium text-white hover:bg-[#0648a9]" onClick={() => setDismissedKey("")}>核对金额并继续</button></div> : !checkoutExpired ? <p role="status" className="mt-5 text-sm text-red-800">当前订单暂不可付款，请刷新页面核对状态。</p> : null}
                {checkoutExpired ? <div role="status" className="mt-4 flex gap-2 rounded-[18px] border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><p>付款时间已过，请勿继续付款。已付款请等待确认，系统将持续确认至 {formatDate(data.monitor_until)}；尚未付款请返回商户重新下单。</p></div> : null}
              </div>
            </CardContent>
          </Card>

          <aside className="min-w-0 space-y-5">
            {confirmation.canPay ? <Card className="rounded-[24px] border-[#e6ebf4] bg-white shadow-[0_10px_30px_-18px_rgba(24,34,59,0.16)]"><CardContent className="p-5 sm:p-6"><h2 className="text-[15px] font-semibold tracking-tight">付款只需三步</h2><ol className="mt-2 divide-y divide-[#e6ebf4]">{[
              ["打开支付宝扫码", "使用支付宝扫一扫，识别页面中的二维码。"],
              ["核对金额后付款", data.collection_mode === "business_qr" ? `输入本单应付 ¥${data.payable_money}，以支付宝确认页显示金额为准。` : "核对支付宝页面显示的金额，并保留转账备注。"],
              ["返回此页等待确认", "付款后订单将自动更新。"],
            ].map(([title, description], index) => <li key={title} className="flex gap-3 py-4 last:pb-0"><span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-[#eef5ff] text-[13px] font-semibold text-[#0758ce]">{index + 1}</span><div><h3 className="text-sm font-medium leading-6">{title}</h3><p className="mt-1 text-xs leading-5 text-slate-600">{description}</p></div></li>)}</ol></CardContent></Card> : null}
            <Card className="rounded-[24px] border-[#e6ebf4] bg-white shadow-[0_10px_30px_-18px_rgba(24,34,59,0.16)]"><CardContent className="p-5 sm:p-6"><h2 className="text-[15px] font-semibold tracking-tight">订单信息</h2><dl className="mt-3 divide-y divide-[#e6ebf4]"><div className="flex items-center justify-between gap-3 py-3.5 text-sm"><dt className="text-slate-600">支付方式</dt><dd className="font-medium text-[#0758ce]">支付宝</dd></div><div className="py-3.5"><dt className="text-xs text-slate-600">商户订单号</dt><dd className="mt-1.5 break-all text-[13px] leading-5 tabular-nums">{data.out_trade_no}</dd></div><div className="py-3.5 last:pb-0"><dt className="text-xs text-slate-600">平台订单号</dt><dd className="mt-1.5 break-all text-[13px] leading-5 tabular-nums">{data.trade_no}</dd></div><div className="py-3.5 last:pb-0"><dt className="text-xs text-slate-600">创建时间</dt><dd className="mt-1.5 text-xs tabular-nums">{formatDate(data.created_at)}</dd></div></dl></CardContent></Card>
            <p role="status" className="flex items-start gap-2 px-1 text-xs leading-5 text-slate-600"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#0758ce]" aria-hidden="true" /><span>支付结果以系统到账确认为准。</span></p>
          </aside>
        </div>
        <footer className="mt-7 text-center text-xs text-slate-500">AliMPay · 订单收银台</footer>
      </div>
    </main>
  );
}
