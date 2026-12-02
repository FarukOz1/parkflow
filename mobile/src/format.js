export const formatDuration = (minutes) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
};

export const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const formatMoney = (value, currency = 'TRY') =>
  `${currency === 'TRY' ? '₺' : ''}${Number(value).toFixed(2)}`;
