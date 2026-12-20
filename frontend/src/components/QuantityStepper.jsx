const QuantityStepper = ({ value, max, onChange, label = 'Quantity', disabled = false }) => (
  <div className="qty-stepper" role="group" aria-label={label}>
    <button type="button" onClick={() => onChange(value - 1)} disabled={disabled || value <= 1} aria-label="Decrease quantity">−</button>
    <output aria-live="polite">{value}</output>
    <button type="button" onClick={() => onChange(value + 1)} disabled={disabled || value >= max} aria-label="Increase quantity">+</button>
  </div>
);

export default QuantityStepper;
