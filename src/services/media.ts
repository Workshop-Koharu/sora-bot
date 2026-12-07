import { AttachmentBuilder } from "discord.js";
import { Jimp } from "jimp";
import { GifWriter } from "omggif";

// 256-color fixed palette for fast, high-contrast GIF encoding
function buildPalette(): number[] {
  const palette: number[] = [];
  // 0: Dark BG (#12141c)
  palette.push(0x12141c);
  // 1: Card BG (#1b1e2b)
  palette.push(0x1b1e2b);
  // 2: Surface (#262a3b)
  palette.push(0x262a3b);
  // 3: White (#f2f3f5)
  palette.push(0xf2f3f5);
  // 4: Muted (#949ba4)
  palette.push(0x949ba4);
  // 5: Indigo (#5865f2)
  palette.push(0x5865f2);
  // 6: Green (#57f287)
  palette.push(0x57f287);
  // 7: Red (#ed4245)
  palette.push(0xed4245);
  // 8: Yellow/Gold (#fee75c)
  palette.push(0xfee75c);
  // 9: Orange (#f59e0b)
  palette.push(0xf59e0b);
  // 10: Cyan (#38bdf8)
  palette.push(0x38bdf8);
  // 11: Pink (#eb459e)
  palette.push(0xeb459e);
  // 12: Purple (#a855f7)
  palette.push(0xa855f7);
  // 13: Dark Border (#31364a)
  palette.push(0x31364a);
  // 14: Gold Dark (#b45309)
  palette.push(0xb45309);
  // 15: Black (#090a0f)
  palette.push(0x090a0f);

  // Fill remaining up to 256 (power of 2 required by GifWriter)
  while (palette.length < 256) {
    palette.push(0x000000);
  }
  return palette;
}

const PALETTE = buildPalette();

// Simple 5x7 bitmap font for crisp, dependency-free rendering on Jimp & GIF frames
const FONT_5X7: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "%": ["11001", "11010", "00100", "00100", "01011", "10011", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "/": ["00001", "00010", "00100", "00100", "01000", "10000", "00000"],
  "#": ["01010", "11111", "01010", "01010", "11111", "01010", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

class PixelCanvas {
  width: number;
  height: number;
  data: Uint8Array;

  constructor(width: number, height: number, bgIndex = 0) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height).fill(bgIndex);
  }

  setPixel(x: number, y: number, colorIdx: number) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix >= 0 && ix < this.width && iy >= 0 && iy < this.height) {
      this.data[iy * this.width + ix] = colorIdx;
    }
  }

  fillRect(x: number, y: number, w: number, h: number, colorIdx: number) {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.data[py * this.width + px] = colorIdx;
      }
    }
  }

  fillCircle(cx: number, cy: number, r: number, colorIdx: number) {
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + r));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        const dy = py - cy;
        if (dx * dx + dy * dy <= r2) {
          this.data[py * this.width + px] = colorIdx;
        }
      }
    }
  }

  fillEllipse(cx: number, cy: number, rx: number, ry: number, colorIdx: number) {
    if (rx <= 0 || ry <= 0) return;
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + ry));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const nx = (px - cx) / rx;
        const ny = (py - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          this.data[py * this.width + px] = colorIdx;
        }
      }
    }
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, colorIdx: number, thickness = 1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      if (thickness <= 1) {
        this.setPixel(px, py, colorIdx);
      } else {
        this.fillCircle(px, py, thickness / 2, colorIdx);
      }
    }
  }

  drawText(text: string, x: number, y: number, colorIdx: number, scale = 2) {
    const upper = text.toUpperCase();
    let cursorX = x;
    for (const ch of upper) {
      const glyph = FONT_5X7[ch] || FONT_5X7[" "];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] === "1") {
            this.fillRect(cursorX + col * scale, y + row * scale, scale, scale, colorIdx);
          }
        }
      }
      cursorX += 6 * scale;
    }
  }

  measureText(text: string, scale = 2): number {
    return text.length * 6 * scale - scale;
  }

  drawCenteredText(text: string, cx: number, y: number, colorIdx: number, scale = 2) {
    const w = this.measureText(text, scale);
    this.drawText(text, Math.round(cx - w / 2), y, colorIdx, scale);
  }

  async toPngBuffer(): Promise<Buffer> {
    const img = new Jimp({ width: this.width, height: this.height, color: 0x12141cff });
    const bitmap = img.bitmap.data;
    for (let i = 0; i < this.data.length; i++) {
      const hex = PALETTE[this.data[i]] ?? 0x12141c;
      const offset = i * 4;
      bitmap[offset] = (hex >> 16) & 0xff;
      bitmap[offset + 1] = (hex >> 8) & 0xff;
      bitmap[offset + 2] = hex & 0xff;
      bitmap[offset + 3] = 255;
    }
    return await img.getBuffer("image/png");
  }
}

