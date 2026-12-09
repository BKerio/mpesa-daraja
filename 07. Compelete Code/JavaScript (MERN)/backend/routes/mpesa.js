const express = require('express');
const axios = require('axios');
const Payment = require('../models/Payment');

const router = express.Router();

const {
  MPESA_BASE_URL,
  MPESA_CONSUMER_KEY,
  MPESA_CONSUMER_SECRET,
  MPESA_SHORTCODE,
  MPESA_PASSKEY,
  MPESA_CALLBACK_URL,
  MPESA_TRANSACTIONTYPE = 'CustomerPayBillOnline',
  TILL_NO,
} = process.env;

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

// 0712345678, +254712345678 or 254712345678  ->  254712345678
const formatPhoneNumber = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.startsWith('0') ? `254${digits.slice(1)}` : digits;
};

// Daraja expects Kenya time (UTC+3) as YYYYMMDDHHmmss, whatever timezone the server is in
const getTimestamp = () =>
  new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);

// Password = Base64(Shortcode + Passkey + Timestamp)
const getPassword = (timestamp) =>
  Buffer.from(`${MPESA_SHORTCODE}${MPESA_PASSKEY}${timestamp}`).toString('base64');

// Callback dates look like 20261201143021 and are in Kenya time
const parseMpesaDate = (value) => {
  const s = String(value);
  return new Date(
    `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}+03:00`
  );
};

// Turn Daraja's ResultCode into a status the UI can show
const STATUS_BY_CODE = {
  0: 'success',
  1: 'insufficient_funds',
  1032: 'cancelled',
  1037: 'timeout',
  2001: 'wrong_pin',
};
const toStatus = (resultCode) => STATUS_BY_CODE[resultCode] || 'failed';

// What the browser receives, over Socket.IO and from /stkquery
const toClient = (payment) => ({
  checkoutRequestId: payment.CheckoutRequestID,
  status: payment.Status,
  resultCode: payment.ResultCode,
  resultDesc: payment.ResultDesc,
  amount: payment.Amount,
  receipt: payment.MpesaReceiptNumber,
  phone: payment.PhoneNumber,
});

// Daraja's own error message when it sends one
const errorDetails = (err) => err.response?.data?.errorMessage || err.message;

// Access tokens last one hour, so reuse one until a minute before it expires
let cachedToken = null;
let tokenExpiresAt = 0;

