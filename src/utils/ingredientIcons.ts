import brasnoIcon from '../assets/ingredients/brasno.webp';
import cokoladaIcon from '../assets/ingredients/cokolada.webp';
import jabukeIcon from '../assets/ingredients/jabuke.webp';
import jajaIcon from '../assets/ingredients/jaja.webp';
import krumpirIcon from '../assets/ingredients/krumpir.webp';
import limunIcon from '../assets/ingredients/limun.webp';
import lukCesnjakIcon from '../assets/ingredients/luk_cesnjak.webp';
import maslacIcon from '../assets/ingredients/maslac.webp';
import medIcon from '../assets/ingredients/med.webp';
import mlijekoIcon from '../assets/ingredients/mlijeko.webp';
import orasiIcon from '../assets/ingredients/orasi.webp';
import rajcicaIcon from '../assets/ingredients/rajcica.webp';
import secerIcon from '../assets/ingredients/secer.webp';
import sirVrhnjeIcon from '../assets/ingredients/sir_vrhnje.webp';
import uljeIcon from '../assets/ingredients/ulje.webp';
import zaciniIcon from '../assets/ingredients/zacini.webp';

export interface IngredientIconMatch {
  id: string;
  label: string;
  src: string;
}

interface IngredientRule {
  id: string;
  label: string;
  src: string;
  pattern: RegExp;
}

const INGREDIENT_RULES: IngredientRule[] = [
  {
    id: 'jaja',
    label: 'Jaja',
    src: jajaIcon,
    pattern: /\b(?:jaja|jaje|jajeta|bjelanj\p{L}*|žumanj\p{L}*|zumanj\p{L}*)\b/iu,
  },
  {
    id: 'brasno',
    label: 'Brašno',
    src: brasnoIcon,
    pattern: /\b(?:brašn\p{L}*|brasn\p{L}*|griz\p{L}*|gustin\p{L}*)\b/iu,
  },
  {
    id: 'secer',
    label: 'Šećer',
    src: secerIcon,
    pattern: /\b(?:šećer\p{L}*|secer\p{L}*|vanilin\p{L}*)\b/iu,
  },
  {
    id: 'mlijeko',
    label: 'Mlijeko',
    src: mlijekoIcon,
    pattern: /\b(?:mlijek\p{L}*|mlijec\p{L}*)\b/iu,
  },
  {
    id: 'maslac',
    label: 'Maslac',
    src: maslacIcon,
    pattern: /\b(?:maslac\p{L}*|putr\p{L}*|margarin\p{L}*)\b/iu,
  },
  {
    id: 'ulje',
    label: 'Ulje',
    src: uljeIcon,
    pattern: /\b(?:ulj\p{L}*|maslinov\p{L}*)\b/iu,
  },
  {
    id: 'cokolada',
    label: 'Čokolada',
    src: cokoladaIcon,
    pattern: /\b(?:čokolad\p{L}*|cokolad\p{L}*|kaka\p{L}*|nutell\p{L}*)\b/iu,
  },
  {
    id: 'jabuke',
    label: 'Jabuke',
    src: jabukeIcon,
    pattern: /\b(?:jabuk\p{L}*|jabuč\p{L}*|voć\p{L}*)\b/iu,
  },
  {
    id: 'limun',
    label: 'Limun',
    src: limunIcon,
    pattern: /\b(?:limun\p{L}*|naranč\p{L}*|naranc\p{L}*)\b/iu,
  },
  {
    id: 'orasi',
    label: 'Orasi',
    src: orasiIcon,
    pattern: /\b(?:orah\p{L}*|oras\p{L}*|lješnjak\p{L}*|ljesnjak\p{L}*|badem\p{L}*)\b/iu,
  },
  {
    id: 'sir_vrhnje',
    label: 'Sir i vrhnje',
    src: sirVrhnjeIcon,
    pattern: /\b(?:sir\p{L}*|vrhnj\p{L}*|jogurt\p{L}*|skut\p{L}*|mascarpone)\b/iu,
  },
  {
    id: 'med',
    label: 'Med',
    src: medIcon,
    pattern: /\b(?:med|meda|medom|medu)\b/iu,
  },
  {
    id: 'rajcica',
    label: 'Rajčica',
    src: rajcicaIcon,
    pattern: /\b(?:rajčic\p{L}*|rajcic\p{L}*|paradajz\p{L}*|pelat\p{L}*)\b/iu,
  },
  {
    id: 'krumpir',
    label: 'Krumpir',
    src: krumpirIcon,
    pattern: /\b(?:krumpir\p{L}*|krompir\p{L}*)\b/iu,
  },
  {
    id: 'luk_cesnjak',
    label: 'Luk i češnjak',
    src: lukCesnjakIcon,
    pattern: /\b(?:luk|luka|lukom|kapul\p{L}*|češnjak\p{L}*|cesnjak\p{L}*)\b/iu,
  },
  {
    id: 'zacini',
    label: 'Začini',
    src: zaciniIcon,
    pattern: /\b(?:sol|soli|papar|papra|cimet\p{L}*|origan\p{L}*|peršin\p{L}*|persin\p{L}*|bosilj\p{L}*|začin\p{L}*|zacin\p{L}*|prašak\p{L}*|prasak\p{L}*|kvas\p{L}*)\b/iu,
  },
];

/**
 * Scans recipe title and text and returns matching custom warm ingredient mini-icons.
 * Ingredients without a generated illustration are omitted (no emojis).
 */
export function extractMatchedIngredientIcons(title: string, text: string): IngredientIconMatch[] {
  const combined = `${title} ${text}`;
  const matches: IngredientIconMatch[] = [];

  for (const rule of INGREDIENT_RULES) {
    if (rule.pattern.test(combined)) {
      matches.push({
        id: rule.id,
        label: rule.label,
        src: rule.src,
      });
    }
  }

  return matches;
}
