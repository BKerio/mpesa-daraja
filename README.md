<div align="center">

# M-Pesa Daraja Integration Guide

**A practical, end-to-end guide to accepting M-Pesa payments through Safaricom's Daraja API, with complete reference implementations in Node.js (MERN) and Python (Django).**

![Safaricom Daraja](https://img.shields.io/badge/Safaricom-Daraja%20API-4CAF50)
![M-Pesa Express](https://img.shields.io/badge/M--Pesa-Express%20(STK%20Push)-00A651)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-4.2-092E20?logo=django&logoColor=white)

</div>

---

## Table of contents

- [Overview](#overview)
- [The guide](#the-guide)
- [How M-Pesa Express works](#how-m-pesa-express-works)
- [Reference implementations](#reference-implementations)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Exposing the callback URL locally](#exposing-the-callback-url-locally)
- [API reference](#api-reference)
- [Data model](#data-model)
- [Daraja result codes](#daraja-result-codes)
- [Troubleshooting](#troubleshooting)
- [Production readiness](#production-readiness)
- [References](#references)

---

## Overview

This repository walks through the full lifecycle of an M-Pesa integration, from choosing between a Paybill and a Till, through obtaining Daraja credentials, to initiating payments, receiving callbacks and confirming payment status.

Each concept is documented in its own chapter and then brought together in two working applications that implement the same flow with different stacks:

| | **Node.js (MERN)** | **Python (Django)** |
|---|---|---|
| Backend | Express 5, Mongoose, Socket.IO, Axios | Django 4.2, Requests |
| Frontend | React 18 with TypeScript, Vite, Tailwind CSS, SweetAlert2 | Django templates, Bootstrap 5 |
| Storage | MongoDB | SQLite (Django ORM) |
| OAuth token | Fetched once and reused until it expires | Fetched per request by a helper function |
| Status checking | Callback result pushed to the browser over Socket.IO, with client-side polling of the STK Query API as a backup | Client-side polling of the STK Query API through a Django view |

**What you will learn**

- The difference between a Paybill and a Till, and how to apply for one
- Which Daraja APIs exist and when to use each
- How to obtain sandbox and production credentials
- How to generate an OAuth access token and the STK password
- How to initiate an STK Push and handle the asynchronous callback
- How to query a transaction's status when a callback is delayed or lost

---

## The guide

Work through the chapters in order. Each one is self-contained and includes code samples in both JavaScript and Python where relevant.

| # | Chapter | Covers |
|:-:|---|---|
| 1 | [Paybill vs Till](01.%20paybill%20vs%20till/) | Choosing the right product, required documents and the application process |
| 2 | [Available APIs](02.%20Available%20APIs/) | An overview of the 15 Daraja APIs, from Authorization and C2B to Ratiba |
| 3 | [Getting Credentials](03.%20Getting%20Credentials/) | Creating a Daraja app and retrieving sandbox and live credentials |
| 4 | [Sending STK Push](04.%20Sending%20STK%20Push/) | Token generation, password construction and the STK Push request |
| 5 | [Handling Callback](05.%20Handling%20Callback/) | Parsing Daraja's callback payload and persisting the result |
| 6 | [Check Payment Status](06.%20Check%20Payment%20Status/) | Using the STK Query API as a fallback to the callback |
| 7 | [Complete Code](07.%20Compelete%20Code/) | Full MERN and Django applications |

---

## How M-Pesa Express works

```mermaid
sequenceDiagram
    autonumber
    participant U as Browser
    participant A as Your backend
    participant S as Safaricom Daraja
    participant P as Customer phone
    participant D as Database

    U->>A: Submit phone number and amount
    A->>S: GET /oauth/v1/generate (Basic auth)
    S-->>A: access_token
    A->>S: POST /mpesa/stkpush/v1/processrequest
    S-->>A: CheckoutRequestID, ResponseCode 0
    A-->>U: CheckoutRequestID
    S->>P: STK prompt
    P->>S: Customer enters M-Pesa PIN
    S->>A: POST <CallBackURL> with the result
    A->>D: Save the transaction
    loop Until a final result is returned
        U->>A: Check status (CheckoutRequestID)
        A->>S: POST /mpesa/stkpushquery/v1/query
        S-->>A: ResultCode, ResultDesc
        A-->>U: Success, failure or pending
    end
```

**Building the STK password**

Every STK Push and STK Query request is signed with a password derived from your shortcode, passkey and a timestamp:

```text
Timestamp = YYYYMMDDHHmmss            (e.g. 20261201143005)
Password  = Base64(Shortcode + Passkey + Timestamp)
```

The same timestamp must be sent in the `Timestamp` field of the request body.

---

## Reference implementations

### Node.js (MERN)

An Express API with all of its M-Pesa code in one file (`backend/routes/mpesa.js`), paired with a React single-page app. See the [MERN README](07.%20Compelete%20Code/JavaScript%20(MERN)/) for a walkthrough.

- **STK Push** validates and normalises the phone number (`07…`, `01…`, `254…` or `+254…`), sends the request and saves a `pending` payment keyed by its `CheckoutRequestID`.
- **Callback** acknowledges Safaricom immediately, saves the result (successful or not) and pushes it over Socket.IO to the browser waiting on that payment.
- **STK Query** is a backup for when the callback cannot reach you. It answers from the database if the callback has already arrived, and otherwise asks Daraja.
- **React client** has a payment form that waits for the result in a SweetAlert2 dialog, and a transactions page listing the latest payments with their status.

### Python (Django)

A server-rendered Django application with a single `mpesa_express` app.

- **Payment view** validates the form, normalises the phone number (`07…`, `254…` or `+254…`) and initiates the STK Push.
- **Pending page** polls the status endpoint from the browser until Daraja returns a final result.
- **Callback view** is CSRF-exempt so Safaricom can post to it, and saves successful transactions through the Django ORM.
- **Admin** is available at `/admin/` for inspecting stored transactions.

---

## Getting started

### Prerequisites

- A **Safaricom Daraja** app with M-Pesa Express enabled ([developer.safaricom.co.ke](https://developer.safaricom.co.ke)). See [Chapter 3](03.%20Getting%20Credentials/).
- **Node.js 20+** and npm, and a **MongoDB** instance (local or Atlas), for the MERN implementation
- **Python 3.12** for the Django implementation
- A tunnelling tool such as **ngrok** or **Cloudflare Tunnel** to receive callbacks during development

### Clone the repository

```bash
git clone <repo-url> mpesa-daraja
cd mpesa-daraja
```

### Run the MERN implementation

```bash
# Terminal 1: API on http://localhost:5000
cd "07. Compelete Code/JavaScript (MERN)/backend"
cp .env.example .env            # then fill in your Daraja credentials
npm install
npm run dev                     # restarts on file changes

# Terminal 2: React client on http://localhost:5173
cd "07. Compelete Code/JavaScript (MERN)/client"
npm install
npm run dev
```

### Run the Django implementation

```bash
cd "07. Compelete Code/Python (Django)/payments"

python -m venv .venv
source .venv/bin/activate       # Windows: .venv\Scripts\activate
pip install -r requirements.txt

python manage.py migrate
python manage.py runserver      # http://127.0.0.1:8000
```

---

## Configuration

Both implementations read their settings from a `.env` file in the backend directory. Use the sandbox values while developing, and switch to `https://api.safaricom.co.ke` with your production credentials when going live.

### MERN: `backend/.env`

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/mpesa
CLIENT_ORIGIN=http://localhost:5173

MPESA_BASE_URL=https://sandbox.safaricom.co.ke
MPESA_CONSUMER_KEY=your_consumer_key
MPESA_CONSUMER_SECRET=your_consumer_secret
MPESA_SHORTCODE=174379
MPESA_PASSKEY=your_passkey
MPESA_CALLBACK_URL=https://<public-host>/api/stkpush/callback

MPESA_TRANSACTIONTYPE=CustomerPayBillOnline   # or CustomerBuyGoodsOnline for a Till
TILL_NO=                                      # your Till number, for CustomerBuyGoodsOnline
```

The React client reads `VITE_SERVER_URL` from `client/.env` and defaults to `http://localhost:5000`.

### Django: `payments/.env`

```env
MPESA_BASE_URL=https://sandbox.safaricom.co.ke
CONSUMER_KEY=your_consumer_key
CONSUMER_SECRET=your_consumer_secret
MPESA_SHORTCODE=174379
MPESA_PASSKEY=your_passkey
CALLBACK_URL=https://<public-host>/callback/
```

| Variable | Description |
|---|---|
| `MPESA_BASE_URL` | `https://sandbox.safaricom.co.ke` for testing, `https://api.safaricom.co.ke` for production |
| `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET` (MERN)<br>`CONSUMER_KEY`, `CONSUMER_SECRET` (Django) | From your app on the Daraja portal |
| `MPESA_SHORTCODE` | Your Paybill number. The sandbox uses `174379`. |
| `MPESA_PASSKEY` | The Lipa Na M-Pesa Online passkey. The sandbox passkey is listed on the Daraja simulator. |
| `MPESA_CALLBACK_URL` (MERN)<br>`CALLBACK_URL` (Django) | A **public HTTPS** URL that Safaricom can reach. `localhost` will not work. |
| `MONGO_URI` | MongoDB connection string (MERN only). The server exits if it cannot connect. |
| `MPESA_TRANSACTIONTYPE`, `TILL_NO` | MERN only. Use `CustomerBuyGoodsOnline` and set `TILL_NO` to collect into a Till instead of a Paybill. |
| `CLIENT_ORIGIN` | MERN only. The React client's URL, allowed by CORS. Leave empty to allow any origin. |

> **Never commit `.env` files or credentials.** Rotate any key that has been pushed to a repository.

---

## Exposing the callback URL locally

Safaricom delivers payment results to your `CALLBACK_URL`, so your local server must be reachable from the internet:

```bash
ngrok http 5000      # MERN
ngrok http 8000      # Django
```

Copy the HTTPS forwarding URL into `CALLBACK_URL`, then restart the server. Free ngrok URLs change on every restart, so update the variable each time.

If the callback cannot reach you, payments still complete on the customer's phone. Both implementations fall back to the STK Query API so the UI can still report the result.

---

## API reference

### MERN

Base URL: `http://localhost:5000/api`

| Method | Path | Body | Description |
|---|---|---|---|
| `POST` | `/stkpush` | `{ phone, amount }` | Initiates an STK Push and saves a `pending` payment. `phone` can be `07…`, `01…`, `254…` or `+254…`. |
| `POST` | `/stkpush/callback` | Daraja payload | Receives the payment result from Safaricom, saves it and pushes it to the browser over Socket.IO. |
| `POST` | `/stkquery` | `{ checkoutRequestId }` | Returns the payment's current status, asking Daraja if no callback has arrived yet. |
| `GET` | `/transactions` | | The latest 50 payments, newest first. |

To get the result in real time, connect with Socket.IO, emit `join_checkout` with `{ checkoutRequestId }` and listen for `transaction_update`.

<details>
<summary><strong>Example: initiate a payment</strong></summary>

```bash
curl -X POST http://localhost:5000/api/stkpush \
  -H "Content-Type: application/json" \
  -d '{"phone":"0712345678","amount":1}'
```

```json
{
  "MerchantRequestID": "29115-34620561-1",
  "CheckoutRequestID": "ws_CO_011220261430053925",
  "ResponseCode": "0",
  "ResponseDescription": "Success. Request accepted for processing",
  "CustomerMessage": "Success. Request accepted for processing"
}
```

</details>

<details>
<summary><strong>Example: query a payment</strong></summary>

```bash
curl -X POST http://localhost:5000/api/stkquery \
  -H "Content-Type: application/json" \
  -d '{"checkoutRequestId":"ws_CO_011220261430053925"}'
```

```json
{
  "checkoutRequestId": "ws_CO_011220261430053925",
  "status": "success",
  "resultCode": 0,
  "resultDesc": "The service request is processed successfully.",
  "amount": 1,
  "receipt": "NLJ7RT61SV",
  "phone": "254712345678"
}
```

While the customer has not yet responded, `status` is `pending`. Other values are `cancelled`, `insufficient_funds`, `wrong_pin`, `timeout` and `failed`.

</details>

### Django

Base URL: `http://127.0.0.1:8000`

| Method | Path | Body | Description |
|---|---|---|---|
| `GET` / `POST` | `/` | Form: `phone_number`, `amount` | Renders the payment form and initiates the STK Push on submit. |
| `POST` | `/callback/` | Daraja payload | Receives the payment result from Safaricom and stores successful transactions. |
| `POST` | `/stk-status/` | `{ "checkout_request_id": "..." }` | Returns Daraja's STK Query response for the given request. |
| `GET` | `/admin/` | | Django admin for inspecting transactions. |

### Sample Daraja callback

```json
{
  "Body": {
    "stkCallback": {
      "MerchantRequestID": "29115-34620561-1",
      "CheckoutRequestID": "ws_CO_011220261430053925",
      "ResultCode": 0,
      "ResultDesc": "The service request is processed successfully.",
      "CallbackMetadata": {
        "Item": [
          { "Name": "Amount", "Value": 1.0 },
          { "Name": "MpesaReceiptNumber", "Value": "NLJ7RT61SV" },
          { "Name": "TransactionDate", "Value": 20261201143021 },
          { "Name": "PhoneNumber", "Value": 254712345678 }
        ]
      }
    }
  }
}
```

---

## Data model

The MERN implementation stores a `Payment` for every STK Push, created as `pending` and updated when the result arrives. The Django implementation stores a `Transaction` for each successful payment.

| Field | MERN (Mongoose) | Django (ORM) | Notes |
|---|---|---|---|
| Checkout ID | `CheckoutRequestID: String` | `checkout_id: CharField` | Unique. The Daraja `CheckoutRequestID`. |
| Amount | `Amount: Number` | `amount: DecimalField` | |
| Phone | `PhoneNumber: String` | `phone_number: CharField` | `254XXXXXXXXX` format |
| Receipt | `MpesaReceiptNumber: String` | `mpesa_code: CharField` | The M-Pesa receipt number, from the callback |
| Status | `pending` · `success` · `cancelled` · `insufficient_funds` · `wrong_pin` · `timeout` · `failed` | Free text (`Success`) | MERN also keeps Daraja's `ResultCode` and `ResultDesc` |
| Timestamps | `TransactionDate`, `createdAt`, `updatedAt` | `timestamp` | `TransactionDate` is when M-Pesa completed the payment |

---

## Daraja result codes

The most common `ResultCode` values returned in callbacks and STK Query responses:

| Code | Meaning |
|:-:|---|
| `0` | Payment completed successfully |
| `1` | Insufficient M-Pesa balance |
| `1032` | Request cancelled by the customer |
| `1037` | The customer could not be reached, or did not respond in time |
| `2001` | Wrong PIN entered |

While a payment is still in progress, the STK Query API responds with an error such as `The transaction is being processed` instead of a `ResultCode`. Treat that response as pending and keep polling.

---

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `400 Invalid Access Token` | The consumer key and secret belong to a different environment than `BASE_URL`, or the token has expired. |
| `Bad Request - Invalid Timestamp` or password errors | The passkey does not match the shortcode. In the Django implementation, the server clock may also not be on East Africa Time (UTC+3), because it generates the timestamp from the server's local time. The MERN backend always uses UTC+3. |
| `Invalid PhoneNumber` | The number is not in `2547XXXXXXXX` or `2541XXXXXXXX` format. |
| The STK prompt arrives, but the result is never recorded | `CALLBACK_URL` is not publicly reachable, or the ngrok URL has changed. Use the status query as a fallback. |
| The React client cannot reach the API | The backend is not running, or it is not on `http://localhost:5000`. Set `VITE_SERVER_URL` in `client/.env` to match. On macOS, AirPlay Receiver also uses port `5000`, so set `PORT` to another port, such as `5050`. |
| The MERN server exits on startup | It prints the variables missing from `backend/.env`, or MongoDB is not running. |
| The payment dialog waits for two minutes, then says "No response" | The customer did not respond, or neither the callback nor the status check reached the backend. Check the backend logs for `STK query failed`. |

---

## Production readiness

These implementations are built for learning. Address the following before handling real payments:

- **Store the `CheckoutRequestID` at initiation and record failed payments.** The MERN backend saves a `pending` payment when the STK Push is accepted and updates it with every result. The Django callback discards non-zero result codes. Persist them so customers and support staff can see what happened.
- **Always acknowledge callbacks.** Return HTTP 200 to Safaricom once a callback is received, even for failed payments, and make the handler idempotent so retries do not create duplicates. The MERN backend does both.
- **Cache the access token.** Daraja tokens are valid for one hour. The MERN backend reuses its token. The Django implementation fetches a new one on every request, which adds latency and counts against rate limits.
- **Protect the callback endpoint.** Daraja does not sign callbacks. Use an unguessable callback path, restrict access to Safaricom's IP ranges, and confirm results with the STK Query API before fulfilling orders.
- **Protect the transactions endpoint.** The MERN `GET /api/transactions` endpoint is public. Put it behind authentication, and set `CLIENT_ORIGIN` so only your site can call the API from a browser.
- **Rate-limit.** Both implementations validate the phone number and amount, but neither rate-limits the STK Push endpoint, which leaves it open to prompt spam.
- **Fix the timezone.** The Django implementation generates the timestamp from the server's local time. Generate it in `Africa/Nairobi` explicitly, as the MERN backend does.
- **Harden the Django settings.** Set `DEBUG=False`, configure `ALLOWED_HOSTS`, load `SECRET_KEY` from the environment and move from SQLite to PostgreSQL.
- **Remove committed artifacts.** The Django `venv/` directory and `db.sqlite3` are tracked in the repository and should be removed and added to `.gitignore`.

---

## References

- [Safaricom Daraja developer portal](https://developer.safaricom.co.ke/)
- [Daraja API catalogue and documentation](https://developer.safaricom.co.ke/APIs)