export class MediaService {
  /**
   * 1. Real-time Spinning Wheel GIF (돌림판)
   */
  public static generateWheelGif(
    winningIndex: number,
    labels: string[] = ["0X", "0.5X", "1X", "1.5X", "2X", "3X", "5X", "0X"]
  ): AttachmentBuilder {
    const W = 320;
    const H = 320;
    const cx = 160;
    const cy = 166;
    const R = 122;
    const segments = labels.length;
    const segColors = [7, 4, 10, 5, 6, 9, 8, 12]; // palette indices

    const buf = Buffer.alloc(W * H * 30);
    const writer = new GifWriter(buf, W, H, { loop: 0, palette: PALETTE });

    const totalFrames = 26;
    const segAngle = (Math.PI * 2) / segments;
    // Target angle so winningIndex lands at top (-PI/2)
    const targetAngle = -Math.PI / 2 - (winningIndex + 0.5) * segAngle;
    const startAngle = targetAngle - Math.PI * 4; // 2 full spins

    for (let f = 0; f < totalFrames; f++) {
      const progress = f / (totalFrames - 1);
      // Cubic ease-out for realistic deceleration
      const eased = 1 - Math.pow(1 - progress, 3);
      const currentOffset = startAngle + (targetAngle - startAngle) * eased;

      const canvas = new PixelCanvas(W, H, 0);
      canvas.fillRect(10, 10, W - 20, H - 20, 1);
      canvas.drawCenteredText("SORA LUCKY WHEEL", cx, 16, 3, 2);

      // Outer rim
      canvas.fillCircle(cx, cy, R + 8, 13);

      // Draw wheel pixels by angle
      const r2 = R * R;
      for (let py = cy - R; py <= cy + R; py++) {
        for (let px = cx - R; px <= cx + R; px++) {
          const dx = px - cx;
          const dy = py - cy;
          const dist2 = dx * dx + dy * dy;
          if (dist2 <= r2) {
            let ang = Math.atan2(dy, dx) - currentOffset;
            ang = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            const idx = Math.floor(ang / segAngle) % segments;
            canvas.setPixel(px, py, segColors[idx % segColors.length]);
          }
        }
      }

      // Draw divider lines & labels
      for (let s = 0; s < segments; s++) {
        const a = currentOffset + s * segAngle;
        canvas.drawLine(cx, cy, cx + Math.cos(a) * R, cy + Math.sin(a) * R, 0, 2);
        const midA = a + segAngle / 2;
        const lx = cx + Math.cos(midA) * (R * 0.66);
        const ly = cy + Math.sin(midA) * (R * 0.66);
        canvas.drawCenteredText(labels[s], lx, ly - 5, 15, 1.5 > 1 ? 1 : 1);
      }

      // Center hub
      canvas.fillCircle(cx, cy, 20, 0);
      canvas.fillCircle(cx, cy, 14, 8);

      // Top pointer triangle
      for (let row = 0; row < 18; row++) {
        const half = Math.floor((18 - row) * 0.7);
        canvas.fillRect(cx - half, 36 + row, half * 2 + 1, 1, 3);
      }

      const delay = f === totalFrames - 1 ? 180 : 6;
      writer.addFrame(0, 0, W, H, canvas.data, { delay });
    }

    const gifBuffer = buf.subarray(0, writer.end());
    return new AttachmentBuilder(gifBuffer, { name: "wheel.gif" });
  }

