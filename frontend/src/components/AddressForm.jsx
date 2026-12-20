// Shipping address fields. Validation lives in utils/address.js.

const FIELDS = [
  ['fullName', 'Full name', { autoComplete: 'name', maxLength: 80 }],
  ['phone', 'Phone', { autoComplete: 'tel', inputMode: 'tel', maxLength: 20 }],
  ['street', 'Street address', { autoComplete: 'street-address', maxLength: 200, wide: true }],
  ['city', 'City', { autoComplete: 'address-level2', maxLength: 80 }],
  ['state', 'State (optional)', { autoComplete: 'address-level1', maxLength: 80 }],
  ['postalCode', 'PIN / postal code', { autoComplete: 'postal-code', maxLength: 10 }],
  ['country', 'Country', { autoComplete: 'country-name', maxLength: 60 }],
];

const AddressForm = ({ value, onChange, errors = {}, idPrefix = 'addr' }) => (
  <div className="form-grid">
    {FIELDS.map(([name, label, { wide, ...props }]) => {
      const id = `${idPrefix}-${name}`;
      const error = errors[name];
      return (
        <div key={name} className={`field${wide ? " span-2" : ""}`}>
          <label htmlFor={id}>{label}</label>
          <input
            id={id}
            className="input"
            value={value[name] || ''}
            onChange={(e) => onChange({ ...value, [name]: e.target.value })}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            {...props}
          />
          {error && <span id={`${id}-error`} className="error">{error}</span>}
        </div>
      );
    })}
  </div>
);

export default AddressForm;
