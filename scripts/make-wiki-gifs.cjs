/* Generate animated instructional GIFs for the wiki. Uses @napi-rs/canvas (render) + omggif (encode). */
const fs = require('fs');
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const { GifWriter } = require('omggif');

const W = 640, H = 360;
const OUT = path.join(__dirname, '..', 'wiki', 'assets');

// ---------- palette ----------
function buildPalette() {
  const p = [];
  for (let g = 0; g < 24; g++) { const v = Math.round(g * 255 / 23); p.push((v << 16) | (v << 8) | v); }
  const accents = [0x4fc1ff, 0x569cd6, 0xc586c0, 0x4ec9b0, 0xdcdcaa, 0xe06c75, 0x98c379, 0xff5c5c, 0x005fb8, 0x2e7d32, 0xa05a00, 0xf48771, 0x0e639c, 0x1e1e1e, 0x252526, 0x3c3c3c];
  for (const a of accents) p.push(a);
  while (p.length < 256) p.push(0);
  return p.slice(0, 256);
}
const PALETTE = buildPalette();
function nearest(r, g, b) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < PALETTE.length; i++) {
    const pr = (PALETTE[i] >> 16) & 255, pg = (PALETTE[i] >> 8) & 255, pb = PALETTE[i] & 255;
    const d = (r - pr) * (r - pr) + (g - pg) * (g - pg) + (b - pb) * (b - pb);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// ---------- canvas helpers ----------
function newCanvas() {
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  return { c, ctx };
}
function bg(ctx, color = '#1e1e1e') { ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); }
function text(ctx, s, x, y, size = 16, color = '#e6e6e6', font = 'sans-serif', bold = false) {
  ctx.fillStyle = color; ctx.font = (bold ? 'bold ' : '') + size + 'px ' + font; ctx.textBaseline = 'top'; ctx.fillText(s, x, y);
}
function rect(ctx, x, y, w, h, fill, stroke, sw = 1.5, r = 6) {
  ctx.beginPath(); roundRect(ctx, x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = sw; ctx.stroke(); }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- terminal frame ----------
function termFrame(lines, opts = {}) {
  const { c, ctx } = newCanvas();
  bg(ctx, '#1e1e1e');
  rect(ctx, 12, 12, W - 24, H - 24, '#252526', '#3c3c3c', 1, 8);
  // title bar
  rect(ctx, 12, 12, W - 24, 28, '#3c3c3c', null, 0, 8);
  ctx.fillStyle = '#252526'; ctx.fillRect(12, 32, W - 24, 8);
  text(ctx, opts.title || 'Terminal', 22, 18, 12, '#cccccc', 'sans-serif', true);
  // dots
  for (const [i, col] of ['#ff5f56', '#ffbd2e', '#27c93f'].entries()) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(W - 30 - i * 14, 26, 4, 0, Math.PI * 2); ctx.fill(); }
  const padX = 24, startY = 50, lh = 24;
  lines.forEach((ln, i) => {
    const y = startY + i * lh;
    if (ln.prompt !== undefined) {
      text(ctx, '$', padX, y, 14, '#4ec9b0', 'monospace', true);
      text(ctx, ' ' + ln.prompt, padX + 12, y, 14, '#d4d4d4', 'monospace');
    } else if (ln.out !== undefined) {
      text(ctx, ln.out, padX, y, 13, ln.color || '#9aa0a6', 'monospace');
    } else if (ln.heading !== undefined) {
      text(ctx, ln.heading, padX, y, 14, '#4fc1ff', 'sans-serif', true);
    }
    if (ln.cursor) { ctx.fillStyle = '#d4d4d4'; ctx.fillRect(padX + 12 + (ln.prompt ? ln.prompt.length * 8.4 + 4 : 0), y, 8, 16); }
  });
  return c;
}

function pixelsOf(c) {
  const ctx = c.getContext('2d');
  const img = ctx.getImageData(0, 0, W, H);
  return img.data;
}
function toIndexed(data) {
  const out = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) { out[p] = nearest(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]); }
  return out;
}

