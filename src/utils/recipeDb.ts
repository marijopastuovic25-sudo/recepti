export type RecipeSourceType = 'camera' | 'upload' | 'voice' | 'manual';

export interface Recipe {
  id: string;
  title: string;
  text: string;
  imageDataUrl: string;
  imageDataUrls?: string[];
  linkUrl?: string;
  sourceType: RecipeSourceType;
  createdAt: number;
  updatedAt: number;
}

export function getRecipeImages(recipe: Recipe): string[] {
  if (Array.isArray(recipe.imageDataUrls) && recipe.imageDataUrls.length > 0) {
    return recipe.imageDataUrls.filter(Boolean);
  }
  return recipe.imageDataUrl ? [recipe.imageDataUrl] : [];
}

const DB_NAME = 'recepti-kuharica-db';
const DB_VERSION = 1;
const STORE_NAME = 'recipes';

export const croatianCollator = new Intl.Collator('hr', {
  sensitivity: 'base',
  numeric: true,
});

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Preglednik ne podržava lokalnu pohranu recepata.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('title', 'title', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Greška pri otvaranju bilježnice.'));
  });
}

export function sortRecipesAlphabetically(recipes: Recipe[]): Recipe[] {
  return [...recipes].sort((a, b) => croatianCollator.compare(a.title.trim(), b.title.trim()));
}

export function getRecipeInitial(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return '#';
  const upper = trimmed.toLocaleUpperCase('hr-HR');
  // Croatian digraphs
  if (upper.startsWith('DŽ')) return 'DŽ';
  if (upper.startsWith('LJ')) return 'LJ';
  if (upper.startsWith('NJ')) return 'NJ';
  const firstChar = upper[0];
  return /[A-ZČĆĐŠŽ]/.test(firstChar) ? firstChar : '#';
}

export async function getAllRecipes(): Promise<Recipe[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();
    request.onsuccess = () => {
      const items = (request.result as Recipe[]) || [];
      resolve(sortRecipesAlphabetically(items));
    };
    request.onerror = () => reject(request.error ?? new Error('Greška pri čitanju recepata.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveRecipe(recipe: Recipe): Promise<Recipe> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(recipe);
    tx.oncomplete = () => {
      db.close();
      resolve(recipe);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Greška pri spremanju recepta.'));
    };
  });
}

export async function deleteRecipe(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Greška pri brisanju recepta.'));
    };
  });
}

export async function importManyRecipes(recipes: Recipe[]): Promise<number> {
  if (!recipes.length) return 0;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const r of recipes) {
      store.put(r);
    }
    tx.oncomplete = () => {
      db.close();
      resolve(recipes.length);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Greška pri uvozu recepata.'));
    };
  });
}

export function createRecipeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
