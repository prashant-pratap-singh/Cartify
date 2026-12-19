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

connectDB().then(() => {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
});
