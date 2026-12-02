import {BOARD_FIGURE_WIDTH, BOARD_FIGURE_HEIGHT} from './board-visual.js?v=chemboard-library-103';

const palette = {ink:'#354841', teal:'#2d756b', blue:'#456989', gold:'#95682f'};
const bondInk = '#99abad';
const transferInk = '#b27a3f';
const transferDash = [5, 6];
const solidLine = [];
const atomStyles = {
  N: {radius:31, fill:'#456c8e', outline:'#345570', text:'#ffffff', size:29},
  O: {radius:31, fill:'#b35d53', outline:'#93473f', text:'#ffffff', size:29},
  H: {radius:19, fill:'#f0f4f3', outline:'#9caeb3', text:'#32454f', size:18},
  proton: {radius:20, fill:'#f3c784', outline:'#b17a3e', text:'#654015', size:18},
};
const protonLabels = {
  en: ['Proton donor', 'Proton acceptor', 'Proton transfer', 'Schematic', 'Acid → conjugate base', 'Base → conjugate acid'],
  zh: ['质子供体', '质子受体', '质子转移', '示意', '酸 → 共轭碱', '碱 → 共轭酸'],
};
const nitrogenHydrogens = [[97, 142], [145, 89], [145, 194]];

function drawArrow(ctx, x1, y1, x2, y2) {
  const direction = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.min(15, Math.hypot(x2 - x1, y2 - y1) * .45);
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.moveTo(x2 - head * Math.cos(direction - .52), y2 - head * Math.sin(direction - .52));
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(direction + .52), y2 - head * Math.sin(direction + .52));
}