const getAccessToken = async () => {
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;

  const { data } = await axios.get(
    `${MPESA_BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
    { auth: { username: MPESA_CONSUMER_KEY, password: MPESA_CONSUMER_SECRET } }
  );

  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + (Number(data.expires_in) - 60) * 1000;
  return cachedToken;
};

/* -------------------------------------------------------------------------- */
/*  1. Send an STK push to the customer's phone                               */
/* -------------------------------------------------------------------------- */

router.post('/stkpush', async (req, res) => {
  const phone = formatPhoneNumber(req.body.phone);
  const amount = Number(req.body.amount);

  if (!/^254[17]\d{8}$/.test(phone)) {
    return res.status(400).json({ error: 'Enter a valid Safaricom number, e.g. 0712345678' });
  }
  if (!Number.isInteger(amount) || amount < 1 || amount > 250000) {
    return res.status(400).json({ error: 'Amount must be a whole number between 1 and 250,000' });
  }

  try {
    const token = await getAccessToken();
    const timestamp = getTimestamp();

    const { data } = await axios.post(
      `${MPESA_BASE_URL}/mpesa/stkpush/v1/processrequest`,
      {
        BusinessShortCode: MPESA_SHORTCODE,
        Password: getPassword(timestamp),
        Timestamp: timestamp,
        TransactionType: MPESA_TRANSACTIONTYPE,
        Amount: amount,
        PartyA: phone,
        PartyB: TILL_NO || MPESA_SHORTCODE,
        PhoneNumber: phone,
        CallBackURL: MPESA_CALLBACK_URL,
        AccountReference: 'Payment', // up to 12 characters, shown on the customer's prompt
        TransactionDesc: 'Payment',
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    // Save it as pending. The callback (or /stkquery) fills in the result later.
    await Payment.updateOne(
      { CheckoutRequestID: data.CheckoutRequestID },
      { MerchantRequestID: data.MerchantRequestID, PhoneNumber: phone, Amount: amount },
      { upsert: true }
    );

    // Includes CheckoutRequestID, which the client uses to follow the payment
    res.json(data);
  } catch (err) {
    console.error('STK push failed:', err.response?.data || err.message);
    res.status(500).json({ error: 'STK push failed', details: errorDetails(err) });
  }
});

/* -------------------------------------------------------------------------- */
/*  2. Safaricom posts the result of the payment here (MPESA_CALLBACK_URL)    */
/* -------------------------------------------------------------------------- */

router.post('/stkpush/callback', async (req, res) => {
  // Acknowledge straight away so Safaricom does not retry
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  const callback = req.body?.Body?.stkCallback;
  if (!callback) {
    console.warn('Ignored a callback without Body.stkCallback');
    return;
  }

  const { MerchantRequestID, CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = callback;
  console.log(`Callback for ${CheckoutRequestID}: ${ResultCode} ${ResultDesc}`);

  // [{ Name: 'Amount', Value: 1 }, ...]  ->  { Amount: 1, ... }
  const meta = Object.fromEntries(
    (CallbackMetadata?.Item || []).map((item) => [item.Name, item.Value])
  );

  const update = { MerchantRequestID, ResultCode, ResultDesc, Status: toStatus(ResultCode) };
  if (meta.Amount) update.Amount = meta.Amount;
  if (meta.MpesaReceiptNumber) update.MpesaReceiptNumber = meta.MpesaReceiptNumber;
  if (meta.TransactionDate) update.TransactionDate = parseMpesaDate(meta.TransactionDate);
  if (meta.PhoneNumber) update.PhoneNumber = String(meta.PhoneNumber);

  try {
    const payment = await Payment.findOneAndUpdate({ CheckoutRequestID }, update, {
      upsert: true,
      returnDocument: 'after',
    });

    // Tell the browser that is waiting on this payment
    req.app.get('io').to(CheckoutRequestID).emit('transaction_update', toClient(payment));
  } catch (err) {
    console.error('Could not save callback:', err.message);
  }
});

/* -------------------------------------------------------------------------- */
/*  3. Check a payment's status (backup for when no callback arrives)         */
/* -------------------------------------------------------------------------- */

router.post('/stkquery', async (req, res) => {
  const { checkoutRequestId } = req.body;
  if (!checkoutRequestId) {
    return res.status(400).json({ error: 'checkoutRequestId is required' });
  }

  try {
    // Already have the result from the callback? Return it.
    const saved = await Payment.findOne({ CheckoutRequestID: checkoutRequestId });
    if (saved && saved.Status !== 'pending') return res.json(toClient(saved));

    // Otherwise ask Safaricom
    const token = await getAccessToken();
    const timestamp = getTimestamp();

    const { data } = await axios.post(
      `${MPESA_BASE_URL}/mpesa/stkpushquery/v1/query`,
      {
        BusinessShortCode: MPESA_SHORTCODE,
        Password: getPassword(timestamp),
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const resultCode = Number(data.ResultCode);
    const result = { ResultCode: resultCode, ResultDesc: data.ResultDesc, Status: toStatus(resultCode) };
    await Payment.updateOne({ CheckoutRequestID: checkoutRequestId }, result);

    res.json({
      ...(saved && toClient(saved)), // amount and phone, when we have them
      checkoutRequestId,
      status: result.Status,
      resultCode,
      resultDesc: data.ResultDesc,
    });
  } catch (err) {
    // Safaricom answers with this error until the customer responds to the prompt
    if (err.response?.data?.errorCode === '500.001.1001') {
      return res.json({ checkoutRequestId, status: 'pending' });
    }
    console.error('STK query failed:', err.response?.data || err.message);
    res.status(500).json({ error: 'STK query failed', details: errorDetails(err) });
  }
});

/* -------------------------------------------------------------------------- */
/*  4. Latest payments, for the transactions page                             */
/* -------------------------------------------------------------------------- */

router.get('/transactions', async (req, res) => {
  try {
    const payments = await Payment.find().sort({ createdAt: -1 }).limit(50);
    res.json(payments);
  } catch (err) {
    console.error('Could not load transactions:', err.message);
    res.status(500).json({ error: 'Could not load transactions' });
  }
});

module.exports = router;
