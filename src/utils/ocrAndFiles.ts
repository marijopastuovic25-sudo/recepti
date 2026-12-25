import { createWorker } from 'tesseract.js';
import type { Recipe, RecipeSourceType } from './recipeDb';
import { createRecipeId } from './recipeDb';

export interface NormalizedCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type OcrMode = 'standard' | 'strong';

export interface ParsedRecipeDraft {
  title: string;
  text: string;
  imageDataUrl: string;
  sourceType: RecipeSourceType;
  importedRecipes?: Recipe[];
}

export interface OcrProgressInfo {
  stage: string;
  percent: number;
}

export const FULL_CROP: NormalizedCropRect = { x: 0, y: 0, w: 1, h: 1 };

const CROATIAN_CULINARY_MAP: Record<string, string> = {
  // Desserts & baking
  palacinke: 'palačinke',
  palacinka: 'palačinka',
  palacinki: 'palačinki',
  palacinkama: 'palačinkama',
  brasno: 'brašno',
  brasna: 'brašna',
  brasnom: 'brašnom',
  brasnu: 'brašnu',
  secer: 'šećer',
  secera: 'šećera',
  secerom: 'šećerom',
  seceru: 'šećeru',
  zlica: 'žlica',
  zlice: 'žlice',
  zlicu: 'žlicu',
  zlicom: 'žlicom',
  zlicica: 'žličica',
  zlicice: 'žličice',
  zlicicu: 'žličicu',
  zlicicom: 'žličicom',
  cokolada: 'čokolada',
  cokolade: 'čokolade',
  cokoladi: 'čokoladi',
  cokoladu: 'čokoladu',
  cokoladom: 'čokoladom',
  cokoladni: 'čokoladni',
  cokoladne: 'čokoladne',
  cokoladnih: 'čokoladnih',
  cokoladnu: 'čokoladnu',
  prasak: 'prašak',
  praska: 'praška',
  peci: 'peći',
  pecnica: 'pećnica',
  pecnici: 'pećnici',
  pecnicu: 'pećnicu',
  pecnice: 'pećnice',
  strudla: 'štrudla',
  strudle: 'štrudle',
  strudlu: 'štrudlu',
  kolac: 'kolač',
  kolaca: 'kolača',
  kolaci: 'kolači',
  kolace: 'kolače',
  kolacima: 'kolačima',
  zumanjak: 'žumanjak',
  zumanjka: 'žumanjka',
  zumanjke: 'žumanjke',
  zumanjaka: 'žumanjaka',
  maslacem: 'maslacem',
  orascic: 'oraščić',
  orascica: 'oraščića',
  orascicem: 'oraščićem',
  ljesnjak: 'lješnjak',
  ljesnjaka: 'lješnjaka',
  ljesnjake: 'lješnjake',
  visnje: 'višnje',
  visanja: 'višanja',
  tresnje: 'trešnje',
  sljive: 'šljive',
  sljiva: 'šljiva',
  suhih: 'suhih',
  svjez: 'svjež',
  svjezi: 'svježi',
  svjezeg: 'svježeg',
  svjeze: 'svježe',
  // Cooking actions & temps
  vrucoj: 'vrućoj',
  vruce: 'vruće',
  vruci: 'vrući',
  vrucu: 'vruću',
  vrucim: 'vrućim',
  mlacno: 'mlačno',
  mlacnog: 'mlačnog',
  mlacnom: 'mlačnom',
  mijesati: 'miješati',
  umijesati: 'umiješati',
  pomijesati: 'pomiješati',
  izmijesati: 'izmiješati',
  promijesati: 'promiješati',
  mijesajte: 'miješajte',
  umijesajte: 'umiješajte',
  pomijesajte: 'pomiješajte',
  izmijesajte: 'izmiješajte',
  promijesajte: 'promiješajte',
  mijesajuci: 'miješajući',
  smjesa: 'smjesa',
  ocjediti: 'ocijediti',
  razvlaciti: 'razvlačiti',
  ispeci: 'ispeći',
  zapeci: 'zapeći',
  prziti: 'pržiti',
  isprziti: 'ispržiti',
  proprziti: 'propržiti',
  dinstati: 'dinstati',
  posuti: 'posuti',
  namazati: 'namazati',
  premazati: 'premazati',
  rezati: 'rezati',
  narezati: 'narezati',
  izrezati: 'izrezati',
  ostaviti: 'ostaviti',
  ohladiti: 'ohladiti',
  kasicica: 'kašičica',
  casa: 'čaša',
  case: 'čaše',
  casu: 'čašu',
  salica: 'šalica',
  salice: 'šalice',
  salicu: 'šalicu',
  cajna: 'čajna',
  cajne: 'čajne',
  cajnu: 'čajnu',
  jusna: 'jušna',
  jusne: 'jušne',
  jusnu: 'jušnu',
  // Savory & ingredients
  cesnjak: 'češnjak',
  cesnjaka: 'češnjaka',
  cesnjakom: 'češnjakom',
  persin: 'peršin',
  persina: 'peršina',
  persinov: 'peršinov',
  riza: 'riža',
  rize: 'riže',
  rizu: 'rižu',
  rizoto: 'rižoto',
  pileci: 'pileći',
  pileca: 'pileća',
  pilece: 'pileće',
  pileceg: 'pilećeg',
  pilecem: 'pilećem',
  govedi: 'goveđi',
  govedeg: 'goveđeg',
  juneci: 'juneći',
  junece: 'juneće',
  junetina: 'junetina',
  svinjski: 'svinjski',
  svinjetina: 'svinjetina',
  povrce: 'povrće',
  povrca: 'povrća',
  povrcem: 'povrćem',
  juhica: 'juhica',
  paprika: 'paprika',
  rajcica: 'rajčica',
  rajcice: 'rajčice',
  rajcicu: 'rajčicu',
  graska: 'graška',
  grasak: 'grašak',
  tikvice: 'tikvice',
  sargarepa: 'mrkva',
  spinat: 'špinat',
  spinata: 'špinata',
  grah: 'grah',
  leca: 'leća',
  lece: 'leće',
  jecam: 'ječam',
  jecma: 'ječma',
  slatko: 'slatko',
  vrhnje: 'vrhnje',
  svjezi_sir: 'svježi sir',
  tepsija: 'tepsija',
  tepsiju: 'tepsiju',
  zasto: 'zašto',
  nesto: 'nešto',
  moze: 'može',
  mozete: 'možete',
  jos: 'još',
  vec: 'već',
  vise: 'više',
  kolicina: 'količina',
  kolicine: 'količine',
  srednje: 'srednje',
  zlatnosmede: 'zlatnosmeđe',
  smede: 'smeđe',
  smedeg: 'smeđeg',
  posluziti: 'poslužiti',
  posluzite: 'poslužite',
};

