import axios from "axios";
import { io } from "socket.io-client";

// Where the backend runs. Change it in client/.env (see .env.example).
export const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:5000";

export const api = axios.create({ baseURL: `${SERVER_URL}/api` });

export type PaymentStatus =
  | "pending"
  | "success"
  | "cancelled"
  | "insufficient_funds"
  | "wrong_pin"
  | "timeout"
  | "failed";

// Daraja's reply to an STK push (POST /api/stkpush)
export interface StkPushResponse {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResponseCode: string;
  ResponseDescription: string;
  CustomerMessage: string;
}

// A payment's result, from POST /api/stkquery or the Socket.IO "transaction_update" event
export interface PaymentResult {
  checkoutRequestId: string;
  status: PaymentStatus;
  resultCode?: number;
  resultDesc?: string;
  amount?: number;
  receipt?: string;
  phone?: string;
}

// A saved payment, from GET /api/transactions
export interface Payment {
  _id: string;
  CheckoutRequestID: string;
  MerchantRequestID?: string;
  PhoneNumber?: string;
  Amount?: number;
  Status: PaymentStatus;
  ResultCode?: number;
  ResultDesc?: string;
  MpesaReceiptNumber?: string;
  TransactionDate?: string;
  createdAt: string;
  updatedAt: string;
}

// The body of an error response from the backend
export interface ApiError {
  error?: string;
  details?: string;
}

// Resolves with the payment's final result, whichever arrives first:
//   1. the callback result, pushed instantly over Socket.IO
//   2. a status check via /stkquery every few seconds (works even when
//      Safaricom cannot reach your callback URL)
//   3. { status: "timeout" } after two minutes
export function waitForPayment(
  checkoutRequestId: string,
  { timeoutMs = 120000, pollEveryMs = 5000 } = {}
): Promise<PaymentResult> {
  return new Promise((resolve) => {
    let finished = false;

    const poller = setInterval(async () => {
      try {
        const { data } = await api.post<PaymentResult>("/stkquery", { checkoutRequestId });
        if (data.status !== "pending") finish(data);
      } catch {
        // A failed check is not a failed payment, so keep waiting
      }
    }, pollEveryMs);

    const timer = setTimeout(() => finish({ checkoutRequestId, status: "timeout" }), timeoutMs);

    const socket = io(SERVER_URL);
    // Join this payment's room, and join again after any reconnect
    socket.on("connect", () => socket.emit("join_checkout", { checkoutRequestId }));
    socket.on("transaction_update", (data: PaymentResult) => finish(data));

    function finish(result: PaymentResult) {
      if (finished) return;
      finished = true;
      clearInterval(poller);
      clearTimeout(timer);
      socket.disconnect();
      resolve(result);
    }
  });
}
