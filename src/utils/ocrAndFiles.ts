import type { Recipe, RecipeSourceType } from './recipeDb';
import { createRecipeId } from './recipeDb';

export interface ParsedRecipeDraft {
  title: string;
  text: string;
  imageDataUrl: string;
  sourceType: RecipeSourceType;
  importedRecipes?: Recipe[];
}

export interface FileProgressInfo {
  stage: string;
  percent: number;
}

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
  ocjediti: 'ocijediti',
  razvlaciti: 'razvlačiti',
  ispeci: 'ispeći',
  zapeci: 'zapeći',
  prziti: 'pržiti',
  isprziti: 'ispržiti',
  proprziti: 'propržiti',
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
  povrce: 'povrće',
  povrca: 'povrća',
  povrcem: 'povrćem',
  rajcica: 'rajčica',
  rajcice: 'rajčice',
  rajcicu: 'rajčicu',
  graska: 'graška',
  grasak: 'grašak',
  spinat: 'špinat',
  spinata: 'špinata',
  leca: 'leća',
  lece: 'leće',
  jecam: 'ječam',
  jecma: 'ječma',
  zasto: 'zašto',
  nesto: 'nešto',
  moze: 'može',
  mozete: 'možete',
  jos: 'još',
  vec: 'već',
  vise: 'više',
  kolicina: 'količina',
  kolicine: 'količine',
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
 * Restores common Croatian culinary diacritics (č, ć, ž, š, đ) using Unicode-aware boundaries.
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

function splitTitleAndText(rawText: string, fallbackTitle: string): { title: string; text: string } {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ');

  const lines = normalized.split('\n').map((l) => l.trim());
  const compactLines: string[] = [];
  for (const line of lines) {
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

/**
 * Compresses and optionally rotates a notebook photo for permanent attachment to a recipe.
 * No OCR is performed on photos.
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

  const maxSide = 1280;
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

export function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
}

export async function parseDigitalRecipeFile(
  file: File,
  onProgress?: (info: FileProgressInfo) => void
): Promise<ParsedRecipeDraft> {
  const nameLower = file.name.toLowerCase();
  const niceTitle = stripExtension(file.name) || 'Novi recept';

  // 1. Image file — strictly attach photo to the recipe without OCR
  if (isImageFile(file)) {
    onProgress?.({ stage: 'Pripremam sliku bilježnice za prilaganje...', percent: 60 });
    const compressed = await compressNotebookImage(file, 0);
    onProgress?.({ stage: 'Slika je priložena!', percent: 100 });
    return {
      title: '',
      text: '',
      imageDataUrl: compressed,
      sourceType: 'camera',
    };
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
        .map((item) => {
          const imgs = Array.isArray(item.imageDataUrls)
            ? item.imageDataUrls.filter((s): s is string => typeof s === 'string' && Boolean(s))
            : [];
          const singleImg = typeof item.imageDataUrl === 'string' ? item.imageDataUrl : '';
          const allImgs = imgs.length > 0 ? imgs : singleImg ? [singleImg] : [];
          return {
            id: typeof item.id === 'string' && item.id ? item.id : createRecipeId(),
            title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'Uvezeni recept',
            text: typeof item.text === 'string' ? item.text.trim() : '',
            imageDataUrl: allImgs[0] ?? '',
            imageDataUrls: allImgs,
            linkUrl: typeof item.linkUrl === 'string' ? item.linkUrl.trim() : '',
            sourceType: (item.sourceType === 'camera' ||
            item.sourceType === 'upload' ||
            item.sourceType === 'voice' ||
            item.sourceType === 'manual'
              ? item.sourceType
              : 'upload') as RecipeSourceType,
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
            updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
          };
        })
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
