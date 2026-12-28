/** @param {string} name */
export const levelName = (name) => (name || '').replace(/^Floor /, 'Kat ');
/** @param {string} name */
export const bandName = (name) =>
  (name || '')
    .replace(/^Full day$/i, 'Tam gün')
    .replace(/^up to (.+) h$/i, 'İlk $1 saat')
    .replace(/ h$/, ' saat');
/** @param {number} minutes */
export const formatDuration = (minutes) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} sa ${m} dk` : `${m} dk`;
};

/** @param {string|number} iso */
export const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** @param {number} value */
export const formatMoney = (value, currency = 'TRY') =>
  `${currency === 'TRY' ? '₺' : ''}${Number(value).toFixed(2)}`;