  /**
   * 2. Slot Machine GIF (슬롯머신)
   */
  public static generateSlotGif(finalReels: [string, string, string], isWin: boolean): AttachmentBuilder {
    const W = 340;
    const H = 200;
    const symbols = ["777", "BAR", "GEM", "STR", "BEL", "CHR"];
    const symColors: Record<string, number> = {
      "777": 7,
      BAR: 8,
      GEM: 10,
      STR: 9,
      BEL: 6,
      CHR: 11,
    };

    const buf = Buffer.alloc(W * H * 24);
    const writer = new GifWriter(buf, W, H, { loop: 0, palette: PALETTE });
    const frames = 18;

    for (let f = 0; f < frames; f++) {
      const canvas = new PixelCanvas(W, H, 0);
      canvas.fillRect(12, 12, W - 24, H - 24, 1);
      canvas.drawCenteredText("SORA SLOT MACHINE", W / 2, 22, 8, 2);

      for (let r = 0; r < 3; r++) {
        const rx = 34 + r * 94;
        const ry = 56;
        const locked = f >= 6 + r * 4;
        const sym = locked ? finalReels[r] : symbols[(f + r * 2) % symbols.length];
        const col = symColors[sym] ?? 3;

        canvas.fillRect(rx, ry, 84, 88, 13);
        canvas.fillRect(rx + 4, ry + 4, 76, 80, 2);
        canvas.drawCenteredText(sym, rx + 42, ry + 34, col, 3);
      }

      if (f === frames - 1) {
        canvas.drawCenteredText(
          isWin ? "JACKPOT WIN!" : "TRY AGAIN",
          W / 2,
          160,
          isWin ? 6 : 4,
          2
        );
      } else {
        canvas.drawCenteredText("SPINNING...", W / 2, 160, 10, 2);
      }

      writer.addFrame(0, 0, W, H, canvas.data, { delay: f === frames - 1 ? 200 : 8 });
    }

    return new AttachmentBuilder(buf.subarray(0, writer.end()), { name: "slot.gif" });
  }

  /**
   * 3. Coinflip GIF (동전 던지기)
   */
  public static generateCoinflipGif(isHeads: boolean): AttachmentBuilder {
    const W = 260;
    const H = 200;
    const buf = Buffer.alloc(W * H * 20);
    const writer = new GifWriter(buf, W, H, { loop: 0, palette: PALETTE });
    const frames = 16;

    for (let f = 0; f < frames; f++) {
      const canvas = new PixelCanvas(W, H, 0);
      canvas.fillRect(10, 10, W - 20, H - 20, 1);
      canvas.drawCenteredText("COIN FLIP", W / 2, 20, 3, 2);

      const angle = (f / (frames - 1)) * Math.PI * 3;
      const scaleX = Math.max(0.15, Math.abs(Math.cos(angle)));
      const showHeads = f === frames - 1 ? isHeads : Math.cos(angle) >= 0;
      const cy = 104 - Math.round(Math.sin((f / (frames - 1)) * Math.PI) * 26);

      canvas.fillEllipse(W / 2, cy, Math.round(48 * scaleX), 48, showHeads ? 8 : 10);
      canvas.fillEllipse(W / 2, cy, Math.round(38 * scaleX), 38, showHeads ? 14 : 5);

      if (scaleX > 0.5) {
        canvas.drawCenteredText(showHeads ? "H" : "T", W / 2, cy - 10, 3, 3);
      }

      if (f === frames - 1) {
        canvas.drawCenteredText(isHeads ? "HEADS" : "TAILS", W / 2, 166, isHeads ? 8 : 10, 2);
      }

      writer.addFrame(0, 0, W, H, canvas.data, { delay: f === frames - 1 ? 180 : 6 });
    }

    return new AttachmentBuilder(buf.subarray(0, writer.end()), { name: "coinflip.gif" });
  }

  /**
   * 4. Russian Roulette GIF (러시안 룰렛)
   */
  public static generateRouletteGif(bang: boolean, chamber: number): AttachmentBuilder {
    const W = 280;
    const H = 220;
    const buf = Buffer.alloc(W * H * 20);
    const writer = new GifWriter(buf, W, H, { loop: 0, palette: PALETTE });
    const frames = 16;

    for (let f = 0; f < frames; f++) {
      const canvas = new PixelCanvas(W, H, 0);
      canvas.fillRect(10, 10, W - 20, H - 20, 1);
      canvas.drawCenteredText("RUSSIAN ROULETTE", W / 2, 20, 7, 2);

      const cx = W / 2;
      const cy = 112;
      canvas.fillCircle(cx, cy, 56, 13);
      canvas.fillCircle(cx, cy, 50, 2);

      const spinAngle = (f / (frames - 1)) * Math.PI * 2;
      for (let i = 0; i < 6; i++) {
        const a = spinAngle + (i * Math.PI * 2) / 6;
        const hx = cx + Math.cos(a) * 30;
        const hy = cy + Math.sin(a) * 30;
        const isLoaded = f === frames - 1 && bang && i === chamber;
        canvas.fillCircle(hx, hy, 11, isLoaded ? 7 : 0);
      }
      canvas.fillCircle(cx, cy, 8, 4);

      if (f === frames - 1) {
        canvas.drawCenteredText(bang ? "BANG!" : "SAFE!", W / 2, 180, bang ? 7 : 6, 2);
      } else {
        canvas.drawCenteredText("SPINNING...", W / 2, 180, 4, 2);
      }

      writer.addFrame(0, 0, W, H, canvas.data, { delay: f === frames - 1 ? 200 : 7 });
    }

    return new AttachmentBuilder(buf.subarray(0, writer.end()), { name: "roulette.gif" });
  }

  /**
   * 5. Part-time Job Mini-game GIF (아르바이트)
   */
  public static generateWorkGif(jobTitle: string, reward: number): AttachmentBuilder {
    const W = 340;
    const H = 180;
    const buf = Buffer.alloc(W * H * 14);
    const writer = new GifWriter(buf, W, H, { loop: 0, palette: PALETTE });
    const frames = 10;

    for (let f = 0; f < frames; f++) {
      const canvas = new PixelCanvas(W, H, 0);
      canvas.fillRect(10, 10, W - 20, H - 20, 1);
      canvas.drawCenteredText("WORK TERMINAL", W / 2, 24, 10, 2);
      canvas.drawCenteredText(jobTitle, W / 2, 56, 3, 2);

      // Progress bar
      canvas.fillRect(40, 96, 260, 24, 2);
      const pct = (f + 1) / frames;
      canvas.fillRect(44, 100, Math.round(252 * pct), 16, 6);

      if (f === frames - 1) {
        canvas.drawCenteredText(`+${reward}P EARNED`, W / 2, 136, 8, 2);
      } else {
        canvas.drawCenteredText(`WORKING ${Math.round(pct * 100)}%`, W / 2, 136, 4, 2);
      }

      writer.addFrame(0, 0, W, H, canvas.data, { delay: f === frames - 1 ? 200 : 10 });
    }

    return new AttachmentBuilder(buf.subarray(0, writer.end()), { name: "work.gif" });
  }

  /**
   * 6. High-Quality Captcha PNG (Discord MediaGallery compatible)
   */
  public static async generateCaptchaPng(code: string): Promise<AttachmentBuilder> {
    const canvas = new PixelCanvas(320, 100, 0);
    canvas.fillRect(4, 4, 312, 92, 1);

    // Noise lines
    for (let i = 0; i < 6; i++) {
      const y1 = 15 + ((i * 17) % 70);
      const y2 = 20 + (((i + 3) * 23) % 70);
      canvas.drawLine(12, y1, 308, y2, i % 2 === 0 ? 5 : 13, 2);
    }

    // Characters
    for (let i = 0; i < code.length; i++) {
      const x = 30 + i * 44;
      const y = 26 + (i % 2 === 0 ? -6 : 8);
      canvas.drawText(code[i], x, y, i % 2 === 0 ? 3 : 10, 5);
    }

    const buf = await canvas.toPngBuffer();
    return new AttachmentBuilder(buf, { name: "captcha.png" });
  }

