// The sign-in page, in the app's language: the one chosen in Settings, or the device's.
import { LANGUAGES } from './text.js';
import { around, deviceLanguage, language, setLanguage, t } from './words.js';

let chosen = '';
try { chosen = JSON.parse(localStorage.getItem('tsuyaku.settings'))?.ui ?? ''; } catch { /* a private window: the device's */ }
setLanguage(chosen || deviceLanguage());
document.documentElement.lang = LANGUAGES[language()].tag;
document.title = t('signInTitle');
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
const command = document.createElement('b');
command.textContent = 'npx wrangler secret put APP_PASSWORD';
document.getElementById('unset').replaceChildren(...around('noPassword', 'command', command));
