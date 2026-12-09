const mongoose = require('mongoose');

// One document per STK push. Field names match the ones Daraja uses.
const PaymentSchema = new mongoose.Schema(
  {
    MerchantRequestID: String,
    CheckoutRequestID: { type: String, required: true, unique: true },
    PhoneNumber: String,
    Amount: Number,

    // pending -> success | cancelled | insufficient_funds | wrong_pin | timeout | failed
    Status: { type: String, default: 'pending' },
    ResultCode: Number,
    ResultDesc: String,

    // Only filled in by a successful callback
    MpesaReceiptNumber: String,
    TransactionDate: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Payment', PaymentSchema);
