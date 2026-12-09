require('dotenv').config({ quiet: true });
const http = require('http');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const mpesaRoutes = require('./routes/mpesa');

// Stop early, with a clear message, if the .env file is incomplete
const required = [
  'MONGO_URI',
  'MPESA_BASE_URL',
  'MPESA_CONSUMER_KEY',
  'MPESA_CONSUMER_SECRET',
  'MPESA_SHORTCODE',
  'MPESA_PASSKEY',
  'MPESA_CALLBACK_URL',
];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`Missing in backend/.env: ${missing.join(', ')}`);
  console.error('Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = express();
const server = http.createServer(app);
const origin = process.env.CLIENT_ORIGIN || '*';

// Socket.IO pushes the payment result to the browser as soon as Safaricom calls back
const io = new Server(server, { cors: { origin } });
app.set('io', io);

io.on('connection', (socket) => {
  // Each browser joins a room named after its CheckoutRequestID
  socket.on('join_checkout', ({ checkoutRequestId } = {}) => {
    if (checkoutRequestId) socket.join(checkoutRequestId);
  });
});

app.use(cors({ origin }));
app.use(express.json());

app.get('/', (req, res) => res.send('M-Pesa API is running'));
app.use('/api', mpesaRoutes);

const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });
