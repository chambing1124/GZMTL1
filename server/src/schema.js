export const str = { type: 'string' };
export const num = { type: 'number' };
export const text = { ...str, minLength: 1 };
export const obj = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
export const arr = (items) => ({ type: 'array', items });
export const choice = (...values) => ({ type: 'string', enum: values });
export const key = { ...str, pattern: '^[A-Z0-9_-]+$' };
export const id = { ...str, pattern: '^[A-Za-z0-9_-]+$' };
export const checkinId = { ...str, pattern: '^c_[0-9a-f-]{36}$' };
export const visitorId = { ...str, pattern: '^v_[0-9a-f-]{36}$' };
export const ref = { ...str, pattern: '^[A-Za-z0-9]{1,3}$' };
export const l10n = obj({ zh: str, en: str });
export const price = obj({ amount: { ...num, minimum: 0 }, currency: { ...str, pattern: '^[A-Z]{3}$' } });
export const status = choice('live', 'placeholder', 'hidden');
export const link = {
  anyOf: [{ ...str, maxLength: 2048, pattern: '^[Hh][Tt][Tt][Pp][Ss]?://' }, { type: 'null' }],
};
export const images = arr(text);
export function httpUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || /[\s\\\p{Cc}]/u.test(value)) return false;
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
export function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}
