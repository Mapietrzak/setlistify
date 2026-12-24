/** Spotify's limit for the base64 text is 256 KB. */
const MAX_BASE64_LENGTH = 256_000;
const SIZE = 640;
const MARGIN = 100;

export interface CoverText {
  title: string;
  /** Smaller lines under the title. */
  lines: string[];
}

/** Draw a playlist cover: a paper setlist under stage lights. Returns a JPEG data URL. */
export async function drawCover({ title, lines }: CoverText): Promise<string> {
  await Promise.all([document.fonts.load("700 80px 'Barlow Condensed'"), document.fonts.load("600 40px 'Caveat'")]);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

  context.fillStyle = color('stage');
  context.fillRect(0, 0, SIZE, SIZE);
  glow(context, color('accent'), 500, -20, 460);
  glow(context, color('glow-magenta'), 660, 480, 380);
  glow(context, color('glow-violet'), 40, 680, 420);

  context.translate(SIZE / 2, SIZE / 2);
  context.rotate((-3 * Math.PI) / 180);
  context.translate(-SIZE / 2, -SIZE / 2);
  context.shadowColor = 'rgb(0 0 0 / 0.6)';
  context.shadowBlur = 40;
  context.fillStyle = color('paper');
  context.fillRect(60, 60, SIZE - 120, SIZE - 120);
  context.shadowColor = 'transparent';

  const width = SIZE - MARGIN * 2;
  context.textBaseline = 'alphabetic';
  context.fillStyle = color('paper-ink');
  let size = 110;
  let titleLines: string[];
  do {
    size -= 6;
    context.font = `700 ${size}px 'Barlow Condensed', sans-serif`;
    titleLines = wrap(context, title.toUpperCase(), width);
  } while (
    size > 32 &&
    (titleLines.length * size > 250 || titleLines.some((line) => context.measureText(line).width > width))
  );
  let y = MARGIN + size * 0.8;
  for (const line of titleLines) {
    context.fillText(line, MARGIN, y, width);
    y += size;
  }
  y += 10 - size * 0.7;
  context.fillRect(MARGIN, y, width, 6);

  context.font = "600 48px 'Caveat', cursive";
  for (const line of lines.flatMap((text) => wrap(context, text, width))) {
    y += 54;
    if (y > SIZE - 75) break;
    context.fillText(line, MARGIN, y, width);
  }

  for (const quality of [0.9, 0.75, 0.6]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (base64Of(url).length <= MAX_BASE64_LENGTH) return url;
  }
  return canvas.toDataURL('image/jpeg', 0.4);
}

/** The data part of a data URL, which is what Spotify wants. */
export function base64Of(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

function glow(context: CanvasRenderingContext2D, color: string, x: number, y: number, radius: number) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  context.globalAlpha = 0.55;
  context.fillStyle = gradient;
  context.fillRect(0, 0, SIZE, SIZE);
  context.globalAlpha = 1;
}

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && context.measureText(joined).width <= width) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}
