const dotenv = require('dotenv');

dotenv.config({ quiet: true });

const { validateEnv } = require('./config/env');

let warnings;
try {
  warnings = validateEnv();
} catch (err) {
  console.error(`Configuration error: ${err.message}`);
  process.exit(1);
}
warnings.forEach((w) => console.warn(`[config] ${w}`));

const connectDB = require('./config/db');
const app = require('./app');

const PORT = process.env.PORT || 5000;

const { expirePendingOrders } = require('./services/orderService');
const { EXPIRY_SWEEP_INTERVAL_MS } = require('./config/commerce');

async function sweepExpiredOrders() {
  try {
    const { expired, recovered } = await expirePendingOrders();
    if (expired || recovered) console.log(`[orders] expired ${expired}, recovered ${recovered} paid`);
  } catch (err) {
    console.error(`[orders] expiry sweep failed: ${err.message}`);
  }
}

connectDB().then(() => {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  // Release stock held by unpaid orders.
  sweepExpiredOrders();
  setInterval(sweepExpiredOrders, EXPIRY_SWEEP_INTERVAL_MS).unref();
});
