import { useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import Swal, { type SweetAlertIcon } from "sweetalert2";
import { Loader2, Smartphone } from "lucide-react";
import {
  api,
  SERVER_URL,
  waitForPayment,
  type ApiError,
  type PaymentStatus,
  type StkPushResponse,
} from "../api";

const GREEN = "#16a34a";

interface ResultMessage {
  icon: SweetAlertIcon;
  title: string;
  text?: string;
}

// What to tell the customer for each final status
const RESULTS: Partial<Record<PaymentStatus, ResultMessage>> = {
  success: { icon: "success", title: "Payment successful" },
  cancelled: { icon: "error", title: "Payment cancelled", text: "You cancelled the M-Pesa prompt." },
  wrong_pin: { icon: "error", title: "Wrong PIN", text: "The M-Pesa PIN entered was incorrect. Please try again." },
  insufficient_funds: { icon: "error", title: "Insufficient funds", text: "Your M-Pesa balance is too low for this payment." },
  timeout: { icon: "warning", title: "No response", text: "We did not get a response in time. Please try again." },
};
const FAILED: ResultMessage = { icon: "error", title: "Payment failed" };

interface FormErrors {
  phone?: string;
  amount?: string;
}

const PayWithMpesa = () => {
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const found: FormErrors = {};
    if (!/^(\+?254|0)[17]\d{8}$/.test(phone.replace(/\s/g, ""))) {
      found.phone = "Enter a valid Safaricom number, e.g. 0712345678";
    }
    const value = Number(amount);
    if (!Number.isInteger(value) || value < 1 || value > 250000) {
      found.amount = "Enter a whole amount between 1 and 250,000";
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);

    try {
      // 1. Ask the backend to send the STK push
      const { data } = await api.post<StkPushResponse>("/stkpush", { phone, amount: Number(amount) });

      // 2. Wait while the customer enters their PIN
      Swal.fire({
        title: "Check your phone",
        text: "Enter your M-Pesa PIN on the prompt to complete the payment.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading(),
      });
      const result = await waitForPayment(data.CheckoutRequestID);

      // 3. Show the result
      const shown = RESULTS[result.status] ?? FAILED;
      const text =
        result.status === "success"
          ? `KES ${result.amount ?? amount} received.${result.receipt ? ` Receipt: ${result.receipt}` : ""}`
          : shown.text || result.resultDesc || "Please try again.";

      Swal.fire({ icon: shown.icon, title: shown.title, text, confirmButtonColor: GREEN });

      if (result.status === "success") {
        setPhone("");
        setAmount("");
      }
    } catch (err) {
      const reply = isAxiosError<ApiError>(err) ? err.response : undefined;
      Swal.fire({
        icon: "error",
        title: "Could not start the payment",
        text: reply
          ? reply.data?.details || reply.data?.error || "Please try again."
          : `Could not reach the server at ${SERVER_URL}. Is the backend running?`,
        confirmButtonColor: GREEN,
      });
    } finally {
      setLoading(false);
    }
  };

  const inputClass = (hasError?: string) =>
    `w-full py-3 pr-4 rounded-xl border shadow-sm outline-none transition focus:ring-2 ${
      hasError ? "border-red-400 focus:ring-red-300" : "border-slate-300 focus:ring-green-400"
    }`;

  return (
    <div className="max-w-md mx-auto mt-10 bg-white rounded-3xl shadow-xl border border-slate-200 p-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-semibold text-green-700">Pay with M-Pesa</h1>
        <p className="mt-2 text-slate-500">Enter your details to receive a payment prompt</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <div>
          <label htmlFor="phone" className="block text-sm font-semibold text-slate-700 mb-2">
            M-Pesa phone number
          </label>
          <div className="relative">
            <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              id="phone"
              type="tel"
              placeholder="0712345678"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={`${inputClass(errors.phone)} pl-11`}
              disabled={loading}
            />
          </div>
          {errors.phone && <p className="mt-1 text-xs text-red-500">{errors.phone}</p>}
        </div>

        <div>
          <label htmlFor="amount" className="block text-sm font-semibold text-slate-700 mb-2">
            Amount
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
              KES
            </span>
            <input
              id="amount"
              type="number"
              min="1"
              step="1"
              placeholder="100"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${inputClass(errors.amount)} pl-14`}
              disabled={loading}
            />
          </div>
          {errors.amount && <p className="mt-1 text-xs text-red-500">{errors.amount}</p>}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center py-3 px-4 font-bold text-white bg-green-600 hover:bg-green-700 rounded-xl transition focus:ring-4 focus:ring-green-300 disabled:bg-green-300 disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <Loader2 className="w-5 h-5 mr-2 animate-spin" />
              Processing...
            </>
          ) : (
            `Pay KES ${Number(amount) || 0}`
          )}
        </button>
      </form>
    </div>
  );
};

export default PayWithMpesa;
