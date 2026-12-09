import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { api, type ApiError, type Payment, type PaymentStatus } from "../api";

const STATUS_STYLES: Partial<Record<PaymentStatus, string>> = {
  success: "bg-green-100 text-green-700",
  pending: "bg-yellow-100 text-yellow-700",
};
const FAILED_STYLE = "bg-red-100 text-red-700";

// 254712345678 -> 254712***678
const maskPhone = (phone?: string) => (phone ? phone.replace(/^(\d{6})\d{3}/, "$1***") : "-");

const Transactions = () => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get<Payment[]>("/transactions");
      setPayments(data);
    } catch (err) {
      const message = isAxiosError<ApiError>(err) ? err.response?.data?.error : undefined;
      setError(message || "Could not reach the server. Is the backend running?");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const query = search.trim().toLowerCase();
  const shown = payments.filter(
    (p) => !query || `${p.PhoneNumber ?? ""} ${p.MpesaReceiptNumber ?? ""}`.toLowerCase().includes(query)
  );
  const totalReceived = shown
    .filter((p) => p.Status === "success")
    .reduce((sum, p) => sum + (p.Amount || 0), 0);

  return (
    <div className="max-w-5xl mx-auto mt-6 bg-white rounded-2xl shadow-md border border-slate-200 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-green-700">Recent M-Pesa payments</h1>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by phone or receipt"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-green-400"
          />
        </div>
        <span className="bg-green-50 border border-green-200 text-green-700 font-semibold text-sm px-4 py-2 rounded-lg">
          Total received: KES {totalReceived.toLocaleString()}
        </span>
      </div>

      {loading && payments.length === 0 ? (
        <div className="flex items-center justify-center py-10 text-green-600">
          <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading...
        </div>
      ) : error ? (
        <p className="text-red-500">{error}</p>
      ) : shown.length === 0 ? (
        <p className="text-slate-500">No payments yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-green-50 text-left text-slate-600">
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Phone</th>
                <th className="px-4 py-2">Amount</th>
                <th className="px-4 py-2">Receipt</th>
                <th className="px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p._id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-2">{new Date(p.TransactionDate || p.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2">{maskPhone(p.PhoneNumber)}</td>
                  <td className="px-4 py-2">KES {(p.Amount || 0).toLocaleString()}</td>
                  <td className="px-4 py-2 font-mono">{p.MpesaReceiptNumber || "-"}</td>
                  <td className="px-4 py-2">
                    <span
                      title={p.ResultDesc}
                      className={`px-2 py-1 rounded-full text-xs font-medium capitalize ${
                        STATUS_STYLES[p.Status] ?? FAILED_STYLE
                      }`}
                    >
                      {p.Status.replace("_", " ")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default Transactions;
