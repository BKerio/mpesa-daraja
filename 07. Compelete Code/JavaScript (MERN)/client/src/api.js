import axios from "axios";
import { io } from "socket.io-client";

// Where the backend runs. Change it in client/.env (see .env.example).
export const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:5000";

export const api = axios.create({ baseURL: `${SERVER_URL}/api` });

// Resolves with the payment's final result, whichever arrives first:
//   1. the callback result, pushed instantly over Socket.IO
//   2. a status check via /stkquery every few seconds (works even when
//      Safaricom cannot reach your callback URL)
//   3. { status: "timeout" } after two minutes
export function waitForPayment(checkoutRequestId, { timeoutMs = 120000, pollEveryMs = 5000 } = {}) {
  return new Promise((resolve) => {
    let finished = false;

    const poller = setInterval(async () => {
      try {
        const { data } = await api.post("/stkquery", { checkoutRequestId });
        if (data.status !== "pending") finish(data);
      } catch {
        // A failed check is not a failed payment, so keep waiting
      }
    }, pollEveryMs);

    const timer = setTimeout(() => finish({ checkoutRequestId, status: "timeout" }), timeoutMs);

    const socket = io(SERVER_URL);
    // Join this payment's room, and join again after any reconnect
    socket.on("connect", () => socket.emit("join_checkout", { checkoutRequestId }));
    socket.on("transaction_update", (data) => finish(data));

    function finish(result) {
      if (finished) return;
      finished = true;
      clearInterval(poller);
      clearTimeout(timer);
      socket.disconnect();
      resolve(result);
    }
  });
}