// ---------- gif ----------
function writeGif(name, frames, delay = 110) {
  const bytesPerFrame = W * H + 256 * 3 + 200;
  const buf = Buffer.alloc(frames.length * bytesPerFrame + 4096);
  const gw = new GifWriter(buf, W, H, { loop: 0 });
  for (const f of frames) {
    gw.addFrame(0, 0, W, H, toIndexed(pixelsOf(f)), { palette: PALETTE, delay });
  }
  const len = gw.end();
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, name);
  fs.writeFileSync(file, buf.slice(0, len));
  console.log('wrote', file, len + ' bytes');
}

// progressive reveal helper: produce N frames revealing lines incrementally
function revealGif(name, finalLines, opts = {}) {
  const frames = [];
  // frame 0: empty prompt
  frames.push(termFrame([{ prompt: '', cursor: true }], opts));
  for (let k = 1; k <= finalLines.length; k++) {
    const shown = finalLines.slice(0, k);
    // mark last line cursor on typed ones
    const lines = shown.map((l, i) => ({ ...l, cursor: i === k - 1 && l.prompt !== undefined && opts.typing !== false ? false : false }));
    frames.push(termFrame(lines, opts));
  }
  // hold final
  frames.push(termFrame(finalLines, opts));
  frames.push(termFrame(finalLines, opts));
  writeGif(name, frames, opts.delay || 130);
}

// ================= GIFs =================

// 1. clone + install deps
revealGif('01-clone-and-install.gif', [
  { prompt: 'git clone https://github.com/satish-rpr/vscode-ecore-studio.git' },
  { prompt: 'cd vscode-ecore-studio' },
  { prompt: 'npm install' },
  { out: 'added 5 packages, and audited 6 packages in 5s', color: '#4ec9b0' },
], { title: '1 · Clone & install dependencies', typing: false });

// 2. compile
revealGif('02-compile.gif', [
  { heading: 'Compile TypeScript -> out/' },
  { prompt: 'npm run compile' },
  { out: '> vscode-ecore-studio@0.1.0 compile', color: '#9aa0a6' },
  { out: '> tsc -p ./', color: '#9aa0a6' },
  { out: '(no output = success; out/extension.js created)', color: '#4ec9b0' },
], { title: '2 · Compile', typing: false });

// 3. package vsix
revealGif('03-package-vsix.gif', [
  { heading: 'Package a .vsix' },
  { prompt: 'npm run package' },
  { out: '> npx @vscode/vsce package', color: '#9aa0a6' },
  { out: 'DONE  Packaged: vscode-ecore-studio-0.1.0.vsix', color: '#4ec9b0' },
], { title: '3 · Package', typing: false });

