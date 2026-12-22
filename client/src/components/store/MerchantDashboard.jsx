import React, { useState, useRef, useEffect, useCallback } from "react";
import jsQR from "jsqr";
import {
  Store,
  QrCode,
  CheckCircle2,
  Clock,
  PlusCircle,
  Package,
  Check,
  AlertCircle,
  AlertTriangle,
  Trash2,
  ShieldCheck,
  X,
  Camera,
  Download,
  KeyRound,
} from "lucide-react";
import { useStore } from "../../context/StoreContext";
import { authApi } from "../../services/api";
import { Badge, Button, Card, Input, Modal, Select, Tabs, Textarea } from "../ui";

const sanitizeCsvCell = (val) => {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
};

export const MerchantDashboard = () => {
  const {
    orders,
    products,
    verifyAndDispenseOrder,
    confirmCounterPayment,
    markOrderReady,
    cancelStoreOrder,
    addStoreProduct,
    updateStoreProduct,
    deleteStoreProduct,
  } = useStore();

  const [verifyCodeInput, setVerifyCodeInput] = useState("");
  const [verificationResult, setVerificationResult] = useState(null);
  const [activeTab, setActiveTab] = useState("queue"); // queue | today | inventory | fulfilled
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);

  // Camera QR Scanner State
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [isScanningBusy, setIsScanningBusy] = useState(false);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const scanLockRef = useRef(false);

  // New Product Form state
  const [newProdName, setNewProdName] = useState("");
  const [newProdCategory, setNewProdCategory] = useState("Drawing & Drafting");
  const [newProdPrice, setNewProdPrice] = useState("");
  const [newProdOriginalPrice, setNewProdOriginalPrice] = useState("");
  const [newProdStock, setNewProdStock] = useState("50");
  const [newProdDesc, setNewProdDesc] = useState("");
  const [isPasscodeModalOpen, setIsPasscodeModalOpen] = useState(false);
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const [passcodeFeedback, setPasscodeFeedback] = useState({ type: "", text: "" });

  const todayStr = new Date().toDateString();
  const todaysOrders = orders.filter(
    (o) => o.placedAt && new Date(o.placedAt).toDateString() === todayStr
  );
  const todaysPaidRevenue = todaysOrders
    .filter((o) =>
      ["paid", "PAID", "Paid & Verified"].includes(o.paymentStatus)
    )
    .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

  const pendingOrders = orders.filter((o) =>
    ["pending_payment", "paid", "ready", "Ready for Pickup", "Pending Pickup"].includes(o.status)
  );
  const fulfilledOrders = orders.filter((o) =>
    ["picked_up", "Picked Up / Completed", "Picked Up"].includes(o.status)
  );
  const lowStockProducts = products.filter((p) => Number(p.stockCount ?? 0) <= 5);

  const totalSalesRevenue = orders
    .filter((o) =>
      ["paid", "PAID", "Paid & Verified"].includes(o.paymentStatus)
    )
    .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

  const playBeepSound = useCallback(() => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.2);
    } catch {
      /* ignore audio errors */
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const handleVerifyScannedValue = useCallback(
    async (rawCodeOrPayload) => {
      if (!rawCodeOrPayload || scanLockRef.current) return;
      scanLockRef.current = true;
      setIsScanningBusy(true);
      playBeepSound();

      const trimmed = String(rawCodeOrPayload).trim();
      const isShortCode = /^UM-[A-F0-9]{6,12}$/i.test(trimmed);
      const result = isShortCode
        ? await verifyAndDispenseOrder(trimmed, null)
        : await verifyAndDispenseOrder(null, trimmed);

      setVerificationResult(result);
      setIsScanningBusy(false);
      stopCamera();
      setIsScannerOpen(false);
      scanLockRef.current = false;
    },
    [playBeepSound, stopCamera, verifyAndDispenseOrder]
  );

  // Start / Stop real WebRTC Camera QR Scanner when modal opens
  useEffect(() => {
    if (!isScannerOpen) {
      stopCamera();
      return undefined;
    }

    let cancelled = false;
    scanLockRef.current = false;
    setCameraError("");

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera access is not supported in this browser. Enter code manually below.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const tick = () => {
          if (cancelled || !videoRef.current || !canvasRef.current) return;
          const video = videoRef.current;
          if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
            const canvas = canvasRef.current;
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: "dontInvert",
            });
            if (decoded?.data) {
              void handleVerifyScannedValue(decoded.data);
              return;
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        setCameraError(
          err?.message || "Camera permission denied. Use manual pickup code entry below."
        );
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isScannerOpen, handleVerifyScannedValue, stopCamera]);

  const handleVerifyCode = async (e, codeToVerify = null) => {
    e?.preventDefault();
    const code = codeToVerify || verifyCodeInput;
    if (!code || !code.trim()) return;

    playBeepSound();
    const result = await verifyAndDispenseOrder(code);
    setVerificationResult(result);
    if (result.success) {
      setVerifyCodeInput("");
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "OrderID",
      "PickupCode",
      "StudentName",
      "StudentRoll",
      "Status",
      "PaymentStatus",
      "PaymentMethod",
      "TotalINR",
      "PickupSlot",
      "Items",
      "PlacedAt",
    ];
    const rows = orders.map((o) =>
      [
        o.id,
        o.pickupCode || "",
        o.studentName,
        o.studentRoll || "",
        o.status,
        o.paymentStatus,
        o.paymentMethod,
        o.totalAmount,
        o.pickupSlot || "",
        (o.items || []).map((i) => `${i.quantity}x ${i.name}`).join(" | "),
        o.placedAt || "",
      ]
        .map(sanitizeCsvCell)
        .join(",")
    );

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `unimandi-sac-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!newProdName || !newProdPrice) return;

    await addStoreProduct({
      name: newProdName.trim(),
      category: newProdCategory,
      price: Number(newProdPrice),
      originalPrice: newProdOriginalPrice ? Number(newProdOriginalPrice) : undefined,
      stockCount: Number(newProdStock),
      description: newProdDesc.trim(),
      unit: "piece",
    });

    setIsAddProductOpen(false);
    setNewProdName("");
    setNewProdPrice("");
    setNewProdOriginalPrice("");
    setNewProdDesc("");
  };

  const displayedOrders = activeTab === "today" ? todaysOrders : pendingOrders;

  return (
    <div className="space-y-6 text-left animate-reveal-up pb-12">
      {/* Merchant Header & Daily Sales Summary */}
      <div className="bg-brand-navy text-white p-6 sm:p-8 rounded-3xl border border-slate-700 shadow-card flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-brand-orange text-white text-[10px] font-bold uppercase tracking-wider">
              <Store className="w-3 h-3" />
              <span>SAC Store Merchant Terminal</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/30">
              <ShieldCheck className="w-3 h-3" />
              <span>Single-Use QR Guard Active</span>
            </span>
          </div>

          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-white tracking-tight">
            SAC Store — Merchant Dashboard
          </h1>
          <p className="text-xs text-slate-300">
            Scan student QR pickup passes, confirm counter UPI payments, and manage stationery stock.
          </p>
        </div>

        {/* Daily + Total Sales Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 w-full lg:w-auto shrink-0">
          <div className="bg-white/10 p-3.5 rounded-2xl border border-white/15 text-left">
            <span className="text-[10px] uppercase font-bold text-slate-300 block">
              Today&apos;s Sales
            </span>
            <p className="font-heading font-extrabold text-xl text-brand-orange mt-0.5">
              ₹{todaysPaidRevenue.toLocaleString("en-IN")}
            </p>
            <span className="text-[10px] text-slate-300">{todaysOrders.length} orders today</span>
          </div>

          <div className="bg-white/10 p-3.5 rounded-2xl border border-white/15 text-left">
            <span className="text-[10px] uppercase font-bold text-slate-300 block">
              Total Revenue
            </span>
            <p className="font-heading font-extrabold text-xl text-white mt-0.5">
              ₹{totalSalesRevenue.toLocaleString("en-IN")}
            </p>
            <span className="text-[10px] text-emerald-300 font-semibold">
              {fulfilledOrders.length} picked up
            </span>
          </div>

          <div className="col-span-2 sm:col-span-1 flex flex-col gap-2 justify-center">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleExportCsv}
              className="w-full"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setPasscodeFeedback({ type: "", text: "" });
                setIsPasscodeModalOpen(true);
              }}
              className="w-full"
            >
              <KeyRound className="w-4 h-4" />
              <span>Change Passcode</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Low-Stock Alerts Banner */}
      {lowStockProducts.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs">
              <strong className="text-brand-navy font-bold block">
                Low Stock Alert ({lowStockProducts.length} item{lowStockProducts.length > 1 ? "s" : ""} at ≤ 5 left)
              </strong>
              <p className="text-amber-900 mt-0.5">
                {lowStockProducts.map((p) => `${p.name} (${p.stockCount})`).join(" • ")}
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveTab("inventory")}
            className="shrink-0"
          >
            Manage Stock
          </Button>
        </div>
      )}

      {/* Quick QR / Pickup Code Verifier */}
      <Card padding="md" className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="font-heading font-bold text-lg text-brand-navy flex items-center gap-2">
              <QrCode className="w-5 h-5 text-brand-orange" />
              <span>Counter QR &amp; Pickup Code Verifier</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Scan the student&apos;s QR pass using your device camera or type their UM-code manually.
            </p>
          </div>

          <Button onClick={() => setIsScannerOpen(true)} variant="navy" size="md">
            <Camera className="w-4 h-4 text-brand-orange" />
            <span>Open Camera QR Scanner</span>
          </Button>
        </div>

        <form onSubmit={handleVerifyCode} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="manual-pickup-code" className="sr-only">
              Enter student pickup code
            </label>
            <input
              id="manual-pickup-code"
              type="text"
              value={verifyCodeInput}
              onChange={(e) => setVerifyCodeInput(e.target.value)}
              placeholder="Enter pickup token code (e.g. UM-A1B2C3D4)"
              className="w-full min-h-[44px] px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold text-brand-navy tracking-wider uppercase"
            />
          </div>

          <Button type="submit" variant="primary" disabled={!verifyCodeInput.trim()}>
            <CheckCircle2 className="w-4 h-4" />
            <span>Verify &amp; Dispense</span>
          </Button>
        </form>

        {verificationResult && (
          <div
            role="status"
            className={`p-4 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
              verificationResult.success
                ? "bg-emerald-50 text-emerald-900 border-emerald-300"
                : "bg-rose-50 text-rose-900 border-rose-300"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {verificationResult.success ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div>
                <strong className="block text-sm font-bold">
                  {verificationResult.success ? "Pass Verified & Dispensed!" : "Verification Rejected"}
                </strong>
                <p className="mt-0.5">{verificationResult.message}</p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Dismiss verification alert"
              onClick={() => setVerificationResult(null)}
              className="text-slate-500 hover:text-brand-navy"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        )}
      </Card>

      {/* Real Camera QR Scanner Modal (jsQR + manual fallback) */}
      {isScannerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Camera QR Scanner"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
        >
          <div className="relative w-full max-w-lg bg-brand-navy rounded-3xl border border-slate-700 p-5 sm:p-6 text-white shadow-modal text-left space-y-4">
            <div className="flex items-center justify-between border-b border-slate-700 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-brand-orange text-white">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-bold text-base text-white">
                    Live Camera QR Scanner
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Point rear camera at the student&apos;s Digital QR Pass
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close scanner"
                onClick={() => setIsScannerOpen(false)}
                className="rounded-full bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Camera Viewfinder */}
            <div className="relative aspect-video w-full rounded-2xl bg-slate-900 border-2 border-dashed border-brand-orange/60 overflow-hidden flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${cameraError ? "hidden" : ""}`}
              />
              <canvas ref={canvasRef} className="hidden" />
              {cameraError && (
                <div className="p-4 text-center space-y-2">
                  <QrCode className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-xs text-amber-300 font-medium">{cameraError}</p>
                </div>
              )}
              {isScanningBusy && (
                <div className="absolute inset-0 bg-brand-navy/80 flex items-center justify-center text-sm font-bold">
                  Verifying QR pass...
                </div>
              )}
            </div>

            {/* Manual entry fallback inside scanner */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (verifyCodeInput.trim()) void handleVerifyScannedValue(verifyCodeInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={verifyCodeInput}
                onChange={(e) => setVerifyCodeInput(e.target.value)}
                placeholder="Manual fallback: UM-XXXXXXXX"
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-white text-brand-navy font-mono font-bold text-xs uppercase"
              />
              <Button type="submit" variant="primary" size="sm">
                Verify
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Navigation Tabs + Add Inventory CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          activeTab={activeTab}
          onChange={setActiveTab}
          tabs={[
            {
              id: "queue",
              label: "Active Queue",
              badge: pendingOrders.length,
              icon: <Clock className="w-4 h-4 text-brand-orange" />,
            },
            {
              id: "today",
              label: "Today's Orders",
              badge: todaysOrders.length,
            },
            {
              id: "inventory",
              label: "Inventory",
              badge: products.length,
              icon: <Package className="w-4 h-4" />,
            },
            {
              id: "fulfilled",
              label: "Picked Up",
              badge: fulfilledOrders.length,
              icon: <Check className="w-4 h-4 text-emerald-400" />,
            },
          ]}
        />

        {activeTab === "inventory" && (
          <Button onClick={() => setIsAddProductOpen(true)} variant="primary" size="sm">
            <PlusCircle className="w-4 h-4" />
            <span>Add Store Item</span>
          </Button>
        )}
      </div>

      {/* QUEUE / TODAY'S ORDERS TAB */}
      {(activeTab === "queue" || activeTab === "today") && (
        <div className="space-y-4">
          {displayedOrders.length === 0 ? (
            <Card className="p-10 text-center text-xs text-slate-500">
              <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500 mb-2" />
              No orders in this view right now.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {displayedOrders.map((ord) => (
                <Card key={ord.id} className="space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-base text-brand-navy bg-slate-100 px-2.5 py-1 rounded-xl">
                        {ord.pickupCode || "UNPAID"}
                      </span>
                      <Badge
                        variant={
                          ord.status === "pending_payment"
                            ? "warning"
                            : ord.status === "picked_up"
                            ? "navy"
                            : ord.status === "cancelled" || ord.status === "refunded"
                            ? "danger"
                            : "success"
                        }
                      >
                        {ord.status}
                      </Badge>
                    </div>

                    <div className="text-xs">
                      <p className="font-bold text-brand-navy text-sm">
                        {ord.studentName} {ord.studentRoll ? `(${ord.studentRoll})` : ""}
                      </p>
                      <p className="text-slate-500">
                        {ord.pickupSlot || "SAC Counter #2"} •{" "}
                        {ord.placedAt ? new Date(ord.placedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Today"}
                      </p>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-xl space-y-1 text-xs">
                      {(ord.items || []).map((item, idx) => (
                        <div key={idx} className="flex justify-between text-brand-navy font-semibold">
                          <span>
                            {item.quantity}x {item.name}
                          </span>
                          <span>₹{Number(item.price) * Number(item.quantity)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sm text-brand-navy">
                      ₹{ord.totalAmount} ({ord.paymentMethod})
                    </strong>

                    <div className="flex flex-wrap items-center gap-2">
                      {ord.status === "pending_payment" && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={async () => {
                            const res = await confirmCounterPayment(ord.id);
                            setVerificationResult(res);
                          }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirm UPI</span>
                        </Button>
                      )}

                      {ord.status === "paid" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            const res = await markOrderReady(ord.id);
                            setVerificationResult(res);
                          }}
                        >
                          Mark Ready
                        </Button>
                      )}

                      {(ord.status === "paid" || ord.status === "ready") && ord.pickupCode && (
                        <Button
                          size="sm"
                          variant="navy"
                          className="bg-emerald-600 hover:bg-emerald-700"
                          onClick={async () => {
                            const res = await verifyAndDispenseOrder(ord.pickupCode);
                            setVerificationResult(res);
                          }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Picked Up</span>
                        </Button>
                      )}

                      {!["picked_up", "cancelled", "refunded"].includes(ord.status) && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            const isPaid = ord.paymentStatus === "paid";
                            const res = await cancelStoreOrder(ord.id, {
                              reason: isPaid ? "Refunded at counter" : "Cancelled at counter",
                              refund: isPaid,
                            });
                            setVerificationResult(res);
                          }}
                        >
                          {ord.paymentStatus === "paid" ? "Refund" : "Cancel"}
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* INVENTORY TAB */}
      {activeTab === "inventory" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.map((prod) => {
            const stockCount = Number(prod.stockCount ?? 0);
            const isLow = stockCount <= 5;
            return (
              <Card key={prod.id} className="space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-3">
                    <img
                      src={prod.image}
                      alt={prod.name}
                      className="w-14 h-14 rounded-xl object-cover ring-1 ring-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase text-slate-500 block truncate">
                        {prod.category}
                      </span>
                      <h4 className="font-heading font-bold text-sm text-brand-navy truncate">
                        {prod.name}
                      </h4>
                      <span className="font-bold text-sm text-brand-navy">₹{prod.price}</span>
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50 rounded-xl text-xs flex justify-between items-center">
                    <span className={isLow ? "text-amber-700 font-bold" : "text-slate-600"}>
                      {isLow ? `Low Stock (${stockCount})` : "Live Stock:"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={`Decrease stock for ${prod.name}`}
                        onClick={() =>
                          updateStoreProduct(prod.id, {
                            stockCount: Math.max(0, stockCount - 1),
                          })
                        }
                        className="bg-slate-200 hover:bg-slate-300 border-0 shadow-none text-xs font-bold"
                      >
                        -1
                      </Button>
                      <span className="font-bold px-2">{stockCount}</span>
                      <Button
                        variant="primary"
                        size="icon"
                        aria-label={`Increase stock for ${prod.name}`}
                        onClick={() =>
                          updateStoreProduct(prod.id, {
                            stockCount: stockCount + 5,
                          })
                        }
                        className="shadow-none text-xs font-bold"
                      >
                        +5
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
                  <Badge variant={stockCount > 0 ? (isLow ? "warning" : "success") : "danger"}>
                    {stockCount > 0 ? (isLow ? `Only ${stockCount} left` : "In Stock") : "Out of Stock"}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${prod.name}`}
                    onClick={() => {
                      if (window.confirm(`Remove ${prod.name} from UniMandi Store?`)) {
                        deleteStoreProduct(prod.id);
                      }
                    }}
                    className="text-danger-dark hover:bg-danger-light"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* FULFILLED TAB */}
      {activeTab === "fulfilled" && (
        <Card padding="none" className="overflow-hidden">
          {fulfilledOrders.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No completed handovers recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {fulfilledOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-brand-navy">
                        {ord.pickupCode}
                      </span>
                      <Badge variant="success">Picked Up</Badge>
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      Student: <strong>{ord.studentName}</strong> ({ord.studentRoll})
                    </p>
                    <p className="text-slate-500 text-[11px] mt-0.5">
                      {(ord.items || []).map((i) => `${i.quantity}x ${i.name}`).join(", ")}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-heading font-bold text-sm text-brand-navy block">
                      ₹{ord.totalAmount}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {ord.completedAt ? new Date(ord.completedAt).toLocaleString() : "Completed"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Add Store Product Modal */}
      <Modal
        isOpen={isAddProductOpen}
        onClose={() => setIsAddProductOpen(false)}
        title="Add Store Item"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateProduct} className="space-y-3.5">
          <Input
            label="Product Name"
            required
            placeholder="e.g. A2 Sheet Folder or Lab Coat"
            value={newProdName}
            onChange={(e) => setNewProdName(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Category"
              value={newProdCategory}
              onChange={(e) => setNewProdCategory(e.target.value)}
              options={[
                "Drawing & Drafting",
                "Lab Records & Manuals",
                "Notebooks & Stationery",
                "Electronics & Tech",
              ]}
            />
            <Input
              label="Price (₹)"
              type="number"
              min="1"
              required
              value={newProdPrice}
              onChange={(e) => setNewProdPrice(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Original Price (Optional)"
              type="number"
              value={newProdOriginalPrice}
              onChange={(e) => setNewProdOriginalPrice(e.target.value)}
            />
            <Input
              label="Initial Stock Count"
              type="number"
              min="0"
              value={newProdStock}
              onChange={(e) => setNewProdStock(e.target.value)}
            />
          </div>
          <Textarea
            label="Description"
            rows={2}
            value={newProdDesc}
            onChange={(e) => setNewProdDesc(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setIsAddProductOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save to Store
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={isPasscodeModalOpen}
        onClose={() => setIsPasscodeModalOpen(false)}
        title="Change SAC Store Passcode"
        size="md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPasscodeFeedback({ type: "", text: "" });
            if (newPasscode.trim().length < 16) {
              setPasscodeFeedback({
                type: "error",
                text: "New passcode must be at least 16 characters.",
              });
              return;
            }
            if (newPasscode.trim() !== confirmPasscode.trim()) {
              setPasscodeFeedback({
                type: "error",
                text: "New passcode and confirmation do not match.",
              });
              return;
            }
            setPasscodeSaving(true);
            try {
              const res = await authApi.storeChangePasscode({
                currentPasscode: currentPasscode.trim(),
                newPasscode: newPasscode.trim(),
              });
              setPasscodeFeedback({
                type: "success",
                text: res?.message || "Passcode updated successfully.",
              });
              setCurrentPasscode("");
              setNewPasscode("");
              setConfirmPasscode("");
            } catch (err) {
              setPasscodeFeedback({
                type: "error",
                text: err.message || "Failed to update passcode.",
              });
            } finally {
              setPasscodeSaving(false);
            }
          }}
          className="space-y-4 text-left"
        >
          {passcodeFeedback.text && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border ${
                passcodeFeedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {passcodeFeedback.text}
            </div>
          )}
          <Input
            label="Current Passcode"
            type="password"
            required
            value={currentPasscode}
            onChange={(e) => setCurrentPasscode(e.target.value)}
          />
          <Input
            label="New Passcode (min 16 characters)"
            type="password"
            minLength={16}
            required
            value={newPasscode}
            onChange={(e) => setNewPasscode(e.target.value)}
          />
          <Input
            label="Confirm New Passcode"
            type="password"
            minLength={16}
            required
            value={confirmPasscode}
            onChange={(e) => setConfirmPasscode(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setIsPasscodeModalOpen(false)}>
              Close
            </Button>
            <Button type="submit" variant="primary" isLoading={passcodeSaving}>
              Update Passcode
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
