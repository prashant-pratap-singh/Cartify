const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { allowedOrigins, isProduction } = require('./config/env');
const { apiLimiter } = require('./middleware/rateLimiters');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');

const app = express();

// Behind a reverse proxy (Render, Railway, Nginx...) the client IP comes from
// X-Forwarded-For; rate limiting needs this to see real client addresses.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // Razorpay Checkout is loaded from its CDN and opens in an iframe.
        scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
        frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
        connectSrc: ["'self'", 'https://*.razorpay.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

const origins = allowedOrigins();
app.use(
  cors({
    origin(origin, cb) {
      // Same-origin and non-browser requests have no Origin header.
      if (!origin || origins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
  })
);

// Keep the raw bytes: the Razorpay webhook signature is computed over them.
app.use(
  express.json({
    limit: '100kb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

// Express 5 leaves req.body undefined when no parser ran (e.g. empty POST).
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api', apiLimiter);
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/products', require('./routes/productRoutes'));
app.use('/api/orders', require('./routes/orderRoutes'));
app.use('/api/payment', require('./routes/paymentRoutes'));
app.use('/api/analytics', require('./routes/analyticsRoutes'));
app.use('/api/wishlist', require('./routes/wishlistRoutes'));

// Unknown API routes get a JSON 404 instead of falling through to the SPA.
app.use('/api', notFound);

const buildDir = path.join(__dirname, '../frontend/build');
if (isProduction() && fs.existsSync(buildDir)) {
  app.use(express.static(buildDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(buildDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.send('Cartify API is running in Development mode...');
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