// 4. install in VS Code (CLI + GUI)
function installFrame(k) {
  const { c, ctx } = newCanvas();
  bg(ctx, '#1e1e1e');
  // VS Code-ish left activity bar
  rect(ctx, 0, 0, 48, H, '#333333', null, 0, 0);
  // extensions panel
  rect(ctx, 48, 0, 240, H, '#252526', '#3c3c3c', 1, 0);
  text(ctx, 'EXTENSIONS', 58, 14, 11, '#cccccc', 'sans-serif', true);
  rect(ctx, 58, 40, 220, 26, '#3c3c3c', null, 0, 4); text(ctx, 'Search Extensions in Marketplace', 64, 47, 11, '#9aa0a6');
  // ellipsis menu
  text(ctx, '···', W - 240, 14, 16, '#cccccc', 'sans-serif', true);
  if (k >= 1) {
    // dropdown
    rect(ctx, W - 250, 34, 200, 84, '#252526', '#3c3c3c', 1, 4);
    text(ctx, 'Install from VSIX…', W - 242, 44, 12, k >= 2 ? '#4fc1ff' : '#d4d4d4');
    text(ctx, 'Show Installed Extensions', W - 242, 66, 12, '#d4d4d4');
    text(ctx, 'Check for Extension Updates', W - 242, 88, 12, '#d4d4d4');
  }
  if (k >= 3) {
    // file dialog
    rect(ctx, 120, 90, 400, 180, '#252526', '#3c3c3c', 1, 6);
    text(ctx, 'Select extension to install', 136, 104, 13, '#e6e6e6', 'sans-serif', true);
    rect(ctx, 136, 132, 368, 110, '#1e1e1e', '#3c3c3c', 1, 4);
    text(ctx, 'vscode-ecore-studio-0.1.0.vsix', 148, 150, 13, k >= 4 ? '#4fc1ff' : '#d4d4d4');
    rect(ctx, 380, 250, 120, 28, k >= 4 ? '#0e639c' : '#3c3c3c', null, 0, 4); text(ctx, 'Install', 414, 258, 12, '#ffffff', 'sans-serif', true);
  }
  if (k >= 5) {
    rect(ctx, W / 2 - 150, H - 60, 300, 34, '#252526', '#4ec9b0', 1.5, 4);
    text(ctx, 'Ecore Studio installed. Reload Window.', W / 2 - 138, H - 52, 12, '#4ec9b0');
  }
  return c;
}
writeGif('04-install-from-vsix.gif', [installFrame(0), installFrame(1), installFrame(2), installFrame(3), installFrame(4), installFrame(5), installFrame(5)], 160);

// CLI alternative gif
revealGif('04b-install-cli.gif', [
  { heading: 'Or install from the command line' },
  { prompt: 'code --install-extension .\\vscode-ecore-studio-0.1.0.vsix --force' },
  { out: 'Installing extensions...', color: '#9aa0a6' },
  { out: 'Extension \'vscode-ecore-studio-0.1.0.vsix\' was successfully installed.', color: '#4ec9b0' },
], { title: '4b · CLI install', typing: false });

// 5. reload + open ecore
function reloadFrame(k) {
  const { c, ctx } = newCanvas();
  bg(ctx, '#1e1e1e');
  rect(ctx, 0, 0, W, 30, '#3c3c3c', null, 0, 0); text(ctx, 'Ctrl+Shift+P', 12, 8, 12, '#d4d4d4', 'monospace', true);
  if (k >= 1) {
    rect(ctx, W / 2 - 220, 36, 440, 150, '#252526', '#3c3c3c', 1, 6);
    rect(ctx, W / 2 - 208, 48, 416, 24, '#3c3c3c', null, 0, 4); text(ctx, '>Developer: Reload Window', W / 2 - 200, 53, 12, '#d4d4d4', 'monospace');
    text(ctx, 'Developer: Reload Window', W / 2 - 208, 84, 13, k >= 2 ? '#4fc1ff' : '#d4d4d4');
  }
  if (k >= 3) {
    // diagram canvas
    rect(ctx, 60, 100, 180, 90, '#252526', '#c586c0', 2, 5); text(ctx, '«class»', 72, 110, 11, '#e6e6e6'); text(ctx, 'Book', 72, 126, 15, '#e6e6e6', 'sans-serif', true); text(ctx, 'title : EString', 72, 150, 12, '#d4d4d4', 'monospace');
    rect(ctx, 320, 110, 180, 80, '#252526', '#4ec9b0', 2, 5); text(ctx, '«enumeration»', 332, 120, 11, '#e6e6e6'); text(ctx, 'Genre', 332, 136, 15, '#e6e6e6', 'sans-serif', true); text(ctx, 'SCIFI', 332, 158, 12, '#d4d4d4', 'monospace');
    ctx.strokeStyle = '#c0c0c0'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(240, 145); ctx.lineTo(320, 150); ctx.stroke();
    text(ctx, 'Open a .ecore file → Ecore Diagram', 60, 230, 13, '#4fc1ff');
  }
  return c;
}
writeGif('05-reload-and-open.gif', [reloadFrame(0), reloadFrame(1), reloadFrame(2), reloadFrame(3), reloadFrame(3)], 170);

console.log('done');
