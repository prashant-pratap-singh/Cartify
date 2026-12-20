// Shipping address rules shared by checkout and the address book. They mirror
// backend/utils/address.js so most mistakes are caught before submitting.

export const EMPTY_ADDRESS = {
  fullName: '',
  phone: '',
  street: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'India',
};

export function validateAddress(a) {
  const errors = {};
  const t = (k) => (a[k] || '').trim();
  if (t('fullName').length < 2) errors.fullName = 'Enter the recipient’s full name';
  if (!/^\+?[0-9][0-9\s-]{8,16}[0-9]$/.test(t('phone'))) errors.phone = 'Enter a valid phone number';
  if (!t('street')) errors.street = 'Enter the street address';
  if (!t('city')) errors.city = 'Enter the city';
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$/.test(t('postalCode'))) errors.postalCode = 'Enter a valid postal code';
  if (!t('country')) errors.country = 'Enter the country';
  return errors;
}

export const formatAddress = (a) =>
  [a.street, a.city, [a.state, a.postalCode].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ');
