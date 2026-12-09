# M-Pesa Express (STK Push): MERN

A small Express + MongoDB backend with a React + TypeScript client that sends an M-Pesa STK push to a customer's phone, receives Safaricom's callback and shows the result in the browser the moment it arrives.

```
backend/
  index.js              Express, Socket.IO and MongoDB setup
  routes/mpesa.js       All the M-Pesa code: token, STK push, callback, status query, transactions
  models/Payment.js     One document per payment
client/
  src/api.ts            Backend URL, axios instance, payment types and waitForPayment()
  src/pages/PayWithMpesa.tsx    Payment form
  src/pages/Transactions.tsx    Latest payments with their status
```

The client is written in TypeScript. `npm run build` type-checks it before bundling, and `npm run lint` runs ESLint with `typescript-eslint`.

## Quick start

You need **Node.js 20+**, **MongoDB** (local or Atlas) and a [Daraja](https://developer.safaricom.co.ke) app with M-Pesa Express enabled.

**1. Backend** (http://localhost:5000)

```bash
cd backend
cp .env.example .env        # then fill in your Daraja credentials
npm install
npm run dev
```

**2. Callback URL.** Safaricom must be able to reach your backend, so expose it with a tunnel:

```bash
ngrok http 5000
```

Set `MPESA_CALLBACK_URL=https://<your-ngrok-url>/api/stkpush/callback` in `backend/.env` and restart the backend.

**3. Client** (http://localhost:5173)

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173, enter a phone number and an amount, and approve the prompt on the phone.

## How a payment flows

1. The client sends `POST /api/stkpush` with `{ phone, amount }`. The backend sends the STK push, saves a `pending` payment and returns the `CheckoutRequestID`.
2. The client joins a Socket.IO room named after that `CheckoutRequestID`.
3. The customer enters their PIN. Safaricom posts the result to `/api/stkpush/callback`, the backend saves it and emits `transaction_update` to the room, and the client shows the result.
4. As a backup, the client also checks `POST /api/stkquery` every 5 seconds, so it still gets the result if the callback cannot reach you. It stops waiting after 2 minutes.

> **Testing without ngrok:** set `MPESA_CALLBACK_URL` to any HTTPS URL. Payments still complete through the status check, but the M-Pesa receipt number only comes with the callback.

## API

Base URL: `http://localhost:5000/api`

| Method | Path | Body | Description |
|---|---|---|---|
| `POST` | `/stkpush` | `{ phone, amount }` | Sends the STK push. `phone` can be `07…`, `01…`, `2547…` or `+2547…`. Returns Daraja's response, including `CheckoutRequestID`. |
| `POST` | `/stkpush/callback` | Daraja payload | Called by Safaricom with the result. Always answers `200`. |
| `POST` | `/stkquery` | `{ checkoutRequestId }` | Returns `{ status, resultCode, resultDesc, amount, receipt, phone }`. `status` is `pending` until the customer responds. |
| `GET` | `/transactions` | | The latest 50 payments, newest first. |

**Socket.IO:** emit `join_checkout` with `{ checkoutRequestId }`, then listen for `transaction_update`. It carries the same shape as `/stkquery`.

**Statuses:** `pending`, `success`, `cancelled` (1032), `insufficient_funds` (1), `wrong_pin` (2001), `timeout` (1037), and `failed` for any other result code.

## Environment variables

**`backend/.env`**

| Variable | Description |
|---|---|
| `PORT` | Defaults to `5000` |
| `MONGO_URI` | MongoDB connection string |
| `CLIENT_ORIGIN` | The client's URL, for CORS. Leave empty to allow any origin. |
| `MPESA_BASE_URL` | `https://sandbox.safaricom.co.ke` or `https://api.safaricom.co.ke` |
| `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET` | From your app on the Daraja portal |
| `MPESA_SHORTCODE` | Your Paybill, or the store number for a Till. The sandbox uses `174379`. |
| `MPESA_PASSKEY` | The Lipa Na M-Pesa Online passkey |
| `MPESA_CALLBACK_URL` | Public HTTPS URL ending in `/api/stkpush/callback` |
| `MPESA_TRANSACTIONTYPE` | `CustomerPayBillOnline` (default) or `CustomerBuyGoodsOnline` for a Till |
| `TILL_NO` | Your Till number, when using `CustomerBuyGoodsOnline` |

The backend lists any missing variable when it starts.

**`client/.env`** (optional)

| Variable | Description |
|---|---|
| `VITE_SERVER_URL` | Where the backend runs. Defaults to `http://localhost:5000`. |
