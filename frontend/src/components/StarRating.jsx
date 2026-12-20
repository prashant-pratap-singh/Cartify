import { StarIcon } from './Icons';

export const StarRating = ({ value = 0, count, size = 16 }) => {
  const rounded = Math.round(value);
  return (
    <span className="stars" aria-label={`Rated ${value} out of 5${count !== undefined ? ` from ${count} reviews` : ''}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} filled={n <= rounded} width={size} height={size} />
      ))}
      {count !== undefined && <span className="stars-count">({count})</span>}
    </span>
  );
};

export const StarInput = ({ value, onChange, id }) => (
  <div className="star-input" role="radiogroup" aria-labelledby={id}>
    {[1, 2, 3, 4, 5].map((n) => (
      <button
        key={n}
        type="button"
        role="radio"
        aria-checked={value === n}
        aria-label={`${n} star${n > 1 ? 's' : ''}`}
        className={n <= value ? 'on' : ''}
        onClick={() => onChange(n)}
      >
        <StarIcon filled={n <= value} width={24} height={24} />
      </button>
    ))}
  </div>
);
