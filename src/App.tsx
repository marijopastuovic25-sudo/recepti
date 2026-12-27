import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderUp,
  Image as ImageIcon,
  Link2,
  List,
  Loader2,
  Mail,
  MessageCircle,
  Mic,
  MicOff,
  RotateCw,
  Save,
  Search,
  Send,
  Share2,
  Smartphone,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
} from 'lucide-react';
import kitchenBg from './assets/kitchen-bg.webp';
import {
  createRecipeId,
  croatianCollator,
  deleteRecipe,
  getAllRecipes,
  getRecipeImages,
  getRecipeInitial,
  importManyRecipes,
  saveRecipe,
  sortRecipesAlphabetically,
} from './utils/recipeDb';
import type { Recipe, RecipeSourceType } from './utils/recipeDb';
import {
  compressNotebookImage,
  isImageFile,
  parseDigitalRecipeFile,
} from './utils/ocrAndFiles';
import type { FileProgressInfo } from './utils/ocrAndFiles';
import {
  cleanSpokenTitle,
  formatRecipeIngredientsWithDashes,
  formatSpokenChunkForBody,
  structureSpokenCroatianRecipe,
} from './utils/voiceRecipe';
import { extractMatchedIngredientIcons } from './utils/ingredientIcons';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;
type DictationTarget = 'auto' | 'title' | 'body';

const PUBLIC_APP_URL = 'https://marijopastuovic25-sudo.github.io/recepti/';

function getShareUrl(): string {
  if (typeof window !== 'undefined' && /^https?:/.test(window.location.protocol)) {
    const { hostname, origin, pathname } = window.location;
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
      const cleanPath = pathname.endsWith('/') ? pathname : `${pathname}/`;
      return `${origin}${cleanPath}`;
    }
  }
  return PUBLIC_APP_URL;
}

