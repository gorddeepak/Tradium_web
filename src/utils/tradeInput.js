// Validate the complete entry. Stripping characters can turn "1.5" into 15.
export const MAX_QUANTITY = 2147483647; // PostgreSQL integer limit

export function parseQuantity(text) {
  const value = Number(text);
  return /^\d+$/.test(text) && value > 0 && value <= MAX_QUANTITY ? value : null;
}

// Empty optional exit prices mean no exit. Invalid prices must block review.
export function parsePrice(text) {
  if (text === "") return 0;
  const value = Number(text);
  return /^(?:\d+\.?\d{0,4}|\.\d{1,4})$/.test(text) && value < 1e16 ? value : NaN;
}
