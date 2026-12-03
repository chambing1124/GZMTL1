import { readFileSync } from 'node:fs';
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const template = (name) => readFileSync(new URL('./views/' + name + '.html', import.meta.url), 'utf8');
export const render = (html, values) =>
  html.replace(/{{(\w+)}}/g, (_, key) => String(values[key]).replace(/[&<>"']/g, (c) => escapes[c]));
