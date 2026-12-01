<div align="center">

# M-Pesa Daraja Integration Guide

**A practical, end-to-end guide to accepting M-Pesa payments through Safaricom's Daraja API, with complete reference implementations in Node.js (MERN) and Python (Django).**

![Safaricom Daraja](https://img.shields.io/badge/Safaricom-Daraja%20API-4CAF50)
![M-Pesa Express](https://img.shields.io/badge/M--Pesa-Express%20(STK%20Push)-00A651)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%208-47A248?logo=mongodb&logoColor=white)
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
| Backend | Express 4, Mongoose 8, Axios | Django 4.2, Requests |
| Frontend | React 18, Vite, Tailwind CSS | Django templates, Bootstrap 5 |
| Storage | MongoDB | SQLite (Django ORM) |
| OAuth token | Fetched per request by an Express middleware | Fetched per request by a helper function |
| Status checking | Server-side polling of the STK Query API (12 attempts, 5s apart) | Client-side polling of the STK Query API through a Django view |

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

An Express API that exposes three endpoints, paired with a React single-page app.

- **Authentication middleware** fetches a Daraja access token and attaches it to the request before the STK Push and STK Query handlers run.
- **STK Push controller** validates the input, builds the password and returns the `CheckoutRequestID` to the client.
- **Callback controller** extracts `Amount`, `MpesaReceiptNumber` and `PhoneNumber` from the callback metadata and stores a completed transaction in MongoDB.
- **STK Query controller** polls Daraja on the server for up to one minute and returns `Success`, `Failure` or `Timeout` (HTTP 408).
- **React client** provides a payment form and a status view that celebrates a successful payment with a confetti animation.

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
- **Node.js 18+** and npm, and a **MongoDB** instance (local or Atlas), for the MERN implementation
- **Python 3.12** for the Django implementation
- A tunnelling tool such as **ngrok** or **Cloudflare Tunnel** to receive callbacks during development

### Clone the repository

```bash
git clone <repo-url> mpesa-daraja
cd mpesa-daraja
```

### Run the MERN implementation

```bash
# Terminal 1: API
cd "07. Compelete Code/JavaScript (MERN)/backend"
npm install
npm start                       # nodemon index.js

# Terminal 2: React client on http://localhost:5173
cd "07. Compelete Code/JavaScript (MERN)/mpesa_express"
npm install
npm run dev
```

> The client expects the API at `http://localhost:5000/api/v1/payment`. Set `PORT=5000` in the backend `.env`, because the server defaults to port `8000`.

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

BASE_URL=https://sandbox.safaricom.co.ke
CONSUMER_KEY=your_consumer_key
CONSUMER_SECRET=your_consumer_secret
SHORTCODE=174379
PASSKEY=your_passkey
CALLBACK_URL=https://<public-host>/api/v1/payment/callback
```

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
| `BASE_URL` / `MPESA_BASE_URL` | `https://sandbox.safaricom.co.ke` for testing, `https://api.safaricom.co.ke` for production |
| `CONSUMER_KEY`, `CONSUMER_SECRET` | From your app on the Daraja portal |
| `SHORTCODE` / `MPESA_SHORTCODE` | Your Paybill number. The sandbox uses `174379`. |
| `PASSKEY` / `MPESA_PASSKEY` | The Lipa Na M-Pesa Online passkey. The sandbox passkey is listed on the Daraja simulator. |
| `CALLBACK_URL` | A **public HTTPS** URL that Safaricom can reach. `localhost` will not work. |
| `MONGO_URI` | MongoDB connection string (MERN only). The server exits if it cannot connect. |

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

Base URL: `http://localhost:5000/api/v1/payment`

| Method | Path | Body | Description |
|---|---|---|---|
| `POST` | `/send-stk-push` | `{ phoneNumber, amount }` | Initiates an STK Push. `phoneNumber` must be in `2547XXXXXXXX` format. |
| `POST` | `/callback` | Daraja payload | Receives the payment result from Safaricom and stores successful transactions. |
| `POST` | `/stk-query` | `{ checkoutRequestID }` | Polls Daraja for up to 60 seconds and returns the final status. |

<details>
<summary><strong>Example: initiate a payment</strong></summary>

```bash
curl -X POST http://localhost:5000/api/v1/payment/send-stk-push \
  -H "Content-Type: application/json" \
  -d '{"phoneNumber":"254712345678","amount":1}'
```

```json
{
  "message": "STK push request sent successfully.",
  "checkoutRequestID": "ws_CO_011220261430053925",
  "merchantRequestID": "29115-34620561-1",
  "responseDescription": "Success. Request accepted for processing"
}
```

</details>

<details>
<summary><strong>Example: query a payment</strong></summary>

```bash
curl -X POST http://localhost:5000/api/v1/payment/stk-query \
  -H "Content-Type: application/json" \
  -d '{"checkoutRequestID":"ws_CO_011220261430053925"}'
```

```json
{
  "status": "Success",
  "message": "Payment successful",
  "data": {
    "ResponseCode": "0",
    "ResultCode": "0",
    "ResultDesc": "The service request is processed successfully."
  }
}
```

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

Both implementations store a `Transaction` record for each successful payment.

| Field | MERN (Mongoose) | Django (ORM) | Notes |
|---|---|---|---|
| Amount | `amount: Number` | `amount: DecimalField` | Must be greater than zero (MERN) |
| Checkout ID | `checkoutId: String` | `checkout_id: CharField` | Unique. The Daraja `CheckoutRequestID`. |
| Receipt | `mpesaCode: String` | `mpesa_code: CharField` | Unique. The M-Pesa receipt number. |
| Phone | `phoneNumber: String` | `phone_number: CharField` | MERN validates the `254XXXXXXXXX` format |
| Status | `Pending` · `Completed` · `Failed` | Free text (`Success`) | |
| Timestamps | `timestamp`, `createdAt`, `updatedAt` | `timestamp` | Set automatically |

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
| `Bad Request - Invalid Timestamp` or password errors | The passkey does not match the shortcode, or the server clock is not on East Africa Time (UTC+3). The timestamp is generated from the server's local time. |
| `Invalid PhoneNumber` | The number is not in `2547XXXXXXXX` or `2541XXXXXXXX` format. |
| The STK prompt arrives, but the result is never recorded | `CALLBACK_URL` is not publicly reachable, or the ngrok URL has changed. Use the status query as a fallback. |
| The React client cannot reach the API | The backend is running on port `8000` instead of `5000`. Set `PORT=5000`. |
| The MERN server exits on startup | `MONGO_URI` is missing or MongoDB is not running. |

---

## Production readiness

These implementations are built for learning. Address the following before handling real payments:

- **Store the `CheckoutRequestID` at initiation.** Create a `Pending` record when the STK Push is accepted, then update it from the callback. In the MERN backend the callback does not currently set `checkoutId`, which the schema requires, so successful payments fail to save.
- **Record failed payments too.** Both callbacks discard non-zero result codes. Persist them so customers and support staff can see what happened.
- **Always acknowledge callbacks.** Return HTTP 200 to Safaricom once a callback is received, even for failed payments, and make the handler idempotent so retries do not create duplicates.
- **Cache the access token.** Daraja tokens are valid for one hour. Fetching a new one on every request adds latency and counts against rate limits.
- **Protect the callback endpoint.** Daraja does not sign callbacks. Use an unguessable callback path, restrict access to Safaricom's IP ranges, and confirm results with the STK Query API before fulfilling orders.
- **Validate input and rate-limit.** Check phone number format and amount bounds, and rate-limit the STK Push endpoint to prevent prompt spam.
- **Fix the timezone.** Generate the timestamp in `Africa/Nairobi` explicitly rather than relying on the server's local time.
- **Avoid blocking requests.** The MERN STK Query handler holds the HTTP request open for up to 60 seconds. Prefer client-side polling or push updates through WebSockets.
- **Harden the Django settings.** Set `DEBUG=False`, configure `ALLOWED_HOSTS`, load `SECRET_KEY` from the environment and move from SQLite to PostgreSQL.
- **Remove committed artifacts.** The Django `venv/` directory and `db.sqlite3` are tracked in the repository and should be removed and added to `.gitignore`.

---

## References

- [Safaricom Daraja developer portal](https://developer.safaricom.co.ke/)
- [Daraja API catalogue and documentation](https://developer.safaricom.co.ke/APIs)

