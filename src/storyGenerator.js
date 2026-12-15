// Generates a 1080x1920 Instagram Story image card for a resident's house.

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawDimagBaziLogo(ctx, centerX, centerY) {
  ctx.save();
  ctx.textBaseline = 'middle';
  const font = 'italic 900 84px "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
  ctx.font = font;

  const dimagText = 'Dimag';
  const aziText = 'azi';
  const dimagW = ctx.measureText(dimagText).width;
  const bWidth = 54;
  const aziW = ctx.measureText(aziText).width;
  const totalW = dimagW + 6 + bWidth + aziW;
  const startX = centerX - totalW / 2;

  // "Dimag" white italic
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.fillText(dimagText, startX, centerY);

  // Stylized italic yellow "B" with hidden "?" cutout inside
  const bx = startX + dimagW + 6;
  const by = centerY - 34;
  ctx.save();
  ctx.translate(bx, by);
  ctx.scale(1.62, 1.9);

  ctx.fillStyle = '#FFD400';
  ctx.beginPath();
  ctx.moveTo(6, 2);
  ctx.lineTo(20.5, 2);
  ctx.bezierCurveTo(25.3, 2, 28.2, 4.4, 27.6, 8.3);
  ctx.bezierCurveTo(27.2, 11.0, 25.6, 12.8, 23.3, 13.6);
  ctx.bezierCurveTo(25.8, 14.4, 27.2, 16.5, 26.7, 19.6);
  ctx.bezierCurveTo(26.0, 24.3, 22.2, 27.0, 16.4, 27.0);
  ctx.lineTo(2.0, 27.0);
  ctx.closePath();
  ctx.fill();

  // Hidden '?' inside the B
  ctx.fillStyle = '#0A0A0E';
  ctx.beginPath();
  ctx.moveTo(14.2, 10.6);
  ctx.bezierCurveTo(14.4, 8.4, 16.2, 6.9, 18.6, 6.9);
  ctx.bezierCurveTo(21.0, 6.9, 22.5, 8.2, 22.2, 10.2);
  ctx.bezierCurveTo(22.0, 11.6, 21.0, 12.4, 19.7, 13.1);
  ctx.bezierCurveTo(18.8, 13.6, 18.3, 14.1, 18.1, 15.1);
  ctx.lineTo(15.6, 15.1);
  ctx.bezierCurveTo(15.7, 13.5, 16.5, 12.6, 17.7, 11.9);
  ctx.bezierCurveTo(18.6, 11.4, 19.1, 10.9, 19.2, 10.2);
  ctx.bezierCurveTo(19.3, 9.4, 18.8, 8.9, 18.0, 8.9);
  ctx.bezierCurveTo(17.1, 8.9, 16.5, 9.5, 16.4, 10.6);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.rect(14.8, 16.9, 2.7, 2.7);
  ctx.fill();

  ctx.restore();

  // "azi" yellow italic
  ctx.fillStyle = '#FFD400';
  ctx.fillText(aziText, bx + bWidth - 2, centerY);
  ctx.restore();
}

export async function generateStoryCardDataUrl(house, capture3DSnapshot) {
  const W = 1080;
  const H = 1920;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Rich black gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#09090D');
  bg.addColorStop(0.55, '#11131B');
  bg.addColorStop(1, '#09090D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative yellow glow behind center card
  const glow = ctx.createRadialGradient(W / 2, 820, 60, W / 2, 820, 560);
  glow.addColorStop(0, 'rgba(255, 212, 0, 0.22)');
  glow.addColorStop(1, 'rgba(255, 212, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 240, W, 1160);

  // Top Logo: DimagBazi
  drawDimagBaziLogo(ctx, W / 2, 148);

  // BAZI NAGAR badge under logo
  roundRectPath(ctx, W / 2 - 150, 214, 300, 54, 27);
  ctx.fillStyle = 'rgba(255, 212, 0, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 212, 0, 0.6)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#FFD400';
  ctx.font = '900 28px "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BAZI NAGAR', W / 2, 242);

  // Center 3D House Snapshot
  const snapCanvas = capture3DSnapshot();
  const frameX = 80;
  const frameY = 315;
  const frameW = 920;
  const frameH = 920;

  ctx.save();
  roundRectPath(ctx, frameX, frameY, frameW, frameH, 42);
  ctx.clip();

  if (snapCanvas) {
    // Cover-crop the WebGL canvas into 920x920
    const sw = snapCanvas.width;
    const sh = snapCanvas.height;
    const targetRatio = frameW / frameH;
    const srcRatio = sw / sh;
    let sx = 0, sy = 0, sWidth = sw, sHeight = sh;
    if (srcRatio > targetRatio) {
      sWidth = sh * targetRatio;
      sx = (sw - sWidth) / 2;
    } else {
      sHeight = sw / targetRatio;
      sy = Math.max(0, Math.min(sh - sHeight, Math.round((sh - sHeight) * 0.16)));
    }
    ctx.drawImage(snapCanvas, sx, sy, sWidth, sHeight, frameX, frameY, frameW, frameH);
  } else {
    ctx.fillStyle = '#1d283a';
    ctx.fillRect(frameX, frameY, frameW, frameH);
  }

  // Bottom vignette inside snapshot with username overlay
  const vig = ctx.createLinearGradient(0, frameY + frameH - 220, 0, frameY + frameH);
  vig.addColorStop(0, 'rgba(9, 9, 13, 0)');
  vig.addColorStop(1, 'rgba(9, 9, 13, 0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(frameX, frameY + frameH - 220, frameW, 220);

  ctx.fillStyle = '#FFD400';
  ctx.font = '900 48px "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`@${house.username}`, W / 2, frameY + frameH - 36);
  ctx.restore();

  // Yellow border around snapshot card
  roundRectPath(ctx, frameX, frameY, frameW, frameH, 42);
  ctx.strokeStyle = '#FFD400';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Headline: "Mera ghar Bazi Nagar me hai!"
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 62px "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Mera ghar Bazi Nagar', W / 2, 1348);
  ctx.fillStyle = '#FFD400';
  ctx.fillText('me hai!', W / 2, 1424);

  // Details Card Row
  roundRectPath(ctx, 110, 1495, 860, 145, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`House No. ${house.plot}  •  ${house.tierLabel}`, W / 2, 1546);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '700 30px "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
  ctx.fillText(house.neighbourhoodName, W / 2, 1598);

  // Bottom @dimagbazi_ pill
  roundRectPath(ctx, W / 2 - 210, 1715, 420, 86, 43);
  ctx.fillStyle = '#FFD400';
  ctx.fill();

  ctx.fillStyle = '#0A0A0E';
  ctx.font = '900 40px "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
  ctx.fillText('@dimagbazi_', W / 2, 1759);

  return canvas.toDataURL('image/png');
}
