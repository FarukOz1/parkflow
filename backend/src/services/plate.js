// Turkish plate validation, mirrored from vision/plate_reader.py so the backend
// never stores a plate that is not in the normalised "34 ABC 123" form.
const TR_PLATE = /^(0[1-9]|[1-7][0-9]|8[01])([A-Z]{1,3})(\d{2,4})$/;
const TO_DIGIT = { O: '0', I: '1', S: '5', B: '8', Z: '2' };

export function normalizePlate(raw) {
  if (typeof raw !== 'string') return null;
  let text = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const head = [...text.slice(0, 2)].map((c) => TO_DIGIT[c] ?? c).join('');
  text = head + text.slice(2);
  const m = TR_PLATE.exec(text);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : null;
}