function drawLine(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawAtom(ctx, x, y, symbol, style = atomStyles[symbol]) {
  ctx.beginPath();
  ctx.arc(x, y, style.radius, 0, Math.PI * 2);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.strokeStyle = style.outline;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.font = `700 ${style.size}px Arial, sans-serif`;
  ctx.fillStyle = style.text;
  ctx.fillText(symbol, x, y + 1);
}

function drawProtonTransfer(ctx, language, progress) {
  const labels = protonLabels[language] || protonLabels.en;
  const normalized = Math.max(0, Math.min(1, (progress - .12) / .74));
  const transfer = normalized * normalized * (3 - 2 * normalized);
  const donorX = 160, acceptorX = 480, centerY = 142;
  const movingX = 223 + 200 * transfer;
  const movingY = centerY - 27 * transfer - 42 * Math.sin(Math.PI * transfer);

  ctx.strokeStyle = bondInk;
  ctx.lineWidth = 6;
  for (const [x, y] of nitrogenHydrogens) drawLine(ctx, donorX, centerY, x, y);
  drawLine(ctx, acceptorX, centerY, 526, 191);

  ctx.strokeStyle = transferInk;
  if (transfer === 0) drawLine(ctx, donorX, centerY, movingX, movingY);
  else if (transfer === 1) drawLine(ctx, acceptorX, centerY, movingX, movingY);
  else {
    ctx.lineWidth = 2.5;
    ctx.setLineDash(transferDash);
    // Follow the same hydrogen throughout with guides for the breaking/forming bonds.
    ctx.globalAlpha = .2 + .52 * (1 - transfer);
    drawLine(ctx, donorX, centerY, movingX, movingY);
    ctx.globalAlpha = .2 + .52 * transfer;
    drawLine(ctx, acceptorX, centerY, movingX, movingY);
    ctx.globalAlpha = 1;
    ctx.setLineDash(solidLine);
  }

  ctx.strokeStyle = transferInk;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  drawArrow(ctx, 280, 159, 360, 159);
  ctx.stroke();
  ctx.fillStyle = '#6c4c28';
  ctx.font = '600 20px Arial, sans-serif';
  ctx.fillText(labels[2], 320, 184);
  ctx.fillStyle = '#667472';
  ctx.font = '16px Arial, sans-serif';
  ctx.fillText(labels[3], 320, 208);

  drawAtom(ctx, donorX, centerY, 'N');
  drawAtom(ctx, acceptorX, centerY, 'O');
  for (const [x, y] of nitrogenHydrogens) drawAtom(ctx, x, y, 'H');
  drawAtom(ctx, 526, 191, 'H');
  drawAtom(ctx, movingX, movingY, 'H', atomStyles.proton);

  const showFormula = transfer === 0 || transfer === 1;
  ctx.font = showFormula ? '700 36px Arial, sans-serif' : '600 22px Arial, sans-serif';
  ctx.fillStyle = '#304e67';
  ctx.fillText(showFormula ? (transfer === 0 ? 'NH₄⁺' : 'NH₃') : labels[0], donorX, 39);
  ctx.fillStyle = '#8b473f';
  ctx.fillText(showFormula ? (transfer === 0 ? 'OH⁻' : 'H₂O') : labels[1], acceptorX, 39);

  ctx.lineWidth = 1;
  ctx.strokeStyle = '#bac4bb';
  drawLine(ctx, 34, 231, 606, 231);
  ctx.font = '700 31px Arial, sans-serif';
  ctx.fillStyle = '#304e67';
  ctx.fillText('NH₄⁺ → NH₃', donorX, 263);
  ctx.fillStyle = '#8b473f';
  ctx.fillText('OH⁻ → H₂O', acceptorX, 263);
  ctx.font = '18px Arial, sans-serif';
  ctx.fillStyle = '#4c5c58';
  ctx.fillText(labels[4], donorX, 293);
  ctx.fillText(labels[5], acceptorX, 293);
}

function wrapFigureText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const char of text) {
    if (ctx.measureText(line + char).width <= maxWidth) {
      line += char;
      continue;
    }
    const gap = line.lastIndexOf(' ');
    if (gap > line.length / 2) {
      lines.push(line.slice(0, gap));
      line = line.slice(gap + 1) + char;
    } else {
      lines.push(line.trimEnd());
      line = char.trimStart();
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

function drawMapNode(ctx, text, x, y, width, height, center = false) {
  ctx.fillStyle = center ? '#dce7e0' : '#f5f6ef';
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = center ? '#a1b8ac' : '#bac5b8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, width, height);
  const widestLine = width - 26;
  ctx.font = center ? '700 31px Arial, sans-serif' : '600 25px Arial, sans-serif';
  let lines = wrapFigureText(ctx, text, widestLine);
  let lineHeight = center ? 34 : 28;
  if (lines.length > 3) {
    ctx.font = '600 21px Arial, sans-serif';
    lines = wrapFigureText(ctx, text, widestLine);
    lineHeight = Math.min(23, (height - 24) / Math.max(1, lines.length - 1));
  }
  ctx.fillStyle = '#30433c';
  const firstY = y + height / 2 - (lines.length - 1) * lineHeight / 2;
  lines.forEach((line, index) => ctx.fillText(line, x + width / 2, firstY + index * lineHeight));
}

function drawConceptMap(ctx, visual) {
  const labels = visual.labels;
  const gap = 18;
  const nodeWidth = Math.min(402, (574 - (labels.length - 1) * gap) / labels.length);
  const firstX = (640 - nodeWidth * labels.length - gap * (labels.length - 1)) / 2;
  const firstCenter = firstX + nodeWidth / 2;
  ctx.strokeStyle = '#789488';
  ctx.lineWidth = 2.5;
  drawLine(ctx, 320, 109, 320, 151);
  if (labels.length > 1) drawLine(ctx, firstCenter, 151, 640 - firstCenter, 151);
  for (let index = 0; index < labels.length; index++) {
    const branchX = firstCenter + index * (nodeWidth + gap);
    drawLine(ctx, branchX, 151, branchX, 185);
  }
  labels.forEach((label, index) => {
    const x = firstX + index * (nodeWidth + gap);
    drawMapNode(ctx, label, x, 185, nodeWidth, 107);
  });
  drawMapNode(ctx, visual.center, 120, 25, 400, 84, true);
}

function drawMarks(ctx, visual) {
  ctx.font = '600 24px Arial, sans-serif';
  for (const mark of visual.marks) {
    const [kind, x, y, a, b] = mark;
    const color = palette[mark.at(-1)];
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = kind === 'line' ? 2.5 : 4;
    ctx.beginPath();
    switch (kind) {
      case 'box':
        ctx.fillStyle = color + '22';
        ctx.rect(x, y, a, b);
        ctx.fill();
        break;
      case 'dot':
        ctx.arc(x, y, a, 0, Math.PI * 2);
        ctx.fill();
        continue;
      case 'path':
        ctx.moveTo(...x[0]);
        for (const point of x.slice(1)) ctx.lineTo(...point);
        break;
      case 'line':
        ctx.moveTo(x, y);
        ctx.lineTo(a, b);
        break;
      case 'arrow':
        drawArrow(ctx, x, y, a, b);
        break;
      case 'label': {
        const textX = Math.max(24, Math.min(BOARD_FIGURE_WIDTH - 24, x));
        ctx.fillText(a, textX, y, Math.min(280, 2 * Math.min(textX, BOARD_FIGURE_WIDTH - textX)));
        continue;
      }
    }
    ctx.stroke();
  }
}

export function drawBoardVisual(ctx, visual, left, top, width, height, progress = 1) {
  ctx.save();
  ctx.fillStyle = visual.kind ? '#eef1e9' : '#dfe5dc';
  ctx.fillRect(left, top, width, height);
  ctx.strokeStyle = '#b8c4b8';
  ctx.lineWidth = 1;
  ctx.strokeRect(left + .5, top + .5, width - 1, height - 1);
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  const scale = Math.min((width - 24) / BOARD_FIGURE_WIDTH, (height - 20) / BOARD_FIGURE_HEIGHT);
  ctx.translate(left + (width - BOARD_FIGURE_WIDTH * scale) / 2, top + (height - BOARD_FIGURE_HEIGHT * scale) / 2);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (visual.kind === 'proton-transfer') drawProtonTransfer(ctx, visual.language, progress);
  else if (visual.kind === 'concept-map') drawConceptMap(ctx, visual);
  else drawMarks(ctx, visual);
  ctx.restore();
}
