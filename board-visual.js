// A whiteboard illustration is bounded drawing data, never HTML or a URL.
export const BOARD_FIGURE_WIDTH = 640;
export const BOARD_FIGURE_HEIGHT = 320;
const boardInks = new Set(['ink', 'teal', 'blue', 'gold']);
const boardFigureText = (value, max) => {
  if (typeof value !== 'string' || /[<>\\`\u0000-\u001f\u007f]/u.test(value)) return null;
  const text = value.trim().replace(/\s+/gu, ' ');
  return text && [...text].length <= max ? text : null;
};
const boardCoordinate = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
const boardPoint = (x, y) => boardCoordinate(x, BOARD_FIGURE_WIDTH) && boardCoordinate(y, BOARD_FIGURE_HEIGHT);

function validBoardMark(mark) {
  if (!Array.isArray(mark) || !boardInks.has(mark.at(-1))) return false;
  const [kind, x, y, a, b] = mark;
  switch (kind) {
    case 'line':
    case 'arrow':
      return mark.length === 6 && boardPoint(x, y) && boardPoint(a, b) && (x !== a || y !== b);
    case 'box':
      return mark.length === 6 && boardPoint(x, y) && Number.isFinite(a) && a >= 8 &&
        Number.isFinite(b) && b >= 8 && boardPoint(x + a, y + b);
    case 'dot':
      return mark.length === 5 && boardPoint(x, y) && Number.isFinite(a) && a >= 3 && a <= 90 &&
        boardPoint(x - a, y - a) && boardPoint(x + a, y + a);
    case 'path':
      return mark.length === 3 && Array.isArray(x) && x.length >= 2 && x.length <= 20 &&
        Array.from(x).every(point => Array.isArray(point) && point.length === 2 && boardPoint(...point));
    case 'label':
      return mark.length === 5 && boardPoint(x, y) && !!boardFigureText(a, 36);
    default:
      return false;
  }
}

export function normalizeBoardVisual(value) {
  const alt = boardFigureText(value?.alt, 140);
  if (!alt) return null;

  if (value.kind === 'proton-transfer') {
    const {language} = value;
    return language === 'en' || language === 'zh' ? {kind:'proton-transfer',language,alt} : null;
  }
  if (value.kind === 'concept-map') {
    const center = boardFigureText(value.center, 24);
    if (!center || !Array.isArray(value.labels) || value.labels.length < 1 || value.labels.length > 3) return null;
    const labels = Array.from(value.labels, label => boardFigureText(label, 36));
    return labels.every(Boolean) ? {kind:'concept-map',alt,center,labels} : null;
  }
  if (value.kind !== undefined) return null;

  const marks = value?.marks;
  if (!Array.isArray(marks) || marks.length < 1 || marks.length > 24 ||
      !Array.from(marks).every(validBoardMark) || marks.every(mark => mark[0] === 'label')) return null;
  return {alt, marks};
}