  /**
   * 7. Rank & Profile Card PNG
   */
  public static async generateRankCardPng(params: {
    username: string;
    level: number;
    xp: number;
    nextXp: number;
    rank: number;
    points: number;
  }): Promise<AttachmentBuilder> {
    const canvas = new PixelCanvas(480, 160, 0);
    canvas.fillRect(8, 8, 464, 144, 1);
    canvas.fillRect(16, 16, 12, 128, 5); // Indigo left accent bar

    const safeName = params.username.replace(/[^A-Za-z0-9 ._\-#]/g, "").slice(0, 14) || "USER";
    canvas.drawText(safeName, 44, 28, 3, 2);
    canvas.drawText(`RANK #${params.rank}`, 330, 28, 8, 2);

    canvas.drawText(`LV.${params.level}`, 44, 62, 10, 3);
    canvas.drawText(`${params.points.toLocaleString()}P`, 240, 68, 6, 2);

    // XP Bar
    canvas.fillRect(44, 106, 400, 22, 2);
    const ratio = Math.min(1, Math.max(0.02, params.xp / Math.max(1, params.nextXp)));
    canvas.fillRect(48, 110, Math.round(392 * ratio), 14, 5);
    canvas.drawText(`XP ${params.xp} / ${params.nextXp}`, 44, 136, 4, 1);

    const buf = await canvas.toPngBuffer();
    return new AttachmentBuilder(buf, { name: "rank.png" });
  }

  /**
   * 8. Level-Up Celebration GIF
   */
  public static generateLevelUpGif(username: string, newLevel: number): AttachmentBuilder {
    const W = 380;
    const H = 140;
    const buf = Buffer.alloc(W * H * 12);
    const writer = new GifWriter(buf, W, H, { loop: 0, palette: PALETTE });
    const safeName = username.replace(/[^A-Za-z0-9 ._\-#]/g, "").slice(0, 14) || "USER";

    for (let f = 0; f < 10; f++) {
      const canvas = new PixelCanvas(W, H, 0);
      canvas.fillRect(6, 6, W - 12, H - 12, f % 2 === 0 ? 5 : 12);
      canvas.fillRect(10, 10, W - 20, H - 20, 1);
      canvas.drawCenteredText("LEVEL UP!", W / 2, 26, 8, 3);
      canvas.drawCenteredText(`${safeName} -> LV.${newLevel}`, W / 2, 76, 3, 2);
      writer.addFrame(0, 0, W, H, canvas.data, { delay: f === 9 ? 180 : 12 });
    }

    return new AttachmentBuilder(buf.subarray(0, writer.end()), { name: "levelup.gif" });
  }

  /**
   * 9. Wallet / Attendance Card PNG
   */
  public static async generateWalletCardPng(params: {
    username: string;
    points: number;
    streak: number;
    coinName: string;
  }): Promise<AttachmentBuilder> {
    const canvas = new PixelCanvas(420, 140, 0);
    canvas.fillRect(8, 8, 404, 124, 1);
    canvas.fillRect(16, 16, 388, 6, 8);
    const safeName = params.username.replace(/[^A-Za-z0-9 ._\-#]/g, "").slice(0, 16) || "USER";
    canvas.drawText(`${safeName} WALLET`, 28, 34, 3, 2);
    canvas.drawText(`${params.points.toLocaleString()} P`, 28, 68, 6, 3);
    canvas.drawText(`STREAK: ${params.streak} DAYS`, 28, 108, 10, 2);
    const buf = await canvas.toPngBuffer();
    return new AttachmentBuilder(buf, { name: "wallet.png" });
  }
}

