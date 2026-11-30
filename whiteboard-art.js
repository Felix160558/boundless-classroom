import {BOARD_FIGURE_WIDTH, BOARD_FIGURE_HEIGHT} from './board-visual.js?v=graphic-board-75';

const palette = {ink:'#354841', teal:'#2d756b', blue:'#456989', gold:'#95682f'};

function drawArrow(ctx, x1, y1, x2, y2) {
  const direction = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.min(15, Math.hypot(x2 - x1, y2 - y1) * .45);
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.moveTo(x2 - head * Math.cos(direction - .52), y2 - head * Math.sin(direction - .52));
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(direction + .52), y2 - head * Math.sin(direction + .52));
}

export function drawBoardVisual(ctx, visual, left, top, width, height) {
  ctx.save();
  ctx.fillStyle = '#dfe5dc';
  ctx.fillRect(left, top, width, height);
  ctx.strokeStyle = '#b8c4b8';
  ctx.lineWidth = 1;
  ctx.strokeRect(left + .5, top + .5, width - 1, height - 1);
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  const scale = Math.min((width - 40) / BOARD_FIGURE_WIDTH, (height - 24) / BOARD_FIGURE_HEIGHT);
  ctx.translate(left + (width - BOARD_FIGURE_WIDTH * scale) / 2, top + (height - BOARD_FIGURE_HEIGHT * scale) / 2);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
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
  ctx.restore();
}