function formatDateHr(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('hr-HR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

function getSourceLabel(sourceType: RecipeSourceType): string {
  if (sourceType === 'voice') return 'Glasovni zapis';
  if (sourceType === 'camera') return 'Sa slikom bilježnice';
  if (sourceType === 'upload') return 'Uvezeno';
  return 'Ručno upisano';
}

function normalizeWebLink(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function isYouTubeUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be)/i.test(url);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'unos' | 'zbirka'>('unos');
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [isLoadingRecipes, setIsLoadingRecipes] = useState(true);

  // Main form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [imageDataUrls, setImageDataUrls] = useState<string[]>([]);
  const [linkUrl, setLinkUrl] = useState('');
  const [sourceType, setSourceType] = useState<RecipeSourceType>('voice');
  const [previousDraft, setPreviousDraft] = useState<{ title: string; text: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Live voice dictation state
  const [activeDictation, setActiveDictation] = useState<DictationTarget | null>(null);
  const [voiceInterim, setVoiceInterim] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor })
        .SpeechRecognition ||
        (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor })
          .webkitSpeechRecognition
    );
  const voiceRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const wantsVoiceLoopRef = useRef(false);
  const titleRef = useRef(title);
  const textRef = useRef(text);
  const autoHadTitleAtStartRef = useRef(false);
  const autoSessionRawRef = useRef('');

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(() => {
    textRef.current = text;
  }, [text]);

  // Inline title rename state on saved recipe cards (next to initial letter badge)
  const [inlineEditTitleId, setInlineEditTitleId] = useState<string | null>(null);
  const [inlineEditTitleValue, setInlineEditTitleValue] = useState('');

  // Status / progress
  const [fileProgress, setFileProgress] = useState<FileProgressInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Saved recipes view state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLetter, setActiveLetter] = useState<string>('ALL');
  const [fontScale, setFontScale] = useState<0 | 1 | 2>(0);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modals & PWA install
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number; title: string } | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const digitalInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setStatusMessage({ type, text: message });
  }, []);

  const loadRecipes = useCallback(async () => {
    try {
      const items = await getAllRecipes();
      setRecipes(items);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Nije moguće učitati spremljene recepte.',
      });
    } finally {
      setIsLoadingRecipes(false);
    }
  }, []);

  useEffect(() => {
    void loadRecipes();
  }, [loadRecipes]);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      showToast('success', 'Aplikacija Recepti je uspješno instalirana na uređaj!');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [showToast]);

  // Voice Dictation Controller (Android-safe single-utterance auto-restart loop)
  const stopDictation = useCallback(() => {
    wantsVoiceLoopRef.current = false;
    try {
      voiceRecRef.current?.stop();
    } catch {
      // Ignore if already ended
    }
    voiceRecRef.current = null;
    setActiveDictation(null);
    setVoiceInterim('');
  }, []);

  useEffect(() => () => stopDictation(), [stopDictation]);

  const applyFinalizedUtterance = useCallback((spokenRaw: string, target: DictationTarget) => {
    const spoken = spokenRaw.trim();
    if (!spoken) return;

    if (target === 'title') {
      const cleaned = cleanSpokenTitle(spoken);
      if (cleaned) {
        setTitle(cleaned);
        setSourceType((prev) => (prev === 'manual' ? 'voice' : prev));
      }
      return;
    }

    if (target === 'body') {
      const formatted = formatSpokenChunkForBody(spoken);
      if (!formatted) return;
      setText((prev) => {
        const sep = !prev.trim() ? '' : prev.endsWith('\n') ? '' : ' ';
        const combined = prev.trim() ? `${prev.trimEnd()}${sep}${formatted}` : formatted;
        if (/(?:^|\n|\s)(?:potrebni\s+)?sastojci\b/i.test(combined)) {
          return formatRecipeIngredientsWithDashes(combined);
        }
        return combined;
      });
      setSourceType((prev) => (prev === 'manual' ? 'voice' : prev));
      return;
    }

    // target === 'auto': smartly route Title first, then Recipe Body
    const prevRaw = autoSessionRawRef.current;
    const inIngredientsPhase =
      /\b(?:potrebni\s+)?sastojci\b/i.test(prevRaw) &&
      !/\b(?:način\s+pripreme|nacin\s+pripreme|postupak(?:\s+pripreme)?|priprema)\b/i.test(prevRaw);
    const joinSep = prevRaw ? (inIngredientsPhase ? '\n' : ' ') : '';
    const combinedRaw = prevRaw ? `${prevRaw}${joinSep}${spoken}` : spoken;
    autoSessionRawRef.current = combinedRaw;

    const hasStructureKeywords = /\b(?:potrebni\s+)?sastojci\b|\b(?:način\s+pripreme|nacin\s+pripreme|postupak(?:\s+pripreme)?|priprema)\b/i.test(
      combinedRaw
    );

    if (hasStructureKeywords) {
      const structured = structureSpokenCroatianRecipe(
        combinedRaw,
        titleRef.current,
        !autoHadTitleAtStartRef.current
      );
      if (!autoHadTitleAtStartRef.current && structured.title) {
        setTitle(structured.title);
      }
      if (structured.text) {
        setText(structured.text);
      }
      setSourceType('voice');
      return;
    }

    // No explicit section keywords yet: first concise phrase fills bold title if title was empty
    if (!autoHadTitleAtStartRef.current && !titleRef.current.trim() && spoken.length <= 70) {
      const cleanedTitle = cleanSpokenTitle(spoken);
      if (cleanedTitle) {
        setTitle(cleanedTitle);
        setSourceType('voice');
        return;
      }
    }

    // All following utterances append cleanly into the smaller-font body field
    const formattedBody = formatSpokenChunkForBody(spoken);
    if (formattedBody) {
      setText((prev) => {
        if (!prev.trim()) return formattedBody;
        const sep = prev.endsWith('\n') ? '' : ' ';
        return `${prev.trimEnd()}${sep}${formattedBody}`;
      });
      setSourceType('voice');
    }
  }, []);

  const startDictation = useCallback(
    (target: DictationTarget) => {
      if (activeDictation === target) {
        stopDictation();
        return;
      }
      stopDictation();

      const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!Ctor) {
        setVoiceError(
          'Ovaj preglednik ne podržava izravno snimanje glasa. Dodirni polje „Naslov recepta” ili „Tekst recepta” i koristi ikonu mikrofona na tipkovnici mobitela.'
        );
        return;
      }

      setVoiceError(null);
      setStatusMessage(null);
      if (target === 'auto') {
        autoHadTitleAtStartRef.current = Boolean(titleRef.current.trim());
        autoSessionRawRef.current = '';
      }

      // Single utterance for quick title replacement; continuous mode for auto & body (no constant beep-beep on pauses)
      const shouldLoop = target !== 'title';
      wantsVoiceLoopRef.current = shouldLoop;
      setActiveDictation(target);

      const launchUtterance = () => {
        const rec = new Ctor();
        rec.lang = 'hr-HR';
        rec.continuous = shouldLoop;
        rec.interimResults = true;

        let lastProcessedFinalIndex = -1;

        rec.onresult = (event) => {
          let interimPiece = '';
          let finalBatch = '';
          const startIdx = Math.max(0, event.resultIndex ?? 0);
          for (let i = startIdx; i < event.results.length; i++) {
            const item = event.results[i];
            const chunk = item?.[0]?.transcript?.trim() ?? '';
            if (!chunk) continue;
            if (item.isFinal) {
              if (i > lastProcessedFinalIndex) {
                lastProcessedFinalIndex = i;
                finalBatch = finalBatch ? `${finalBatch} ${chunk}` : chunk;
              }
            } else {
              interimPiece = interimPiece ? `${interimPiece} ${chunk}` : chunk;
            }
          }
          setVoiceInterim(interimPiece);
          if (finalBatch.trim()) {
            applyFinalizedUtterance(finalBatch.trim(), target);
          }
        };

        rec.onerror = (event) => {
          const errCode = event?.error;
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            wantsVoiceLoopRef.current = false;
            setActiveDictation(null);
            setVoiceError(
              'Pristup mikrofonu nije odobren. Omogući mikrofon u pregledniku ili koristi tipkovnični mikrofon unutar polja.'
            );
          } else if (errCode === 'audio-capture') {
            wantsVoiceLoopRef.current = false;
            setActiveDictation(null);
            setVoiceError('Mikrofon nije pronađen na ovom uređaju.');
          }
        };

        rec.onend = () => {
          setVoiceInterim('');

          if (shouldLoop && wantsVoiceLoopRef.current) {
            setTimeout(() => {
              if (wantsVoiceLoopRef.current) {
                try {
                  launchUtterance();
                } catch {
                  wantsVoiceLoopRef.current = false;
                  setActiveDictation(null);
                }
              }
            }, 600);
          } else {
            wantsVoiceLoopRef.current = false;
            setActiveDictation(null);
            voiceRecRef.current = null;
          }
        };

        voiceRecRef.current = rec;
        try {
          rec.start();
        } catch {
          wantsVoiceLoopRef.current = false;
          setActiveDictation(null);
        }
      };

      launchUtterance();
    },
    [activeDictation, applyFinalizedUtterance, stopDictation]
  );

  const resetForm = () => {
    stopDictation();
    setEditingId(null);
    setTitle('');
    setText('');
    setImageDataUrls([]);
    setLinkUrl('');
    setSourceType('voice');
    setPreviousDraft(null);
    setVoiceError(null);
    setFileProgress(null);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (digitalInputRef.current) digitalInputRef.current.value = '';
  };

  const handlePasteLink = async () => {
    try {
      if (navigator.clipboard?.readText) {
        const clip = (await navigator.clipboard.readText()).trim();
        if (clip) {
          setLinkUrl(clip);
          showToast('success', 'Link je zalijepljen!');
          return;
        }
      }
      showToast('error', 'Međuspremnik je prazan ili preglednik ne dopušta automatsko lijepljenje — zalijepi ručno u polje.');
    } catch {
      showToast('error', 'Dodirni polje za link i odaberi „Zalijepi” (Paste).');
    }
  };

  // Multi-photo / screenshot attachment ONLY (zero OCR!)
  const appendNotebookPhotos = useCallback(
    async (files: File[] | FileList) => {
      const list = Array.from(files);
      if (!list.length) return;
      setStatusMessage(null);
      setFileProgress({
        stage: list.length > 1 ? `Prilažem ${list.length} slika uz recept...` : 'Prilažem sliku uz recept...',
        percent: 30,
      });
      try {
        const compressedList: string[] = [];
        for (let i = 0; i < list.length; i++) {
          setFileProgress({
            stage: `Obrađujem sliku ${i + 1} od ${list.length}...`,
            percent: Math.round(((i + 0.5) / list.length) * 100),
          });
          const compressed = await compressNotebookImage(list[i], 0);
          compressedList.push(compressed);
        }
        setImageDataUrls((prev) => [...prev, ...compressedList]);
        if (!titleRef.current.trim() && !textRef.current.trim()) {
          setSourceType('camera');
        }
        showToast(
          'success',
          compressedList.length > 1
            ? `Priloženo je ${compressedList.length} slika uz ovaj recept!`
            : 'Slika stranice iz bilježnice je priložena uz recept!'
        );
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Nije moguće učitati odabranu sliku.');
      } finally {
        setTimeout(() => setFileProgress(null), 600);
      }
    },
    [showToast]
  );

  const handlePhotoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      await appendNotebookPhotos(e.target.files);
    }
    e.target.value = '';
  };

  const handleRotatePhotoAt = async (index: number) => {
    const src = imageDataUrls[index];
    if (!src) return;
    setFileProgress({ stage: 'Zakrećem sliku...', percent: 50 });
    try {
      const rotated = await compressNotebookImage(src, 90);
      setImageDataUrls((prev) => prev.map((item, idx) => (idx === index ? rotated : item)));
      showToast('success', 'Slika je zakrenuta.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Zakretanje slike nije uspjelo.');
    } finally {
      setTimeout(() => setFileProgress(null), 500);
    }
  };

  const handleRemovePhotoAt = (index: number) => {
    setImageDataUrls((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleUndoDraft = () => {
    if (!previousDraft) return;
    setTitle(previousDraft.title);
    setText(previousDraft.text);
    setPreviousDraft(null);
    showToast('success', 'Vraćen je tvoj prethodni tekst.');
  };

  const handleFormatIngredientsWithDashes = () => {
    if (!text.trim()) return;
    setPreviousDraft({ title, text });
    const formatted = formatRecipeIngredientsWithDashes(text);
    setText(formatted);
    showToast('success', 'Sastojci su posloženi s crticama (-) u zasebne retke.');
  };

  // Digital file import (.docx, .txt, .md, .html, .json, or image screenshots attach-only)
  const handleDigitalFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (!files.length) return;
      setStatusMessage(null);

      try {
        // If all dropped/picked files are images, attach ALL of them to the same recipe!
        if (files.every((f) => isImageFile(f))) {
          await appendNotebookPhotos(files);
          return;
        }

        if (files.length === 1) {
          const singleFile = files[0];
          const parsed = await parseDigitalRecipeFile(singleFile, setFileProgress);
          if (parsed.importedRecipes && parsed.importedRecipes.length > 0) {
            const count = await importManyRecipes(parsed.importedRecipes);
            await loadRecipes();
            showToast('success', `Uspješno je uvezeno ${count} recepata u tvoju bilježnicu!`);
          } else {
            setTitle(parsed.title);
            setText(parsed.text);
            if (parsed.imageDataUrl) {
              setImageDataUrls((prev) => [...prev, parsed.imageDataUrl]);
            }
            setSourceType(parsed.sourceType);
            showToast('success', 'Digitalni recept je učitan u obrazac. Slobodno izmijeni naslov ili tekst pa spremi!');
            formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          return;
        }

        // Multiple mixed digital files imported at once
        const batch: Recipe[] = [];
        const now = Date.now();
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          setFileProgress({
            stage: `Obrađujem datoteku ${i + 1} od ${files.length}: ${f.name}`,
            percent: Math.round(((i + 0.5) / files.length) * 100),
          });
          const parsed = await parseDigitalRecipeFile(f);
          if (parsed.importedRecipes?.length) {
            batch.push(...parsed.importedRecipes);
          } else if (parsed.title || parsed.text || parsed.imageDataUrl) {
            const imgs = parsed.imageDataUrl ? [parsed.imageDataUrl] : [];
            batch.push({
              id: createRecipeId(),
              title: parsed.title || f.name.replace(/\.[^.]+$/, ''),
              text: parsed.text,
              imageDataUrl: imgs[0] ?? '',
              imageDataUrls: imgs,
              sourceType: parsed.sourceType,
              createdAt: now + i,
              updatedAt: now + i,
            });
          }
        }
        if (batch.length) {
          const savedCount = await importManyRecipes(batch);
          await loadRecipes();
          showToast('success', `Uvezeno i abecedno složeno ${savedCount} recepata!`);
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Nije moguće pročitati odabranu datoteku.');
      } finally {
        setTimeout(() => setFileProgress(null), 800);
        if (digitalInputRef.current) digitalInputRef.current.value = '';
      }
    },
    [appendNotebookPhotos, loadRecipes, showToast]
  );

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      await handleDigitalFiles(e.dataTransfer.files);
    }
  };

  // Save recipe
  const handleSaveRecipe = async (e: FormEvent) => {
    e.preventDefault();
    stopDictation();
    const cleanTitle = title.trim();
    const cleanText = text.trim();
    const cleanLink = normalizeWebLink(linkUrl);

    if (!cleanTitle) {
      showToast('error', 'Upiši ili izdiktiraj naslov recepta prije spremanja.');
      titleInputRef.current?.focus();
      return;
    }
    if (!cleanText && imageDataUrls.length === 0 && !cleanLink) {
      showToast('error', 'Izdiktiraj/upiši tekst recepta, priloži sliku ili dodaj link.');
      return;
    }

    setIsSaving(true);
    try {
      const existing = editingId ? recipes.find((r) => r.id === editingId) : undefined;
      const now = Date.now();
      const recipe: Recipe = {
        id: existing?.id ?? createRecipeId(),
        title: cleanTitle,
        text: cleanText,
        imageDataUrl: imageDataUrls[0] ?? '',
        imageDataUrls: [...imageDataUrls],
        linkUrl: cleanLink,
        sourceType,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await saveRecipe(recipe);
      const updated = sortRecipesAlphabetically([
        ...recipes.filter((r) => r.id !== recipe.id),
        recipe,
      ]);
      setRecipes(updated);
      resetForm();
      showToast(
        'success',
        existing
          ? `Recept „${recipe.title}” je ažuriran!`
          : `Recept „${recipe.title}” je spremljen i složen po abecednom redu!`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Spremanje nije uspjelo.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditRecipe = (recipe: Recipe) => {
    stopDictation();
    setInlineEditTitleId(null);
    setEditingId(recipe.id);
    setTitle(recipe.title);
    setText(recipe.text);
    setImageDataUrls(getRecipeImages(recipe));
    setLinkUrl(recipe.linkUrl ?? '');
    setSourceType(recipe.sourceType);
    setPreviousDraft(null);
    setStatusMessage(null);
    setActiveTab('unos');
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      titleInputRef.current?.focus();
    }, 150);
  };

  // Inline title rename right next to initial letter badge on saved recipe cards
  const startInlineTitleEdit = (recipe: Recipe) => {
    setInlineEditTitleId(recipe.id);
    setInlineEditTitleValue(recipe.title);
  };

  const cancelInlineTitleEdit = () => {
    setInlineEditTitleId(null);
    setInlineEditTitleValue('');
  };

  const saveInlineTitleEdit = async (recipe: Recipe) => {
    const newTitle = inlineEditTitleValue.trim();
    if (!newTitle) {
      showToast('error', 'Naslov recepta ne može biti prazan.');
      return;
    }
    try {
      const updatedRecipe: Recipe = {
        ...recipe,
        title: newTitle,
        updatedAt: Date.now(),
      };
      await saveRecipe(updatedRecipe);
      setRecipes((prev) =>
        sortRecipesAlphabetically([...prev.filter((r) => r.id !== recipe.id), updatedRecipe])
      );
      if (editingId === recipe.id) {
        setTitle(newTitle);
      }
      setInlineEditTitleId(null);
      setInlineEditTitleValue('');
      showToast('success', `Naslov je promijenjen u „${newTitle}”.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Promjena naslova nije uspjela.');
    }
  };

  const handleDeleteRecipe = async (recipe: Recipe) => {
    try {
      await deleteRecipe(recipe.id);
      setRecipes((prev) => prev.filter((r) => r.id !== recipe.id));
      if (editingId === recipe.id) resetForm();
      if (inlineEditTitleId === recipe.id) cancelInlineTitleEdit();
      setConfirmDeleteId(null);
      showToast('success', `Recept „${recipe.title}” je obrisan iz bilježnice.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Brisanje nije uspjelo.');
    }
  };

  const handleExportRecipes = () => {
    if (!recipes.length) {
      showToast('error', 'Još nema spremljenih recepata za izvoz.');
      return;
    }
    const blob = new Blob([JSON.stringify(recipes, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recepti-biljeznica-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Sigurnosna kopija tvojih recepata je preuzeta.');
  };

  const toggleExpandRecipe = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const availableLetters = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      set.add(getRecipeInitial(r.title));
    }
    return Array.from(set).sort((a, b) => croatianCollator.compare(a, b));
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('hr-HR');
    return recipes.filter((r) => {
      if (activeLetter !== 'ALL' && getRecipeInitial(r.title) !== activeLetter) return false;
      if (!q) return true;
      return (
        r.title.toLocaleLowerCase('hr-HR').includes(q) ||
        r.text.toLocaleLowerCase('hr-HR').includes(q)
      );
    });
  }, [recipes, activeLetter, searchQuery]);

  // Share helpers
  const shareUrl = getShareUrl();
  const shareAppText = `Bok! Evo link za mobilnu aplikaciju Recepti (glasovna kuhinjska bilježnica s mogućnošću prilaganja slike iz bilježnice):\n${shareUrl}\n\nUpute za instalaciju:\n• Android (Chrome): otvori link → ⋮ → „Instaliraj aplikaciju” / „Dodaj na početni zaslon”\n• iPhone (Safari): otvori link → Dijeli → „Dodaj na početni zaslon”`;

  const copyToClipboard = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    }
  };

  const handleNativeShare = async (shareTitle: string, shareText: string, url?: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url });
        return;
      } catch {
        return;
      }
    }
    await copyToClipboard(shareText, 'native');
  };

  const handleShareSingleRecipe = async (recipe: Recipe) => {
    const linkPart = recipe.linkUrl ? `\n${recipe.linkUrl}` : '';
    const content = `Recepti — Moja kuhinjska bilježnica\n${shareUrl}\n\n${recipe.title}${linkPart}\n\n${recipe.text}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: recipe.title, text: content });
        return;
      } catch {
        return;
      }
    }
    await copyToClipboard(content, recipe.id);
    showToast('success', `Recept „${recipe.title}” je kopiran — spreman za WhatsApp, Viber ili e-mail!`);
  };

  const handleTriggerInstall = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }
      return;
    }
    setShowShareModal(true);
  };

  return (
    <>
      <div
        className="kitchen-backdrop"
        style={{ backgroundImage: `url(${kitchenBg})` }}
        aria-hidden="true"
      />
      <div className="kitchen-veil" aria-hidden="true" />

      <div className="app-shell">
        <header className="app-header">
          <div className="brand-group">
            <img
              src="./icon-192.png"
              alt="Ikona aplikacije Recepti s kuhinjskim mikserom i slovima RE"
              className="brand-icon"
              width={64}
              height={64}
            />
            <div>
              <h1 className="brand-title">Recepti</h1>
              <p className="brand-subtitle">Moja topla kuhinjska bilježnica</p>
            </div>
          </div>

          <div className="header-actions">
            {installPrompt && (
              <button
                id="install-pwa-btn"
                type="button"
                className="btn btn-honey btn-sm"
                onClick={() => void handleTriggerInstall()}
              >
                <Smartphone size={17} />
                Instaliraj
              </button>
            )}
            <button
              id="open-share-modal-btn"
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => setShowShareModal(true)}
            >
              <Share2 size={17} />
              Podijeli &amp; Upute
            </button>
          </div>
        </header>

        <main>
          <nav className="main-tabs-bar" aria-label="Odabir prikaza">
            <button
              id="tab-unos-btn"
              type="button"
              className={`main-tab-btn ${activeTab === 'unos' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('unos')}
            >
              <Mic size={18} />
              <span>Unos recepta</span>
            </button>
            <button
              id="tab-zbirka-btn"
              type="button"
              className={`main-tab-btn ${activeTab === 'zbirka' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('zbirka')}
            >
              <BookOpen size={18} />
              <span>Moji recepti</span>
              <span className="tab-count-badge">{recipes.length}</span>
            </button>
          </nav>

          {activeTab === 'unos' && (
          <section className="kitchen-card" aria-label="Unos recepta">
            <div className="section-heading">
              <h2>
                <Mic size={23} />
                Dodaj novi recept (glasovni unos)
              </h2>
            </div>

            {/* HERO VOICE DICTATION PANEL — Primary Input Method */}
            <div className="voice-hero-panel">
              <button
                id="main-voice-btn"
                type="button"
                className={`voice-hero-btn ${activeDictation === 'auto' ? 'dictate-active' : ''}`}
                onClick={() => startDictation('auto')}
              >
                <span className="voice-hero-icon" aria-hidden="true">
                  {activeDictation === 'auto' ? <MicOff size={28} /> : <Mic size={28} />}
                </span>
                <span className="voice-hero-copy">
                  <span className="voice-hero-title">
                    {activeDictation === 'auto'
                      ? 'Zaustavi snimanje (slušam...)'
                      : 'Pokreni glasovni unos recepta'}
                  </span>
                  <span className="voice-hero-sub">
                    {activeDictation === 'auto'
                      ? 'Slobodno govori recept naglas — tekst se odmah upisuje ispod'
                      : 'Prvo reci:\n- naslov\n- sastojke\n- pripremu.'}
                  </span>
                </span>
              </button>

              <p className="voice-hero-hint">
                Savjet: Reci npr. <em>„Bakine palačinke, sastojci: 2 jaja, 300 grama brašna… priprema: umutiti i peći.”</em> Sve ispod možeš ručno izmijeniti.
              </p>

              {!speechSupported && (
                <div className="alert-banner alert-error" role="status" style={{ marginTop: 10, marginBottom: 0 }}>
                  <Mic size={18} style={{ flexShrink: 0 }} />
                  <span>
                    Ovaj preglednik ne podržava izravno snimanje glasa — dodirni polje <strong>Naslov recepta</strong> ili{' '}
                    <strong>Tekst recepta</strong> i koristi ikonu mikrofona na tipkovnici mobitela (ili otvori u Chromeu / Safariju).
                  </span>
                </div>
              )}

              {voiceError && (
                <div className="alert-banner alert-error" role="alert" style={{ marginTop: 10, marginBottom: 0 }}>
                  <X size={18} style={{ flexShrink: 0 }} />
                  <span>{voiceError}</span>
                </div>
              )}

              {activeDictation && (
                <div className="voice-live-interim" aria-live="polite" style={{ marginTop: 10, marginBottom: 0 }}>
                  {voiceInterim
                    ? `Slušam: „${voiceInterim}”`
                    : activeDictation === 'title'
                    ? 'Slušam novi naslov recepta...'
                    : activeDictation === 'body'
                    ? 'Slušam tekst recepta...'
                    : 'Slušam — reci naslov ili sastojke i pripremu...'}
                </div>
              )}
            </div>

            {fileProgress && (
              <div className="ocr-banner" role="status" aria-live="polite">
                <div className="ocr-banner-top">
                  <span className="ocr-banner-stage">
                    <Loader2 size={17} className="spin-icon" />
                    {fileProgress.stage}
                  </span>
                  <span>{fileProgress.percent}%</span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, Math.max(8, fileProgress.percent))}%` }}
                  />
                </div>
              </div>
            )}

            {statusMessage && (
              <div
                className={`alert-banner ${statusMessage.type === 'success' ? 'alert-success' : 'alert-error'}`}
                role={statusMessage.type === 'error' ? 'alert' : 'status'}
              >
                {statusMessage.type === 'success' ? <Check size={18} /> : <X size={18} />}
                <span>{statusMessage.text}</span>
              </div>
            )}

            {/* Main Editable Digital Recipe Form */}
            <form ref={formRef} className="notebook-form" onSubmit={(e) => void handleSaveRecipe(e)}>
              {editingId && (
                <div className="editing-chip">
                  <Edit3 size={14} />
                  Uređuješ postojeći recept
                </div>
              )}

              {/* 1. Bold Editable Title */}
              <div className="field-group">
                <label className="field-label" htmlFor="recipe-title-input">
                  <span>1. Naslov recepta</span>
                  <span className="field-hint">Podebljan · slaže se abecedno A–Ž</span>
                </label>
                <div className="title-input-wrap">
                  <input
                    ref={titleInputRef}
                    id="recipe-title-input"
                    type="text"
                    className="notebook-title-input"
                    placeholder="Upiši ili izdiktiraj naslov recepta..."
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={200}
                  />
                  <div className="title-inline-actions">
                    {title && (
                      <button
                        id="clear-title-btn"
                        type="button"
                        className="title-action-btn"
                        onClick={() => {
                          setTitle('');
                          titleInputRef.current?.focus();
                        }}
                        title="Očisti naslov"
                        aria-label="Očisti naslov"
                      >
                        <X size={16} />
                      </button>
                    )}
                    <button
                      id="dictate-title-btn"
                      type="button"
                      className={`title-action-btn title-mic-btn ${activeDictation === 'title' ? 'dictate-active' : ''}`}
                      onClick={() => startDictation('title')}
                      title="Izdiktiraj naslov recepta"
                      aria-label="Izdiktiraj naslov recepta"
                    >
                      {activeDictation === 'title' ? <MicOff size={16} /> : <Mic size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Editable Recipe Text */}
              <div className="field-group">
                <label className="field-label" htmlFor="recipe-text-input">
                  <span>2. Tekst recepta (sastojci i priprema)</span>
                  <span className="field-hint">Slobodno uredi ili dopiši</span>
                </label>

                <div className="editor-toolbar" aria-label="Pomoćni alati za uređivanje teksta">
                  <div className="toolbar-group">
                    <button
                      id="dictate-btn"
                      type="button"
                      className={`btn btn-sm ${activeDictation === 'body' ? 'dictate-active' : 'btn-primary'}`}
                      style={{ minHeight: 30, padding: '4px 10px', fontSize: '0.8rem' }}
                      onClick={() => startDictation('body')}
                    >
                      {activeDictation === 'body' ? <MicOff size={13} /> : <Mic size={13} />}
                      {activeDictation === 'body' ? 'Zaustavi' : 'Diktiraj u tekst'}
                    </button>
                    {text.trim() && (
                      <button
                        id="format-ingredients-btn"
                        type="button"
                        className="btn btn-soft btn-sm"
                        style={{ minHeight: 30, padding: '4px 10px', fontSize: '0.8rem' }}
                        onClick={handleFormatIngredientsWithDashes}
                        title="Posloži sastojke s crticom (-) na početku svakog retka i pretvori brojeve u brojke"
                      >
                        <List size={13} />
                        Sastojci s crticama (-)
                      </button>
                    )}
                    {previousDraft && (
                      <button
                        id="undo-draft-btn"
                        type="button"
                        className="btn btn-soft btn-sm"
                        style={{ minHeight: 30, padding: '4px 10px', fontSize: '0.8rem' }}
                        onClick={handleUndoDraft}
                      >
                        <Undo2 size={13} />
                        Vrati prethodni tekst
                      </button>
                    )}
                    {text && (
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        style={{ minHeight: 30, padding: '4px 10px', fontSize: '0.8rem' }}
                        onClick={() => {
                          setPreviousDraft({ title, text });
                          setText('');
                          textInputRef.current?.focus();
                        }}
                      >
                        Očisti tekst
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  ref={textInputRef}
                  id="recipe-text-input"
                  className="notebook-textarea"
                  placeholder={'Sastojci:\n- 2 jaja\n- 300 g brašna\n...\n\nPriprema:\nUmutiti pjenasto i peći na vrućoj tavi.'}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={30000}
                />
              </div>

              {/* 3. Optional Multi-Photo / Screenshot Attachment (Camera strictly attaches photo — NO OCR!) */}
              <div className="photo-attach-panel" id="photo-attach-panel">
                <div className="photo-attach-header">
                  <div>
                    <p className="photo-attach-title">
                      <Camera size={18} />
                      3. Slika stranice iz bilježnice (po želji)
                    </p>
                    <p className="photo-attach-sub">
                      Uslikaj ili dodaj jednu ili više slika / screenshotova kako bi ostali trajno priloženi uz ovaj recept.
                    </p>
                  </div>
                </div>

                <input
                  ref={cameraInputRef}
                  id="camera-file-input"
                  className="visually-hidden-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handlePhotoFileChange(e)}
                />
                <input
                  ref={galleryInputRef}
                  id="gallery-file-input"
                  className="visually-hidden-input"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handlePhotoFileChange(e)}
                />

                {imageDataUrls.length > 0 && (
                  <div className="attached-photos-grid" id="attached-photos-grid">
                    {imageDataUrls.map((src, idx) => (
                      <div key={`${idx}-${src.slice(0, 32)}`} className="attached-photo-tile">
                        <button
                          type="button"
                          className="photo-preview-thumb-btn"
                          style={{ width: '100%' }}
                          onClick={() =>
                            setLightbox({
                              images: imageDataUrls,
                              index: idx,
                              title: title.trim() || 'Slika iz bilježnice',
                            })
                          }
                          title={`Povećaj sliku ${idx + 1}`}
                        >
                          <img
                            src={src}
                            alt={`Priložena slika ${idx + 1}`}
                            className="attached-photo-tile-thumb"
                          />
                        </button>
                        <div className="attached-photo-tile-actions">
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            style={{ minHeight: 30, padding: '4px 8px' }}
                            onClick={() => void handleRotatePhotoAt(idx)}
                            title="Zakreni 90°"
                            aria-label={`Zakreni sliku ${idx + 1} za 90 stupnjeva`}
                          >
                            <RotateCw size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            style={{ minHeight: 30, padding: '4px 8px' }}
                            onClick={() =>
                              setLightbox({
                                images: imageDataUrls,
                                index: idx,
                                title: title.trim() || 'Slika iz bilježnice',
                              })
                            }
                            title="Povećaj"
                            aria-label={`Povećaj sliku ${idx + 1}`}
                          >
                            <ZoomIn size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            style={{ minHeight: 30, padding: '4px 8px' }}
                            onClick={() => handleRemovePhotoAt(idx)}
                            title="Ukloni"
                            aria-label={`Ukloni sliku ${idx + 1}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="photo-attach-buttons">
                  <label
                    id="camera-capture-label"
                    htmlFor="camera-file-input"
                    className="btn btn-soft btn-sm"
                    style={{ cursor: 'pointer' }}
                  >
                    <Camera size={16} style={{ color: 'var(--terracotta)' }} />
                    Uslikaj stranicu
                  </label>
                  <button
                    id="gallery-attach-btn"
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => galleryInputRef.current?.click()}
                  >
                    <ImageIcon size={16} style={{ color: 'var(--honey-dark)' }} />
                    {imageDataUrls.length > 0 ? 'Dodaj još slika iz mobitela' : 'Odaberi sliku iz mobitela'}
                  </button>
                </div>
              </div>

              {/* 4. Optional YouTube / Web Link */}
              <div className="link-attach-panel" id="link-attach-panel">
                <label className="field-label" htmlFor="recipe-link-input" style={{ marginBottom: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Link2 size={16} style={{ color: 'var(--terracotta)' }} />
                    4. Video ili web link (YouTube, web adresa — po želji)
                  </span>
                </label>
                <div className="link-input-row">
                  <input
                    id="recipe-link-input"
                    type="url"
                    className="link-url-input"
                    placeholder="https://www.youtube.com/watch?v=... ili web adresa recepta"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    maxLength={1000}
                  />
                  <button
                    id="paste-link-btn"
                    type="button"
                    className="btn btn-honey btn-sm"
                    onClick={() => void handlePasteLink()}
                  >
                    <ClipboardPaste size={15} />
                    Zalijepi link
                  </button>
                  {linkUrl && (
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => setLinkUrl('')}
                      aria-label="Ukloni link"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              </div>

              <div className="form-actions">
                <button
                  id="save-recipe-btn"
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSaving}
                >
                  <Save size={18} />
                  {editingId ? 'Spremi promjene' : 'Spremi recept'}
                </button>

                {(title || text || imageDataUrls.length > 0 || linkUrl || editingId) && (
                  <button
                    id="clear-form-btn"
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={resetForm}
                  >
                    <X size={15} />
                    {editingId ? 'Odustani' : 'Očisti'}
                  </button>
                )}
              </div>
            </form>

            {/* Compact Drag-and-Drop Bar for Existing Digital Recipes */}
            <div
              id="digital-dropzone"
              className={`digital-import-strip ${isDragging ? 'is-dragging' : ''}`}
              role="button"
              tabIndex={0}
              aria-label="Uvezi gotovi digitalni recept s uređaja"
              onClick={() => digitalInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  digitalInputRef.current?.click();
                }
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={(e) => void handleDrop(e)}
            >
              <FolderUp size={19} style={{ color: 'var(--honey-dark)', flexShrink: 0 }} />
              <span>
                Imaš gotovi digitalni recept? <strong>Povuci ovdje ili odaberi</strong> (Word .docx, .txt, .json ili sliku)
              </span>
              <input
                ref={digitalInputRef}
                id="digital-file-input"
                className="visually-hidden-input"
                type="file"
                accept="image/*,.txt,.md,.docx,.json,.html,.htm"
                multiple
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleDigitalFiles(e.target.files);
                  }
                }}
              />
            </div>
          </section>
          )}

          {activeTab === 'zbirka' && (
          <section className="kitchen-card" aria-label="Zbirka recepata">
            {statusMessage && (
              <div
                className={`alert-banner ${statusMessage.type === 'success' ? 'alert-success' : 'alert-error'}`}
                role={statusMessage.type === 'error' ? 'alert' : 'status'}
              >
                {statusMessage.type === 'success' ? <Check size={18} /> : <X size={18} />}
                <span>{statusMessage.text}</span>
              </div>
            )}

            <div
              className={
                fontScale === 1 ? 'large-recipes' : fontScale === 2 ? 'xlarge-recipes' : ''
              }
            >
              <div className="section-heading">
                <h2>
                  <BookOpen size={22} />
                  Recepti po abecedi (A–Ž)
                </h2>
                <span className="count-pill" id="recipes-count-badge">
                  {recipes.length}{' '}
                  {recipes.length === 1
                    ? 'recept'
                    : recipes.length >= 2 && recipes.length <= 4
                    ? 'recepta'
                    : 'recepata'}
                </span>
              </div>

              {recipes.length > 0 && (
                <>
                  <div className="recipes-toolbar">
                    <div className="search-box">
                      <Search size={18} className="search-icon" />
                      <input
                        id="search-recipes-input"
                        type="search"
                        className="search-input"
                        placeholder="Pretraži po naslovu ili sastojku..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          className="search-clear-btn"
                          onClick={() => setSearchQuery('')}
                          aria-label="Očisti pretragu"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    <button
                      id="toggle-large-font-btn"
                      type="button"
                      className={`btn btn-sm ${fontScale > 0 ? 'btn-honey' : 'btn-soft'}`}
                      onClick={() => setFontScale((v) => ((v + 1) % 3) as 0 | 1 | 2)}
                    >
                      <Type size={16} />
                      {fontScale === 0
                        ? 'Veća slova'
                        : fontScale === 1
                        ? 'Još veća slova'
                        : 'Normalna slova'}
                    </button>

                    <button
                      id="export-recipes-btn"
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={handleExportRecipes}
                      title="Spremi sigurnosnu kopiju svih recepata"
                    >
                      <Download size={15} />
                      Spremi kopiju
                    </button>
                  </div>

                  {availableLetters.length > 1 && (
                    <nav className="alphabet-bar" aria-label="Filter po početnom slovu">
                      <button
                        type="button"
                        className={`alpha-pill ${activeLetter === 'ALL' ? 'is-active' : ''}`}
                        onClick={() => setActiveLetter('ALL')}
                      >
                        Sve
                      </button>
                      {availableLetters.map((letter) => (
                        <button
                          key={letter}
                          type="button"
                          className={`alpha-pill ${activeLetter === letter ? 'is-active' : ''}`}
                          onClick={() => setActiveLetter(letter)}
                        >
                          {letter}
                        </button>
                      ))}
                    </nav>
                  )}
                </>
              )}

              {isLoadingRecipes ? (
                <div className="empty-state">
                  <Loader2 size={28} className="spin-icon" style={{ color: 'var(--terracotta)' }} />
                  <p style={{ marginTop: 10 }}>Otvaram tvoju kuhinjsku bilježnicu...</p>
                </div>
              ) : recipes.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">
                    <Mic size={30} />
                  </div>
                  <h3>Tvoja bilježnica je još prazna</h3>
                  <p>
                    Klikni <strong>„Pokreni glasovni unos recepta”</strong> na vrhu, izdiktiraj naslov i
                    sastojke, po želji priloži fotografiju stranice iz bilježnice i spremi! Svi recepti
                    automatski se slažu po abecedi (A–Ž).
                  </p>
                </div>
              ) : filteredRecipes.length === 0 ? (
                <div className="empty-state">
                  <h3>Nema pronađenih recepata</h3>
                  <p>Pokušaj promijeniti riječ pretrage ili odabrati „Sve” na abecednoj traci.</p>
                </div>
              ) : (
                <div className="recipes-list" id="recipes-list">
                  {filteredRecipes.map((recipe) => {
                    const isExpanded = expandedIds.has(recipe.id);
                    const isLong = recipe.text.split('\n').length > 6 || recipe.text.length > 340;
                    const initial = getRecipeInitial(recipe.title);
                    const isRenamingInline = inlineEditTitleId === recipe.id;
                    const recipeImages = getRecipeImages(recipe);

                    return (
                      <article key={recipe.id} className="recipe-card" data-recipe-title={recipe.title}>
                        <div className="recipe-card-header">
                          <div className="recipe-title-row" style={{ flex: 1 }}>
                            <span className="initial-badge" aria-hidden="true">
                              {initial}
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              {isRenamingInline ? (
                                <div className="inline-title-edit-row">
                                  <input
                                    id="inline-title-edit-input"
                                    type="text"
                                    className="inline-title-edit-input"
                                    value={inlineEditTitleValue}
                                    onChange={(e) => setInlineEditTitleValue(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void saveInlineTitleEdit(recipe);
                                      } else if (e.key === 'Escape') {
                                        cancelInlineTitleEdit();
                                      }
                                    }}
                                    autoFocus
                                    maxLength={200}
                                  />
                                  <button
                                    id="save-inline-title-btn"
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => void saveInlineTitleEdit(recipe)}
                                    aria-label="Spremi novi naslov"
                                  >
                                    <Check size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-soft btn-sm"
                                    onClick={cancelInlineTitleEdit}
                                    aria-label="Odustani od promjene naslova"
                                  >
                                    <X size={15} />
                                  </button>
                                </div>
                              ) : (
                                <div className="recipe-title-with-edit">
                                  <h3
                                    className="recipe-card-title"
                                    onClick={() => startInlineTitleEdit(recipe)}
                                    title="Dodirni za brzu promjenu naslova"
                                  >
                                    {recipe.title}
                                  </h3>
                                  <button
                                    type="button"
                                    className="inline-rename-btn"
                                    onClick={() => startInlineTitleEdit(recipe)}
                                    title="Promijeni naslov recepta"
                                    aria-label={`Promijeni naslov recepta ${recipe.title}`}
                                  >
                                    <Edit3 size={14} />
                                  </button>
                                </div>
                              )}
                              <div className="recipe-card-meta">
                                <span className="source-badge">
                                  {recipe.sourceType === 'voice' ? (
                                    <Mic size={12} />
                                  ) : recipeImages.length > 0 ? (
                                    <ImageIcon size={12} />
                                  ) : (
                                    <FileText size={12} />
                                  )}
                                  {getSourceLabel(recipe.sourceType)}
                                </span>
                                <span>{formatDateHr(recipe.updatedAt)}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="recipe-card-body">
                          <p
                            className={`recipe-text-sheet ${
                              isLong && !isExpanded ? 'recipe-text-clamped' : ''
                            }`}
                          >
                            {recipe.text || '(Recept je spremljen sa slikom iz bilježnice.)'}
                          </p>

                          {recipeImages.length > 0 && (
                            <div
                              className={`recipe-photos-gallery ${
                                recipeImages.length === 1 ? 'is-single' : ''
                              }`}
                            >
                              {recipeImages.map((imgSrc, imgIdx) => (
                                <button
                                  key={`${recipe.id}-img-${imgIdx}`}
                                  type="button"
                                  className="recipe-photo-card"
                                  onClick={() =>
                                    setLightbox({
                                      images: recipeImages,
                                      index: imgIdx,
                                      title: recipe.title,
                                    })
                                  }
                                  title="Otvori sliku iz bilježnice"
                                >
                                  <img
                                    src={imgSrc}
                                    alt={`Slika ${imgIdx + 1} recepta ${recipe.title}`}
                                  />
                                  <span className="recipe-photo-caption">
                                    <ZoomIn size={12} />
                                    {recipeImages.length > 1 ? `Slika ${imgIdx + 1}` : 'Bilježnica'}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {recipe.linkUrl && (
                          <div className="recipe-link-row">
                            <a
                              href={recipe.linkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-honey btn-sm"
                            >
                              <ExternalLink size={14} />
                              {isYouTubeUrl(recipe.linkUrl) ? 'Otvori YouTube video' : 'Otvori web link'}
                            </a>
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => void copyToClipboard(recipe.linkUrl || '', `link-${recipe.id}`)}
                            >
                              {copiedKey === `link-${recipe.id}` ? <Check size={14} /> : <Copy size={14} />}
                              {copiedKey === `link-${recipe.id}` ? 'Kopirano!' : 'Kopiraj link'}
                            </button>
                          </div>
                        )}

                        {(() => {
                          const ingredientIcons = extractMatchedIngredientIcons(recipe.title, recipe.text);
                          if (!ingredientIcons.length) return null;
                          return (
                            <div className="ingredient-icons-row" aria-label="Sastojci u receptu">
                              {ingredientIcons.map((ing) => (
                                <span key={ing.id} className="ingredient-icon-chip" title={ing.label}>
                                  <img
                                    src={ing.src}
                                    alt={ing.label}
                                    className="ingredient-icon-img"
                                    width={32}
                                    height={32}
                                    loading="lazy"
                                  />
                                </span>
                              ))}
                            </div>
                          );
                        })()}

                        <div className="recipe-card-footer">
                          <div className="recipe-footer-left">
                            {isLong && (
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => toggleExpandRecipe(recipe.id)}
                              >
                                {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                {isExpanded ? 'Sažmi' : 'Prikaži cijeli recept'}
                              </button>
                            )}
                          </div>

                          <div className="recipe-footer-right">
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => void handleShareSingleRecipe(recipe)}
                            >
                              <Send size={14} />
                              {copiedKey === recipe.id ? 'Kopirano!' : 'Pošalji'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-honey btn-sm"
                              onClick={() => handleEditRecipe(recipe)}
                            >
                              <Edit3 size={14} />
                              Uredi
                            </button>
                            {confirmDeleteId === recipe.id ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => void handleDeleteRecipe(recipe)}
                                >
                                  Potvrdi
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-soft btn-sm"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Ne
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-danger-soft btn-sm"
                                onClick={() => setConfirmDeleteId(recipe.id)}
                                aria-label={`Obriši recept ${recipe.title}`}
                              >
                                <Trash2 size={14} />
                                Obriši
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
          )}
        </main>

        <footer className="app-footer">
          Recepti · Svi recepti i slike čuvaju se privatno na tvom uređaju
        </footer>
      </div>

      {/* Share & Install Instructions Modal */}
      {showShareModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-modal-title"
          onClick={() => setShowShareModal(false)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 id="share-modal-title">Podijeli i instaliraj Recepte</h3>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setShowShareModal(false)}
                aria-label="Zatvori"
              >
                <X size={19} />
              </button>
            </div>

            <p style={{ margin: '0 0 10px', fontSize: '0.93rem', color: 'var(--cocoa-soft)' }}>
              Pošalji link i kratke upute obitelji i prijateljima putem WhatsAppa, Vibera ili e-maila:
            </p>

            <div className="share-buttons-grid">
              <a
                id="share-whatsapp-link"
                className="btn btn-whatsapp"
                href={`https://wa.me/?text=${encodeURIComponent(shareAppText)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={18} />
                WhatsApp
              </a>
              <a
                id="share-viber-link"
                className="btn btn-viber"
                href={`viber://forward?text=${encodeURIComponent(shareAppText)}`}
              >
                <Send size={18} />
                Viber
              </a>
              <a
                id="share-email-link"
                className="btn btn-primary"
                href={`mailto:?subject=${encodeURIComponent(
                  'Aplikacija Recepti — Moja kuhinjska bilježnica'
                )}&body=${encodeURIComponent(shareAppText)}`}
              >
                <Mail size={18} />
                E-mail
              </a>
              <button
                id="copy-share-btn"
                type="button"
                className="btn btn-honey"
                onClick={() => void copyToClipboard(shareAppText, 'share-msg')}
              >
                {copiedKey === 'share-msg' ? <Check size={18} /> : <Copy size={18} />}
                {copiedKey === 'share-msg' ? 'Kopirano!' : 'Kopiraj poruku'}
              </button>
            </div>

            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                className="btn btn-soft"
                style={{ width: '100%', marginBottom: 14 }}
                onClick={() =>
                  void handleNativeShare('Recepti — Moja kuhinjska bilježnica', shareAppText, shareUrl)
                }
              >
                <Share2 size={17} />
                Ostali načini dijeljenja na mobitelu
              </button>
            )}

            <div className="share-preview-box">{shareAppText}</div>

            <div className="install-guide-list">
              <div className="install-guide-card">
                <h4>
                  <Smartphone size={17} style={{ color: 'var(--sage)' }} />
                  Android (Chrome)
                </h4>
                <ol>
                  <li>Otvori link aplikacije u pregledniku Chrome.</li>
                  <li>Dodirni gumb <strong>„Instaliraj”</strong> ili izbornik <strong>⋮</strong> gore desno.</li>
                  <li>Odaberi <strong>„Instaliraj aplikaciju”</strong> ili <strong>„Dodaj na početni zaslon”</strong>.</li>
                </ol>
              </div>

              <div className="install-guide-card">
                <h4>
                  <Smartphone size={17} style={{ color: 'var(--terracotta)' }} />
                  iPhone i iPad (Safari)
                </h4>
                <ol>
                  <li>Otvori link u pregledniku Safari.</li>
                  <li>Dodirni ikonu <strong>Dijeli</strong> (kvadrat sa strelicom prema gore) na dnu ekrana.</li>
                  <li>Odaberi <strong>„Dodaj na početni zaslon”</strong> i potvrdi s <strong>„Dodaj”</strong>.</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Image Notebook Photo Lightbox */}
      {lightbox && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Slika stranice iz bilježnice"
          onClick={() => setLightbox(null)}
        >
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightbox.images[lightbox.index]}
              alt={`${lightbox.title} (${lightbox.index + 1}/${lightbox.images.length})`}
              className="lightbox-img"
            />
            <div className="lightbox-bar">
              {lightbox.images.length > 1 && (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + prev.images.length) % prev.images.length,
                          }
                        : null
                    )
                  }
                  aria-label="Prethodna slika"
                >
                  <ChevronLeft size={16} />
                </button>
              )}
              <span>
                {lightbox.title}
                {lightbox.images.length > 1
                  ? ` (${lightbox.index + 1}/${lightbox.images.length})`
                  : ''}
              </span>
              {lightbox.images.length > 1 && (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index + 1) % prev.images.length,
                          }
                        : null
                    )
                  }
                  aria-label="Sljedeća slika"
                >
                  <ChevronRight size={16} />
                </button>
              )}
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setLightbox(null)}
              >
                <X size={15} />
                Zatvori
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
