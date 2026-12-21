import { useEffect, useState } from 'react';
import { SearchIcon } from './Icons';

/**
 * Search box that reports its value after the user pauses typing (or on
 * Enter), so tables don't refetch on every keystroke.
 */
const SearchInput = ({ id, label, value, onSearch, placeholder, delay = 350 }) => {
  const [draft, setDraft] = useState({ source: value, text: value });
  // Follow outside changes (e.g. "Clear filters") without an effect.
  const text = draft.source === value ? draft.text : value;

  useEffect(() => {
    if (text === value) return undefined;
    const t = setTimeout(() => onSearch(text.trim()), delay);
    return () => clearTimeout(t);
  }, [text, value, onSearch, delay]);

  return (
    <div className="field grow">
      <label htmlFor={id}>{label}</label>
      <div className="search-input">
        <SearchIcon width={16} height={16} aria-hidden="true" />
        <input
          id={id}
          type="search"
          className="input"
          value={text}
          placeholder={placeholder}
          onChange={(e) => setDraft({ source: value, text: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter') onSearch(text.trim()); }}
        />
      </div>
    </div>
  );
};

export default SearchInput;
