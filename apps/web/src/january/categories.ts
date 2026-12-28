import { categories, usFees } from '@pennytold/fees';

const LEAVE = new Set([
  'Gift Cards',
  'Merchant Fulfilled Services',
  'Merchant Fulfilled Services3',
  'Amazon Device Accessories',
]);
export const CATEGORIES = categories(usFees, '2027-01-20')
  .filter((c) => !LEAVE.has(c))
  .sort((a, b) => a.localeCompare(b));
