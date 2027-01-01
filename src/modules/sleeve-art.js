// Shared canvas renderer for a game and a preview. The caller owns the blob URL.
'use strict';
(() => {
  const U = globalThis.MTG;
  const TINT = { W: '#f0dfae', U: '#3d8fe6', B: '#8f5fc0', R: '#e5513a', G: '#38b25d', C: '#b5b0a6' };
  // The metal of each design, for the hairlines around the medallion.
  const METAL = { obsidian: '#c9a45c', astral: '#c9d2de', ember: '#c98a58', briar: '#efc679', cinder: '#ffae57', tide: '#cee4fa', harbor: '#ffda98', sunspire: '#ffdb87', sunwheel: '#ffe09b' };
  // Map the classic portrait into each illustrated frame's inner bezel.
  // [inner radius, optional x, optional y] on the 600 × 840 card.
  // The harbor's compass sits above center to make room for the ship.
  const BEZEL = { briar: [122], cinder: [89], tide: [101], sunwheel: [116], harbor: [132,298,358], sunspire: [165,299,402] };
  const WIDTH = 600, HEIGHT = 840, CX = 300, CY = 405, RADIUS = 146;

  const load = url => new Promise((resolve, reject) => {
    const image = new Image();
    // Remote art must allow canvas use; the bundled art is same-origin.
    if (/^https?:/i.test(url)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Sleeve image failed: ${url}`));
    image.src = url;
  });
  const blobOf = (canvas, type) => new Promise((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Sleeve encoding failed')), type, 0.9));

  U.drawDeckSleeve = async function (spec) {
    const [base, ...arts] = await Promise.all([load(spec.frame.url), ...spec.arts.map(url => load(url).catch(() => null))]);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH; canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(base, 0, 0, WIDTH, HEIGHT);
    const [radius,x=CX,y=HEIGHT / 2] = BEZEL[spec.frame.id] || [];
    tintStone(ctx, spec.colors, radius ? 0.24 : 0.92);
    if (radius) {
      ctx.translate(x, y);
      ctx.scale(radius / RADIUS, radius / RADIUS);
      ctx.translate(-CX, -CY);
    }
    medallion(ctx, arts.filter(Boolean), spec);
    let blob = await blobOf(canvas, 'image/webp');
    // Browsers without WebP encoding return PNG; JPEG keeps an opaque back small.
    if (blob.type !== 'image/webp') blob = await blobOf(canvas, 'image/jpeg');
    return URL.createObjectURL(blob);
  };

  const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
  const light = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  // The identity colors along the card's diagonal, as 256 RGB samples.
  function diagonal(colors) {
    const stops = colors.map(color => rgb(TINT[color] || TINT.C)), table = new Uint8ClampedArray(256 * 3);
    for (let n = 0; n < 256; n++) {
      const at = stops.length < 2 ? 0 : Math.max(0, Math.min(1, (n / 255 - 0.12) / 0.76)) * (stops.length - 1);
      const low = Math.floor(at), high = Math.min(stops.length - 1, low + 1), mix = at - low;
      for (let c = 0; c < 3; c++) table[n * 3 + c] = stops[low][c] + (stops[high][c] - stops[low][c]) * mix;
    }
    return table;
  }

  // Recolor the dark stone in the deck's colors at its own brightness; the
  // brighter metal and sparks keep the design's finish.
  function tintStone(ctx, colors, strength) {
    const table = diagonal(colors), image = ctx.getImageData(0, 0, WIDTH, HEIGHT), data = image.data;
    for (let y = 0, i = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++, i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], l = light(r, g, b);
        const weight = Math.min(1, (105 - l) / 70) * strength;
        if (weight <= 0) continue;
        const t = Math.round(255 * (x / WIDTH * 0.55 + y / HEIGHT * 0.45)) * 3;
        const tr = table[t], tg = table[t + 1], tb = table[t + 2], scale = (l * 1.3 + 6) / (light(tr, tg, tb) + 1);
        data[i] = r + (Math.min(255, tr * scale) - r) * weight;
        data[i + 1] = g + (Math.min(255, tg * scale) - g) * weight;
        data[i + 2] = b + (Math.min(255, tb * scale) - b) * weight;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  // Art crops are landscape. A full card image (portrait) is cut to its
  // illustration so no frame or rules text reaches the medallion.
  function cover(ctx, image, x, y, width, height) {
    const portrait = image.height > image.width;
    const sx = portrait ? image.width * 0.085 : 0, sy = portrait ? image.height * 0.11 : 0;
    const sw = portrait ? image.width * 0.83 : image.width, sh = portrait ? image.height * 0.445 : image.height;
    const scale = Math.max(width / sw, height / sh), dw = sw * scale, dh = sh * scale;
    ctx.drawImage(image, sx, sy, sw, sh, x + (width - dw) / 2, y + (height - dh) * 0.4, dw, dh);
  }

  function circle(ctx, radius, width, style, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha; ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath(); ctx.arc(CX, CY, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function medallion(ctx, arts, spec) {
    const metal = METAL[spec.frame.id] || METAL.obsidian, colors = spec.colors;
    let band = TINT[colors[0]];
    if (colors.length > 1 && ctx.createConicGradient) {
      band = ctx.createConicGradient(-Math.PI * 0.75, CX, CY);
      colors.concat(colors[0]).forEach((color, index) => band.addColorStop(index / colors.length, TINT[color]));
    }
    ctx.save();
    ctx.shadowColor = TINT[colors[0]]; ctx.shadowBlur = 34;
    circle(ctx, RADIUS + 7, 10, band, 0.55);
    ctx.restore();
    const left = CX - RADIUS, top = CY - RADIUS, size = RADIUS * 2;
    ctx.save();
    ctx.beginPath(); ctx.arc(CX, CY, RADIUS, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#07080b'; ctx.fillRect(left, top, size, size);
    if (arts.length > 1) {
      for (const [index, image] of arts.slice(0, 2).entries()) {
        ctx.save();
        ctx.beginPath(); ctx.rect(left + index * RADIUS, top, RADIUS, size); ctx.clip();
        cover(ctx, image, left + index * RADIUS, top, RADIUS, size);
        ctx.restore();
      }
    } else if (arts.length) cover(ctx, arts[0], left, top, size, size);
    else {
      // No art (offline import, blocked image): a gem in the deck's colors.
      const gem = ctx.createLinearGradient(left, top, left + size, top + size);
      colors.forEach((color, index) => gem.addColorStop(colors.length > 1 ? index / (colors.length - 1) : 0, TINT[color]));
      if (colors.length === 1) gem.addColorStop(1, TINT[colors[0]]);
      ctx.fillStyle = gem; ctx.globalAlpha = 0.75; ctx.fillRect(left, top, size, size); ctx.globalAlpha = 1;
    }
    const vignette = ctx.createRadialGradient(CX, CY, RADIUS * 0.5, CX, CY, RADIUS);
    vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = vignette; ctx.fillRect(left, top, size, size);
    const gloss = ctx.createLinearGradient(left, top, CX + RADIUS * 0.3, CY + RADIUS * 0.2);
    gloss.addColorStop(0, 'rgba(255,255,255,.16)'); gloss.addColorStop(0.45, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss; ctx.fillRect(left, top, size, size);
    ctx.restore();
    if (arts.length > 1) {
      ctx.save();
      ctx.strokeStyle = metal; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(CX, top); ctx.lineTo(CX, top + size); ctx.stroke();
      ctx.restore();
    }
    circle(ctx, RADIUS + 3, 6, 'rgba(0,0,0,.75)');
    circle(ctx, RADIUS + 7.5, 7, band);
    circle(ctx, RADIUS + 12, 2.5, metal);
    circle(ctx, RADIUS + 1, 1.6, metal, 0.9);
  }
})();
