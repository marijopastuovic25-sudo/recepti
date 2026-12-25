import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  FileText,
  FolderUp,
  Image as ImageIcon,
  Loader2,
  Mail,
  MessageCircle,
  RotateCw,
  Save,
  Search,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Video,
  X,
  ZoomIn,
} from 'lucide-react';
import kitchenBg from './assets/kitchen-bg.webp';
import {
  createRecipeId,
  croatianCollator,
  deleteRecipe,
  getAllRecipes,
  getRecipeInitial,
  importManyRecipes,
  saveRecipe,
  sortRecipesAlphabetically,
} from './utils/recipeDb';
import type { Recipe, RecipeSourceType } from './utils/recipeDb';
import {
  compressNotebookImage,
  parseDigitalRecipeFile,
  recognizeNotebookImage,
} from './utils/ocrAndFiles';
import type { OcrProgressInfo } from './utils/ocrAndFiles';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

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
  if (sourceType === 'camera') return 'Iz bilježnice';
  if (sourceType === 'upload') return 'Uvezeno';
  return 'Ručno upisano';
}

export default function App() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [isLoadingRecipes, setIsLoadingRecipes] = useState(true);

  // Form / notebook editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [sourceType, setSourceType] = useState<RecipeSourceType>('manual');
  const [isDragging, setIsDragging] = useState(false);

  // OCR / status state
  const [ocrProgress, setOcrProgress] = useState<OcrProgressInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Saved recipes view state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLetter, setActiveLetter] = useState<string>('ALL');
  const [largeFont, setLargeFont] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modals & PWA install
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Live webcam modal
  const [showWebcam, setShowWebcam] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const digitalInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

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
      setStatusMessage({
        type: 'success',
        text: 'Aplikacija Recepti je uspješno instalirana na uređaj!',
      });
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Stop webcam stream cleanly when modal closes or unmounts
  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!showWebcam) {
      stopWebcam();
      return;
    }
    let cancelled = false;
    setWebcamError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setWebcamError('Kamera uživo nije podržana u ovom pregledniku. Koristi gumb „Uslikaj recept kamerom”.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWebcamError('Nije odobren pristup kameri ili kamera nije dostupna na uređaju.');
        }
      });

    return () => {
      cancelled = true;
      stopWebcam();
    };
  }, [showWebcam, stopWebcam]);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setStatusMessage({ type, text: message });
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setText('');
    setImageDataUrl('');
    setSourceType('manual');
    setOcrProgress(null);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (digitalInputRef.current) digitalInputRef.current.value = '';
  };

  const processNotebookPhoto = useCallback(
    async (source: File | Blob | string, nextSourceType: RecipeSourceType, rotationDeg = 0) => {
      setStatusMessage(null);
      setOcrProgress({ stage: 'Pripremam fotografiju bilježnice...', percent: 5 });
      try {
        const compressed = await compressNotebookImage(source, rotationDeg);
        setImageDataUrl(compressed);
        setSourceType(nextSourceType);

        const parsed = await recognizeNotebookImage(compressed, title.trim() || 'Recept iz bilježnice', setOcrProgress);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.text) {
          setText(parsed.text);
        } else if (!text.trim()) {
          showToast(
            'success',
            'Slika bilježnice je priložena! Ako je rukopis slabije vidljiv, zakrenite sliku ili slobodno dopišite tekst.'
          );
          return;
        }
        showToast(
          'success',
          'Recept je pročitan iz bilježnice i spreman za pregled! Originalna slika ostaje sačuvana uz recept.'
        );
      } catch (err) {
        showToast(
          'error',
          err instanceof Error
            ? err.message
            : 'Nije uspjelo čitanje slike. Slika je sačuvana pa možete ručno upisati recept.'
        );
      } finally {
        setTimeout(() => setOcrProgress(null), 900);
      }
    },
    [showToast, text, title]
  );

  const handleCameraInput = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processNotebookPhoto(file, 'camera', 0);
    e.target.value = '';
  };

  const handleCaptureFromWebcam = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setShowWebcam(false);
    await processNotebookPhoto(dataUrl, 'camera', 0);
  };

  const handleRotateAndReread = async () => {
    if (!imageDataUrl) return;
    await processNotebookPhoto(imageDataUrl, sourceType === 'manual' ? 'camera' : sourceType, 90);
  };

  const handleTrySamplePhoto = async () => {
    setStatusMessage(null);
    setOcrProgress({ stage: 'Učitavam primjer stranice iz bilježnice...', percent: 5 });
    try {
      const response = await fetch('./primjer-rukopisa.jpg');
      if (!response.ok) throw new Error('Primjer rukopisa nije pronađen.');
      const blob = await response.blob();
      await processNotebookPhoto(blob, 'camera', 0);
    } catch (err) {
      setOcrProgress(null);
      showToast('error', err instanceof Error ? err.message : 'Greška pri učitavanju primjera.');
    }
  };

  const handleDigitalFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (!files.length) return;
      setStatusMessage(null);

      try {
        if (files.length === 1) {
          const parsed = await parseDigitalRecipeFile(files[0], setOcrProgress);
          if (parsed.importedRecipes && parsed.importedRecipes.length > 0) {
            const count = await importManyRecipes(parsed.importedRecipes);
            await loadRecipes();
            showToast('success', `Uspješno je uvezeno ${count} recepata u tvoju bilježnicu!`);
          } else {
            setTitle(parsed.title);
            setText(parsed.text);
            setImageDataUrl(parsed.imageDataUrl);
            setSourceType(parsed.sourceType);
            showToast(
              'success',
              parsed.imageDataUrl
                ? 'Slika recepta je učitana i pretvorena u tekst. Provjeri i spremi recept!'
                : 'Digitalni recept je učitan u obrazac. Provjeri naslov i tekst pa klikni „Spremi recept”.'
            );
          }
          return;
        }

        // Multiple digital files dropped at once: parse and save directly!
        let savedCount = 0;
        const batch: Recipe[] = [];
        const now = Date.now();
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          setOcrProgress({
            stage: `Obrađujem datoteku ${i + 1} od ${files.length}: ${f.name}`,
            percent: Math.round(((i + 0.5) / files.length) * 100),
          });
          const parsed = await parseDigitalRecipeFile(f);
          if (parsed.importedRecipes?.length) {
            batch.push(...parsed.importedRecipes);
          } else if (parsed.title || parsed.text || parsed.imageDataUrl) {
            batch.push({
              id: createRecipeId(),
              title: parsed.title || f.name,
              text: parsed.text,
              imageDataUrl: parsed.imageDataUrl,
              sourceType: parsed.sourceType,
              createdAt: now + i,
              updatedAt: now + i,
            });
          }
        }
        if (batch.length) {
          savedCount = await importManyRecipes(batch);
          await loadRecipes();
          showToast('success', `Uvezeno i abecedno složeno ${savedCount} recepata!`);
        }
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Nije moguće pročitati odabranu datoteku.'
        );
      } finally {
        setTimeout(() => setOcrProgress(null), 900);
        if (digitalInputRef.current) digitalInputRef.current.value = '';
      }
    },
    [loadRecipes, showToast]
  );

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      await handleDigitalFiles(e.dataTransfer.files);
    }
  };

  const handleSaveRecipe = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanText = text.trim();

    if (!cleanTitle) {
      showToast('error', 'Upiši naslov recepta prije spremanja.');
      return;
    }
    if (!cleanText && !imageDataUrl) {
      showToast('error', 'Upiši tekst recepta ili priloži fotografiju iz bilježnice.');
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
        imageDataUrl,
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
    setEditingId(recipe.id);
    setTitle(recipe.title);
    setText(recipe.text);
    setImageDataUrl(recipe.imageDataUrl);
    setSourceType(recipe.sourceType);
    setStatusMessage(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDeleteRecipe = async (recipe: Recipe) => {
    try {
      await deleteRecipe(recipe.id);
      setRecipes((prev) => prev.filter((r) => r.id !== recipe.id));
      if (editingId === recipe.id) resetForm();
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

  // Croatian alphabetical letters present among saved recipes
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
  const shareAppText = `Bok! Evo link za mobilnu aplikaciju Recepti (kuhinjska bilježnica za slikanje ručno pisanih recepata):\n${shareUrl}\n\nUpute za instalaciju:\n• Android (Chrome): otvori link → ⋮ → „Instaliraj aplikaciju” / „Dodaj na početni zaslon”\n• iPhone (Safari): otvori link → Dijeli → „Dodaj na početni zaslon”`;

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
        // User cancelled share sheet
        return;
      }
    }
    await copyToClipboard(url ? `${shareText}` : shareText, 'native');
  };

  const handleShareSingleRecipe = async (recipe: Recipe) => {
    const content = `${recipe.title}\n\n${recipe.text}\n\n— Spremljeno u aplikaciji Recepti: ${shareUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: recipe.title, text: content });
        return;
      } catch {
        return;
      }
    }
    await copyToClipboard(content, recipe.id);
    showToast('success', `Tekst recepta „${recipe.title}” je kopiran — spreman za WhatsApp, Viber ili e-mail!`);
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
          <section className="kitchen-card" aria-label="Unos i popis recepata">
            <div className="section-heading">
              <h2>
                <Camera size={23} />
                Dodaj recept iz bilježnice
              </h2>
              <button
                id="try-sample-btn"
                type="button"
                className="btn btn-honey btn-sm"
                onClick={() => void handleTrySamplePhoto()}
                disabled={Boolean(ocrProgress)}
              >
                <Sparkles size={15} />
                Isprobaj primjer rukopisa
              </button>
            </div>

            <div className="capture-grid">
              {/* Camera capture card */}
              <div className="camera-box">
                <label id="camera-capture-label" htmlFor="camera-file-input" className="camera-primary-label">
                  <span className="camera-icon-ring" aria-hidden="true">
                    <Camera size={28} />
                  </span>
                  <span className="camera-title">Uslikaj recept kamerom</span>
                  <span className="camera-hint">
                    Slikaj stranicu iz papirnate bilježnice i pretvori rukopis u čitki tekst
                  </span>
                </label>
                <input
                  ref={cameraInputRef}
                  id="camera-file-input"
                  className="visually-hidden-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleCameraInput(e)}
                />
                <div className="camera-sub-actions">
                  <button
                    id="live-webcam-btn"
                    type="button"
                    className="camera-link-btn"
                    onClick={() => setShowWebcam(true)}
                  >
                    <Video size={14} />
                    Kamera uživo
                  </button>
                </div>
              </div>

              {/* Drag and Drop digital recipes card */}
              <div
                id="digital-dropzone"
                className={`dropzone-box ${isDragging ? 'is-dragging' : ''}`}
                role="button"
                tabIndex={0}
                aria-label="Povuci digitalni recept ili odaberi datoteku s uređaja"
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
                <span className="dropzone-icon-ring" aria-hidden="true">
                  <FolderUp size={28} />
                </span>
                <span className="dropzone-title">Povuci digitalni recept</span>
                <span className="dropzone-hint">
                  Ili dodirni za odabir iz dokumenata (My Documents) ili s mobitela
                </span>
                <span className="dropzone-formats">Slike · Word (.docx) · .txt · .json</span>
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
            </div>

            {ocrProgress && (
              <div className="ocr-banner" role="status" aria-live="polite">
                <div className="ocr-banner-top">
                  <span className="ocr-banner-stage">
                    <Loader2 size={17} className="spin-icon" />
                    {ocrProgress.stage}
                  </span>
                  <span>{ocrProgress.percent}%</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(4, ocrProgress.percent))}%` }} />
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

            {/* Paper-notebook style form */}
            <form ref={formRef} className="notebook-form" onSubmit={(e) => void handleSaveRecipe(e)}>
              {editingId && (
                <div className="editing-chip">
                  <Edit3 size={14} />
                  Uređuješ postojeći recept
                </div>
              )}

              {imageDataUrl && (
                <div className="photo-preview-strip">
                  <button
                    type="button"
                    className="photo-preview-thumb-btn"
                    onClick={() =>
                      setLightboxImage({
                        src: imageDataUrl,
                        title: title.trim() || 'Originalna slika iz bilježnice',
                      })
                    }
                    title="Povećaj sliku iz bilježnice"
                  >
                    <img
                      src={imageDataUrl}
                      alt="Priložena fotografija recepta iz papirnate bilježnice"
                      className="photo-preview-thumb"
                    />
                  </button>
                  <div className="photo-preview-meta">
                    <p className="photo-preview-label">Originalna slika iz bilježnice</p>
                    <p className="photo-preview-sub">
                      Ova fotografija ostaje trajno sačuvana uz tvoj recept kako je uvijek možeš usporediti.
                    </p>
                    <div className="photo-preview-actions">
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => void handleRotateAndReread()}
                        disabled={Boolean(ocrProgress)}
                      >
                        <RotateCw size={14} />
                        Zakreni 90° &amp; pročitaj
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() =>
                          setLightboxImage({
                            src: imageDataUrl,
                            title: title.trim() || 'Originalna slika iz bilježnice',
                          })
                        }
                      >
                        <ZoomIn size={14} />
                        Povećaj
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        onClick={() => setImageDataUrl('')}
                      >
                        <Trash2 size={14} />
                        Ukloni
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="field-group">
                <label className="field-label" htmlFor="recipe-title-input">
                  <span>Naslov recepta</span>
                  <span className="field-hint">Slaže se abecedno A–Ž</span>
                </label>
                <input
                  id="recipe-title-input"
                  type="text"
                  className="notebook-title-input"
                  placeholder="Npr. Bakine mekane palačinke..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="recipe-text-input">
                  <span>Recept (sastojci i priprema)</span>
                  <span className="field-hint">Kao u papirnatoj bilježnici</span>
                </label>
                <textarea
                  id="recipe-text-input"
                  className="notebook-textarea"
                  placeholder={'Sastojci:\n- 2 jaja\n- 300 g brašna\n...\n\nPriprema:\nUmutiti i peći dok ne porumeni.'}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={30000}
                />
              </div>

              <div className="form-actions">
                <button
                  id="save-recipe-btn"
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSaving || Boolean(ocrProgress)}
                >
                  <Save size={18} />
                  {editingId ? 'Spremi promjene' : 'Spremi recept'}
                </button>

                {(title || text || imageDataUrl || editingId) && (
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

            {/* Saved Alphabetical Recipes Section directly below on the same card */}
            <div className="kitchen-divider">Moji spremljeni recepti</div>

            <div className={largeFont ? 'large-recipes' : ''}>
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
                      className={`btn btn-sm ${largeFont ? 'btn-honey' : 'btn-soft'}`}
                      onClick={() => setLargeFont((v) => !v)}
                    >
                      <Type size={16} />
                      {largeFont ? 'Normalna slova' : 'Veća slova'}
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
                    <BookOpen size={30} />
                  </div>
                  <h3>Tvoja bilježnica je još prazna</h3>
                  <p>
                    Uslikaj svoj prvi ručno pisani recept iz papirnate bilježnice, povuci digitalnu
                    datoteku ili klikni <strong>„Isprobaj primjer rukopisa”</strong> iznad. Svaki
                    recept se automatski slaže po abecedi zajedno s originalnom slikom!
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

                    return (
                      <article key={recipe.id} className="recipe-card" data-recipe-title={recipe.title}>
                        <div className="recipe-card-header">
                          <div className="recipe-title-row">
                            <span className="initial-badge" aria-hidden="true">
                              {initial}
                            </span>
                            <div>
                              <h3 className="recipe-card-title">{recipe.title}</h3>
                              <div className="recipe-card-meta">
                                <span className="source-badge">
                                  {recipe.imageDataUrl ? <ImageIcon size={12} /> : <FileText size={12} />}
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

                          {recipe.imageDataUrl && (
                            <button
                              type="button"
                              className="recipe-photo-card"
                              onClick={() =>
                                setLightboxImage({ src: recipe.imageDataUrl, title: recipe.title })
                              }
                              title="Otvori originalnu sliku iz bilježnice"
                            >
                              <img
                                src={recipe.imageDataUrl}
                                alt={`Originalna slika recepta ${recipe.title}`}
                              />
                              <span className="recipe-photo-caption">
                                <ZoomIn size={12} />
                                Original
                              </span>
                            </button>
                          )}
                        </div>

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

      {/* Original Notebook Photo Lightbox */}
      {lightboxImage && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Originalna fotografija recepta"
          onClick={() => setLightboxImage(null)}
        >
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxImage.src} alt={lightboxImage.title} className="lightbox-img" />
            <div className="lightbox-bar">
              <span>{lightboxImage.title}</span>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setLightboxImage(null)}
              >
                <X size={15} />
                Zatvori
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Webcam Viewfinder Modal */}
      {showWebcam && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Kamera uživo"
          onClick={() => setShowWebcam(false)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Uslikaj stranicu bilježnice</h3>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setShowWebcam(false)}
                aria-label="Zatvori kameru"
              >
                <X size={19} />
              </button>
            </div>

            {webcamError ? (
              <div className="alert-banner alert-error" role="alert">
                <X size={18} />
                <span>{webcamError}</span>
              </div>
            ) : (
              <div className="webcam-video-wrap">
                <video ref={videoRef} className="webcam-video" playsInline muted />
              </div>
            )}

            <div className="form-actions" style={{ marginTop: 0 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleCaptureFromWebcam()}
                disabled={Boolean(webcamError)}
              >
                <Camera size={18} />
                Snimi recept
              </button>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setShowWebcam(false)}
              >
                Odustani
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