function preserveCase(source: string, replacement: string): string {
  if (!source) return replacement;
  if (source === source.toUpperCase() && source.length > 1) {
    return replacement.toLocaleUpperCase('hr-HR');
  }
  const first = source[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement[0].toLocaleUpperCase('hr-HR') + replacement.slice(1);
  }
  return replacement;
}

/**
 * Restores common Croatian culinary diacritics (č, ć, ž, š, đ) on ASCII-ified OCR output
 * using Unicode-aware word boundaries so existing accented Croatian words are untouched.
 */
export function polishCroatianRecipeText(input: string): string {
  if (!input) return input;
  return input.replace(/(^|[^\p{L}])([\p{L}]+)(?=$|[^\p{L}])/gu, (full, prefix: string, word: string) => {
    const lower = word.toLowerCase();
    const mapped = CROATIAN_CULINARY_MAP[lower];
    if (!mapped) return full;
    return prefix + preserveCase(word, mapped);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Nije moguće učitati odabranu sliku.'));
    img.src = src;
  });
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Greška pri čitanju datoteke.'));
    reader.readAsDataURL(file);
  });
}

function stripExtension(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanOcrLine(rawLine: string): string {
  let line = rawLine.trim();
  if (!line) return '';

  // Remove common ruled-margin / spiral-ring artifacts at start of line
  line = line.replace(/^[|~`_=•·*.,:;'"„“”\\/\[\]<>-]+\s*/, '');
  // Remove OCR mistaking left red margin rule for lone "i " / "l " / "| " before uppercase start or number
  line = line.replace(/^[iIl|1]\s+(?=[A-ZČĆĐŠŽ0-9])/, (m) => {
    return m.trim() === 'i' || m.trim() === 'l' || m.trim() === '|' ? '' : m;
  });
  // Remove OCR mistaking ruled margin line + artifact like "i = _vrućoj"
  line = line.replace(/^[iIl|]\s*[=~_-]+\s*/, '');

  // Remove trailing table/binding/margin noise tails starting with isolated symbols (e.g. " | - -", " [E 7", " ~~ —", " E >")
  line = line.replace(/\s+[|~`_=[\]—–]+\s*.*$/, '');
  line = line.replace(/\s+o\s*\|\s*o.*$/i, '');
  line = line.replace(/\s+[A-Z][:>]\s*$/g, '');
  line = line.replace(/\s+[A-Z]\s+[>]$/g, '');
  line = line.replace(/\s+[|~`_—–<>-]+$/, '');

  // Fix missing space between number and unit letter like "300g" -> "300 g"
  line = line.replace(/(\d)(g|kg|ml|dl|l|dag)\b/gi, '$1 $2');

  return line.trim();
}

function splitTitleAndText(
  rawText: string,
  fallbackTitle: string,
  restoreCroatianDiacritics = false
): { title: string; text: string } {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ');

  const cleanedLines = normalized
    .split('\n')
    .map((line) => cleanOcrLine(line))
    .filter((line) => {
      if (!line) return true;
      // Drop lines that are just isolated margin/spiral artifacts (e.g. "E:", ".", "|-")
      if (/^[A-Za-zČĆĐŠŽčćđšž]:$/.test(line)) return false;
      const alnumCount = (line.match(/[\p{L}\p{N}]/gu) || []).length;
      if (alnumCount === 0) return false;
      if (line.length === 1 && !/[\p{L}\p{N}]/u.test(line)) return false;
      if (alnumCount === 1 && line.length <= 2 && !/^\d$/.test(line)) return false;
      return true;
    })
    .map((line) => (restoreCroatianDiacritics ? polishCroatianRecipeText(line) : line));

  // Collapse 3+ consecutive empty lines into a single blank line
  const compactLines: string[] = [];
  for (const line of cleanedLines) {
    if (!line && compactLines[compactLines.length - 1] === '') continue;
    compactLines.push(line);
  }

  while (compactLines.length && !compactLines[0]) compactLines.shift();
  while (compactLines.length && !compactLines[compactLines.length - 1]) compactLines.pop();

  if (!compactLines.length) {
    return { title: fallbackTitle, text: '' };
  }

  const firstLine = compactLines[0].replace(/^#+\s*/, '').trim();
  const restLines = compactLines.slice(1);
  while (restLines.length && !restLines[0]) restLines.shift();

  // If the first line looks like a concise recipe title
  if (firstLine.length >= 2 && firstLine.length <= 90 && restLines.length > 0) {
    return {
      title: firstLine,
      text: restLines.join('\n').trim(),
    };
  }

  if (firstLine.length <= 90 && restLines.length === 0) {
    return {
      title: fallbackTitle || firstLine,
      text: compactLines.join('\n').trim(),
    };
  }

  return {
    title: fallbackTitle || 'Novi recept',
    text: compactLines.join('\n').trim(),
  };
}

function clampCropRect(cropRect?: NormalizedCropRect): NormalizedCropRect {
  if (!cropRect) return FULL_CROP;
  const x = Math.min(0.95, Math.max(0, cropRect.x));
  const y = Math.min(0.95, Math.max(0, cropRect.y));
  const w = Math.min(1 - x, Math.max(0.05, cropRect.w));
  const h = Math.min(1 - y, Math.max(0.05, cropRect.h));
  return { x, y, w, h };
}

/**
 * Renders an image at crisp high resolution (up to 2100px) with optional rotation and crop
 * directly from the raw camera file/blob before lossy JPEG compression.
 */
export async function prepareHighResOcrSource(
  source: File | Blob | string,
  rotationDeg = 0,
  cropRect?: NormalizedCropRect
): Promise<HTMLCanvasElement> {
  const dataUrl = typeof source === 'string' ? source : await readFileAsDataUrl(source);
  const img = await loadImage(dataUrl);

  const normRot = ((rotationDeg % 360) + 360) % 360;
  const swap = normRot === 90 || normRot === 270;
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  // Step 1: render full rotated image (capped safely so mobile memory stays happy)
  const rotMax = 2100;
  const rotScale = Math.min(1, rotMax / Math.max(origW, origH));
  const drawW = Math.max(1, Math.round(origW * rotScale));
  const drawH = Math.max(1, Math.round(origH * rotScale));

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = swap ? drawH : drawW;
  rotCanvas.height = swap ? drawW : drawH;
  const rotCtx = rotCanvas.getContext('2d');
  if (!rotCtx) throw new Error('Platno preglednika nije dostupno.');

  rotCtx.fillStyle = '#FFFFFF';
  rotCtx.fillRect(0, 0, rotCanvas.width, rotCanvas.height);
  rotCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  rotCtx.rotate((normRot * Math.PI) / 180);
  rotCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

  // Step 2: apply normalized crop rectangle
  const crop = clampCropRect(cropRect);
  const sx = Math.round(crop.x * rotCanvas.width);
  const sy = Math.round(crop.y * rotCanvas.height);
  const sw = Math.max(1, Math.round(crop.w * rotCanvas.width));
  const sh = Math.max(1, Math.round(crop.h * rotCanvas.height));

  // Scale cropped region up slightly if small so handwriting strokes have room for LSTM
  const outScale = Math.min(1.8, 2000 / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * Math.max(1, Math.min(outScale, 1.4))));
  const outH = Math.max(1, Math.round(sh * Math.max(1, Math.min(outScale, 1.4))));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Platno za obradu slike nije dostupno.');

  outCtx.fillStyle = '#FFFFFF';
  outCtx.fillRect(0, 0, outW, outH);
  outCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outW, outH);
  return outCanvas;
}

/**
 * Compresses the notebook photo for permanent local storage alongside the recipe.
 */
export async function compressNotebookImage(
  source: File | Blob | string,
  rotationDeg = 0
): Promise<string> {
  const dataUrl = typeof source === 'string' ? source : await readFileAsDataUrl(source);
  const img = await loadImage(dataUrl);

  const normRot = ((rotationDeg % 360) + 360) % 360;
  const swap = normRot === 90 || normRot === 270;
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  const maxSide = 1200;
  const scale = Math.min(1, maxSide / Math.max(origW, origH));
  const drawW = Math.max(1, Math.round(origW * scale));
  const drawH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = swap ? drawH : drawW;
  canvas.height = swap ? drawW : drawH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Platno preglednika nije dostupno.');

  ctx.fillStyle = '#FFFDF7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normRot * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

  return canvas.toDataURL('image/jpeg', 0.82);
}

/**
 * Applies a 2D integral-image (summed-area table) local adaptive illumination divider.
 * This removes uneven smartphone shadows and warm cream paper tints while preserving
 * anti-aliased grayscale pen strokes (which Tesseract 5 LSTM reads far better than 1-bit binary).
 */
function buildEnhancedOcrCanvas(sourceCanvas: HTMLCanvasElement, mode: OcrMode = 'standard'): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Platno za prepoznavanje teksta nije dostupno.');

  ctx.drawImage(sourceCanvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Step 1: ink-weighted grayscale (blue ink pops strongly vs warm cream paper)
  const lum = new Float32Array(w * h);
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    lum[p] = 0.42 * data[i] + 0.44 * data[i + 1] + 0.14 * data[i + 2];
  }

  // Step 2: 2D integral image (summed-area table) in one linear pass
  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = y * w;
    const intRowOff = (y + 1) * stride;
    const prevIntRowOff = y * stride;
    for (let x = 0; x < w; x++) {
      rowSum += lum[rowOff + x];
      integral[intRowOff + x + 1] = integral[prevIntRowOff + x + 1] + rowSum;
    }
  }

  // Step 3: local adaptive background normalization tuned to lift ruled notebook lines & paper grain to pure white
  const radius = Math.max(24, Math.round(Math.min(w, h) / 14));
  const thresholdHigh = mode === 'strong' ? 0.90 : 0.84;
  const thresholdDark = mode === 'strong' ? 0.70 : 0.64;
  const borderX = Math.round(w * 0.02);
  const borderY = Math.round(h * 0.02);

  for (let y = 0; y < h; y++) {
    const isBorderY = y < borderY || y >= h - borderY;
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    const offY0 = y0 * stride;
    const offY1 = (y1 + 1) * stride;
    const rowOff = y * w;

    for (let x = 0; x < w; x++) {
      const idx = (rowOff + x) * 4;
      if (isBorderY || x < borderX || x >= w - borderX) {
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        continue;
      }

      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[offY1 + x1 + 1] -
        integral[offY0 + x1 + 1] -
        integral[offY1 + x0] +
        integral[offY0 + x0];
      const localMean = sum / area;
      const ratio = lum[rowOff + x] / (localMean + 1);

      let out: number;
      if (ratio >= thresholdHigh) {
        out = 255;
      } else if (ratio <= thresholdDark) {
        const t = Math.max(0, ratio / thresholdDark);
        out = Math.round(t * (mode === 'strong' ? 35 : 55));
      } else {
        const t = (ratio - thresholdDark) / (thresholdHigh - thresholdDark);
        const startVal = mode === 'strong' ? 35 : 55;
        out = Math.round(startVal + Math.pow(t, 1.35) * (255 - startVal));
      }

      data[idx] = out;
      data[idx + 1] = out;
      data[idx + 2] = out;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export async function recognizeNotebookImage(
  source: File | Blob | string | HTMLCanvasElement,
  fallbackTitle: string,
  onProgress?: (info: OcrProgressInfo) => void,
  options?: {
    rotationDeg?: number;
    cropRect?: NormalizedCropRect;
    mode?: OcrMode;
  }
): Promise<{ title: string; text: string }> {
  const mode = options?.mode ?? 'standard';
  onProgress?.({
    stage: mode === 'strong' ? 'Pojačavam kontrast za blijedi rukopis...' : 'Pripremam fotografiju bilježnice...',
    percent: 8,
  });

  const highResCanvas =
    source instanceof HTMLCanvasElement
      ? source
      : await prepareHighResOcrSource(source, options?.rotationDeg ?? 0, options?.cropRect);

  const ocrCanvas = buildEnhancedOcrCanvas(highResCanvas, mode);

  onProgress?.({ stage: 'Učitavam čitač rukopisa...', percent: 18 });
  const worker = await createWorker(['hrv', 'eng'], 1, {
    logger: (m) => {
      if (!onProgress) return;
      if (m.status === 'loading tesseract core') {
        onProgress({ stage: 'Pripremam čitač teksta...', percent: Math.max(15, Math.round(m.progress * 30)) });
      } else if (m.status === 'loading language traineddata') {
        onProgress({ stage: 'Preuzimam hrvatski rječnik...', percent: 30 + Math.round(m.progress * 25) });
      } else if (m.status === 'initializing api') {
        onProgress({ stage: 'Pokrećem čitanje bilježnice...', percent: 58 });
      } else if (m.status === 'recognizing text') {
        onProgress({
          stage: 'Pretvaram rukopis u digitalni zapis...',
          percent: 60 + Math.round(m.progress * 38),
        });
      }
    },
  });

  try {
    await worker.setParameters({
      preserve_interword_spaces: '1',
    });
    const result = await worker.recognize(ocrCanvas);
    onProgress?.({ stage: 'Gotovo — provjeri tekst ispod!', percent: 100 });
    return splitTitleAndText(result.data.text || '', fallbackTitle, true);
  } finally {
    await worker.terminate();
  }
}

function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
}

export async function parseDigitalRecipeFile(
  file: File,
  onProgress?: (info: OcrProgressInfo) => void
): Promise<ParsedRecipeDraft> {
  const nameLower = file.name.toLowerCase();
  const niceTitle = stripExtension(file.name) || 'Novi recept';

  // 1. Image / photo of a recipe or scanned notebook page (OCR on high-res original!)
  if (isImageFile(file)) {
    const compressed = await compressNotebookImage(file, 0);
    try {
      const { title, text } = await recognizeNotebookImage(file, niceTitle, onProgress);
      return {
        title,
        text,
        imageDataUrl: compressed,
        sourceType: 'upload',
      };
    } catch {
      return {
        title: niceTitle,
        text: '',
        imageDataUrl: compressed,
        sourceType: 'upload',
      };
    }
  }

  // 2. Word document (.docx) dragged from My Documents
  if (nameLower.endsWith('.docx')) {
    onProgress?.({ stage: 'Čitam Word dokument...', percent: 50 });
    const arrayBuffer = await file.arrayBuffer();
    const mammoth = await import('mammoth/mammoth.browser');
    const result = await mammoth.extractRawText({ arrayBuffer });
    onProgress?.({ stage: 'Dokument je učitan!', percent: 100 });
    const { title, text } = splitTitleAndText(result.value || '', niceTitle, false);
    return {
      title,
      text,
      imageDataUrl: '',
      sourceType: 'upload',
    };
  }

  // 3. JSON recipe or exported backup file
  if (nameLower.endsWith('.json')) {
    onProgress?.({ stage: 'Učitavam spremljene recepte...', percent: 55 });
    const raw = await file.text();
    const parsed = JSON.parse(raw) as unknown;

    if (Array.isArray(parsed)) {
      const now = Date.now();
      const imported: Recipe[] = parsed
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          id: typeof item.id === 'string' && item.id ? item.id : createRecipeId(),
          title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'Uvezeni recept',
          text: typeof item.text === 'string' ? item.text.trim() : '',
          imageDataUrl: typeof item.imageDataUrl === 'string' ? item.imageDataUrl : '',
          sourceType: (item.sourceType === 'camera' ||
          item.sourceType === 'upload' ||
          item.sourceType === 'voice' ||
          item.sourceType === 'manual'
            ? item.sourceType
            : 'upload') as RecipeSourceType,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
          updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
        }))
        .filter((r) => r.title || r.text || r.imageDataUrl);

      if (imported.length === 1) {
        return {
          title: imported[0].title,
          text: imported[0].text,
          imageDataUrl: imported[0].imageDataUrl,
          sourceType: imported[0].sourceType,
        };
      }
      return {
        title: '',
        text: '',
        imageDataUrl: '',
        sourceType: 'upload',
        importedRecipes: imported,
      };
    }

    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      return {
        title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : niceTitle,
        text: typeof obj.text === 'string' ? obj.text.trim() : '',
        imageDataUrl: typeof obj.imageDataUrl === 'string' ? obj.imageDataUrl : '',
        sourceType: 'upload',
      };
    }
  }

  // 4. Plain text / Markdown / HTML digital recipe files
  if (nameLower.endsWith('.txt') || nameLower.endsWith('.md') || nameLower.endsWith('.html') || nameLower.endsWith('.htm')) {
    onProgress?.({ stage: 'Učitavam digitalni recept...', percent: 60 });
    let rawText = await file.text();
    if (nameLower.endsWith('.html') || nameLower.endsWith('.htm')) {
      const doc = new DOMParser().parseFromString(rawText, 'text/html');
      rawText = doc.body?.innerText || doc.body?.textContent || '';
    }
    onProgress?.({ stage: 'Recept je učitan!', percent: 100 });
    const { title, text } = splitTitleAndText(rawText, niceTitle, false);
    return {
      title,
      text,
      imageDataUrl: '',
      sourceType: 'upload',
    };
  }

  throw new Error(
    'Podržani formati su fotografije (JPG, PNG, WEBP), Word (.docx), tekstualni recepti (.txt, .md, .html) i sigurnosne kopije (.json).'
  );
}
