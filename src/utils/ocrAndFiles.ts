import { createWorker } from 'tesseract.js';
import type { Recipe, RecipeSourceType } from './recipeDb';
import { createRecipeId } from './recipeDb';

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

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Nije moguće učitati odabranu sliku.'));
    img.src = src;
  });
}

function readAsDataUrl(file: Blob): Promise<string> {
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

function splitTitleAndText(rawText: string, fallbackTitle: string): { title: string; text: string } {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ');

  const cleanedLines = normalized
    .split('\n')
    .map((line) => line.replace(/^[|~`_=•·*]+\s*/, '').trim())
    .filter((line) => {
      if (!line) return true;
      // Drop isolated tiny OCR margin artifacts (e.g. a lone "|" or "-")
      if (line.length === 1 && !/[0-9a-zA-ZčćđšžČĆĐŠŽ]/.test(line)) return false;
      return true;
    });

  // Collapse 3+ consecutive empty lines into 2 (one blank line)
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

  // If there's only one line or a very long first paragraph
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

export async function compressNotebookImage(
  source: File | Blob | string,
  rotationDeg = 0
): Promise<string> {
  const dataUrl = typeof source === 'string' ? source : await readAsDataUrl(source);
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

  return canvas.toDataURL('image/jpeg', 0.8);
}

async function buildEnhancedOcrCanvas(dataUrl: string): Promise<HTMLCanvasElement> {
  const img = await loadImage(dataUrl);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const maxSide = 1500;
  const scale = Math.min(1.35, maxSide / Math.max(origW, origH));
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Platno za prepoznavanje teksta nije dostupno.');

  ctx.drawImage(img, 0, 0, w, h);

  // Convert to high-contrast grayscale so ruled lines & warm paper fade away while ink pops
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample histogram to find dark/light percentiles for gentle adaptive stretch
  const hist = new Uint32Array(256);
  const totalPixels = w * h;
  for (let i = 0; i < data.length; i += 4) {
    // Blue ink has lower R and G; slight R/G weighting darkens blue ballpoint ink vs warm paper
    const lum = Math.min(255, Math.max(0, Math.round(0.45 * data[i] + 0.45 * data[i + 1] + 0.1 * data[i + 2])));
    hist[lum]++;
  }

  let cumulative = 0;
  let low = 20;
  let high = 225;
  for (let i = 0; i < 256; i++) {
    cumulative += hist[i];
    if (cumulative >= totalPixels * 0.02) {
      low = i;
      break;
    }
  }
  cumulative = 0;
  for (let i = 255; i >= 0; i--) {
    cumulative += hist[i];
    if (cumulative >= totalPixels * 0.2) {
      high = i;
      break;
    }
  }
  const range = Math.max(40, high - low);

  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.45 * data[i] + 0.45 * data[i + 1] + 0.1 * data[i + 2];
    let norm = ((lum - low) / range) * 255;
    if (norm < 0) norm = 0;
    if (norm > 255) norm = 255;
    // Slight S-curve to lift pale notebook lines to white and keep handwriting crisp
    const enhanced = norm > 188 ? 255 : norm < 95 ? Math.max(0, norm * 0.65) : norm;
    data[i] = enhanced;
    data[i + 1] = enhanced;
    data[i + 2] = enhanced;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export async function recognizeNotebookImage(
  imageDataUrl: string,
  fallbackTitle: string,
  onProgress?: (info: OcrProgressInfo) => void
): Promise<{ title: string; text: string }> {
  onProgress?.({ stage: 'Pripremam fotografiju bilježnice...', percent: 8 });
  const ocrCanvas = await buildEnhancedOcrCanvas(imageDataUrl);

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
    const result = await worker.recognize(ocrCanvas);
    onProgress?.({ stage: 'Recept je prepoznat!', percent: 100 });
    return splitTitleAndText(result.data.text || '', fallbackTitle);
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

  // 1. Image / photo of a recipe or scanned notebook page
  if (isImageFile(file)) {
    const compressed = await compressNotebookImage(file, 0);
    try {
      const { title, text } = await recognizeNotebookImage(compressed, niceTitle, onProgress);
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
    const { title, text } = splitTitleAndText(result.value || '', niceTitle);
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
          sourceType: (item.sourceType === 'camera' || item.sourceType === 'upload' || item.sourceType === 'manual'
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
    const { title, text } = splitTitleAndText(rawText, niceTitle);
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
