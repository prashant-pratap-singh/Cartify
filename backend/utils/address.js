const v = require('./validate');

// One set of rules for shipping addresses, used by checkout and the
// address book alike.
function readAddress(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw v.bad('Shipping address is required');
  const phone = v.string(a.phone, 'Phone', { max: 20 });
  if (!/^\+?[0-9][0-9\s-]{8,16}[0-9]$/.test(phone)) throw v.bad('Enter a valid phone number');
  const postalCode = v.string(a.postalCode, 'Postal code', { max: 10 });
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$/.test(postalCode)) throw v.bad('Enter a valid postal code');
  return {
    fullName: v.string(a.fullName, 'Full name', { min: 2, max: 80 }),
    phone,
    street: v.string(a.street, 'Street address', { max: 200 }),
    city: v.string(a.city, 'City', { max: 80 }),
    state: v.string(a.state, 'State', { required: false, max: 80 }),
    postalCode,
    country: v.string(a.country, 'Country', { max: 60 }),
  };
}

module.exports = { readAddress };
