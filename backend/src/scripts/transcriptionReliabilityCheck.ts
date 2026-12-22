/**
 * Transcription reliability check.
 *
 * Answers one question with evidence rather than opinion: does the provider
 * behind POST /api/voice/stt hear what our users actually say — in all fifteen
 * shipped languages, with real food names, brand names, quantities and units?
 *
 * It speaks each phrase with OpenAI TTS, converts the result to AAC in an .m4a
 * container (what expo-av's HIGH_QUALITY preset records, so the bytes the
 * provider sees are the bytes the app sends), and puts it through the
 * unmodified `voiceService.speechToText`. Each phrase carries the terms that
 * have to survive — the number, the unit, the food, the brand — because a
 * transcript that loses "500" or "chicken" is a transcript that adds the wrong
 * item to someone's fridge.
 *
 * Usage:
 *   npm run check:transcription              # OpenAI (the primary path)
 *   npm run check:transcription -- --lang=ua,de
 *
 * Requires macOS `afconvert` (built in) for the WAV → M4A step.
 *
 * Two honest limits on what this proves. The speakers are synthetic, so it
 * measures vocabulary, script and number handling rather than the full range of
 * real regional accents. And TTS reads punctuation the way it is written, so a
 * phrase here is cleaner than a phrase shouted at a fridge door.
 */

import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** A phrase to speak, and the terms the transcript must still contain. */
interface Utterance {
  text: string;
  /**
   * Each entry is one required term, given as the accepted spellings of it.
   * Stems where a language inflects ('molok' for молока/молоко), digits beside
   * words because Whisper writes "2" as often as "two".
   */
  expect: string[][];
}

interface LanguageCase {
  /** App language code, exactly as the client sends it. */
  code: string;
  name: string;
  /** Set when the transcript must come back in a non-Latin script. */
  script?: 'cyrillic';
  utterances: Utterance[];
}

/**
 * Two phrases per language: one of quantities and everyday foods, one of brand
 * names, since a brand is a word no language model was taught to decline and is
 * where transcription usually breaks first.
 */
const LANGUAGE_CASES: LanguageCase[] = [
  {
    code: 'en',
    name: 'English',
    utterances: [
      {
        text: 'Add two liters of milk, five hundred grams of chicken breast and three apples.',
        expect: [['two', '2'], ['liter', 'litre'], ['milk'], ['five hundred', '500'], ['gram'], ['chicken'], ['breast'], ['three', '3'], ['apple']],
      },
      {
        text: 'One pack of Philadelphia cream cheese and a bottle of Coca-Cola Zero.',
        expect: [['philadelphia'], ['cream cheese'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'ua',
    name: 'Ukrainian',
    script: 'cyrillic',
    utterances: [
      {
        text: 'Додай два літри молока, п’ятсот грамів курячої грудки і три яблука.',
        expect: [['два', '2'], ['літр'], ['молок'], ['ятсот', '500'], ['грам'], ['куряч'], ['грудк'], ['три', '3'], ['яблук']],
      },
      {
        text: 'Одна упаковка сиру Філадельфія і пляшка Кока-Кола Зеро.',
        expect: [['упаковк'], ['сир'], ['іладельф'], ['пляшк'], ['кока'], ['кола'], ['зеро']],
      },
    ],
  },
  {
    code: 'ru',
    name: 'Russian',
    script: 'cyrillic',
    utterances: [
      {
        text: 'Добавь два литра молока, пятьсот граммов куриной грудки и три яблока.',
        expect: [['два', '2'], ['литр'], ['молок'], ['пятьсот', '500'], ['грамм'], ['курин'], ['грудк'], ['три', '3'], ['яблок']],
      },
      {
        text: 'Одна упаковка сыра Филадельфия и бутылка Кока-Кола Зеро.',
        expect: [['упаковк'], ['сыр'], ['иладельф'], ['бутылк'], ['кока'], ['кола'], ['зеро']],
      },
    ],
  },
  {
    code: 'de',
    name: 'German',
    utterances: [
      {
        text: 'Füge zwei Liter Milch, fünfhundert Gramm Hähnchenbrust und drei Äpfel hinzu.',
        expect: [['zwei', '2'], ['liter'], ['milch'], ['funfhundert', '500'], ['gramm'], ['hahnchen'], ['drei', '3'], ['apfel']],
      },
      {
        text: 'Eine Packung Philadelphia Frischkäse und eine Flasche Coca-Cola Zero.',
        expect: [['packung'], ['philadelphia'], ['frischkase'], ['flasche'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'es',
    name: 'Spanish',
    utterances: [
      {
        text: 'Añade dos litros de leche, quinientos gramos de pechuga de pollo y tres manzanas.',
        expect: [['dos', '2'], ['litro'], ['leche'], ['quinientos', '500'], ['gramo'], ['pechuga'], ['pollo'], ['tres', '3'], ['manzana']],
      },
      {
        text: 'Un paquete de queso Philadelphia y una botella de Coca-Cola Zero.',
        expect: [['paquete'], ['queso'], ['philadelphia'], ['botella'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'fr',
    name: 'French',
    utterances: [
      {
        text: 'Ajoute deux litres de lait, cinq cents grammes de blanc de poulet et trois pommes.',
        // '500 g' counts as the unit: Whisper abbreviates units next to a digit
        // in most languages, and an abbreviation is the quantity heard correctly.
        expect: [['deux', '2'], ['litre'], ['lait'], ['cinq cents', '500'], ['gramme', '500 g'], ['blanc'], ['poulet'], ['trois', '3'], ['pomme']],
      },
      {
        text: 'Un paquet de fromage Philadelphia et une bouteille de Coca-Cola Zero.',
        expect: [['paquet'], ['fromage'], ['philadelphia'], ['bouteille'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'it',
    name: 'Italian',
    utterances: [
      {
        text: 'Aggiungi due litri di latte, cinquecento grammi di petto di pollo e tre mele.',
        expect: [['due', '2'], ['litri', 'litro'], ['latte'], ['cinquecento', '500'], ['grammi', 'grammo'], ['petto'], ['pollo'], ['tre', '3'], ['mele', 'mela']],
      },
      {
        text: 'Una confezione di formaggio Philadelphia e una bottiglia di Coca-Cola Zero.',
        expect: [['confezione'], ['formaggio'], ['philadelphia'], ['bottiglia'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'pl',
    name: 'Polish',
    utterances: [
      {
        text: 'Dodaj dwa litry mleka, pięćset gramów piersi z kurczaka i trzy jabłka.',
        expect: [['dwa', '2'], ['litr'], ['mlek'], ['piecset', '500'], ['gram'], ['piersi', 'piers'], ['kurczak'], ['trzy', '3'], ['jabłk', 'jabik', 'jablk']],
      },
      {
        text: 'Jedno opakowanie serka Philadelphia i butelka Coca-Cola Zero.',
        // 'Filadelfia' is how the brand is spelled in Polish, so it is the brand
        // heard correctly rather than a substitution.
        expect: [['opakowanie'], ['serka', 'serek', 'ser'], ['philadelphia', 'filadelfia'], ['butelka'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'ro',
    name: 'Romanian',
    utterances: [
      {
        text: 'Adaugă doi litri de lapte, cinci sute de grame de piept de pui și trei mere.',
        expect: [['doi', '2'], ['litri', 'litru'], ['lapte'], ['cinci sute', '500'], ['grame', 'gram'], ['piept'], ['pui'], ['trei', '3'], ['mere', 'mar']],
      },
      {
        text: 'Un pachet de brânză Philadelphia și o sticlă de Coca-Cola Zero.',
        expect: [['pachet'], ['branza', 'branz'], ['philadelphia'], ['sticla'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'nl',
    name: 'Dutch',
    utterances: [
      {
        text: 'Voeg twee liter melk, vijfhonderd gram kipfilet en drie appels toe.',
        expect: [['twee', '2'], ['liter'], ['melk'], ['vijfhonderd', '500'], ['gram'], ['kipfilet', 'kip'], ['drie', '3'], ['appel']],
      },
      {
        text: 'Een pakje Philadelphia roomkaas en een fles Coca-Cola Zero.',
        expect: [['pakje', 'pak'], ['philadelphia'], ['roomkaas', 'kaas'], ['fles'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'sv',
    name: 'Swedish',
    utterances: [
      {
        text: 'Lägg till två liter mjölk, femhundra gram kycklingfilé och tre äpplen.',
        expect: [['tva', '2'], ['liter'], ['mjolk'], ['femhundra', '500'], ['gram'], ['kyckling'], ['tre', '3'], ['applen', 'apple']],
      },
      {
        text: 'Ett paket Philadelphia färskost och en flaska Coca-Cola Zero.',
        expect: [['paket'], ['philadelphia'], ['farskost', 'ost'], ['flaska'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'da',
    name: 'Danish',
    utterances: [
      {
        text: 'Tilføj to liter mælk, fem hundrede gram kyllingebryst og tre æbler.',
        expect: [['to', '2'], ['liter'], ['maelk', 'malk'], ['fem hundrede', '500'], ['gram'], ['kylling'], ['tre', '3'], ['aebler', 'abler']],
      },
      {
        text: 'En pakke Philadelphia flødeost og en flaske Coca-Cola Zero.',
        expect: [['pakke'], ['philadelphia'], ['flodeost', 'ost'], ['flaske'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'fi',
    name: 'Finnish',
    utterances: [
      {
        text: 'Lisää kaksi litraa maitoa, viisisataa grammaa kanan rintafileetä ja kolme omenaa.',
        expect: [['kaksi', '2'], ['litra'], ['maito'], ['viisisataa', '500'], ['gramma'], ['kana'], ['rintafilee', 'filee'], ['kolme', '3'], ['omena']],
      },
      {
        text: 'Yksi paketti Philadelphia tuorejuustoa ja pullo Coca-Cola Zeroa.',
        expect: [['paketti'], ['philadelphia'], ['tuorejuusto', 'juusto'], ['pullo'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'pt',
    name: 'Portuguese',
    utterances: [
      {
        text: 'Adiciona dois litros de leite, quinhentos gramas de peito de frango e três maçãs.',
        expect: [['dois', '2'], ['litro'], ['leite'], ['quinhentos', '500'], ['grama'], ['peito'], ['frango'], ['tres', '3'], ['maca', 'macas']],
      },
      {
        text: 'Um pacote de queijo Philadelphia e uma garrafa de Coca-Cola Zero.',
        expect: [['pacote'], ['queijo'], ['philadelphia', 'filadelfia'], ['garrafa'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
  {
    code: 'lt',
    name: 'Lithuanian',
    utterances: [
      {
        text: 'Pridėk du litrus pieno, penkis šimtus gramų vištienos krūtinėlės ir tris obuolius.',
        expect: [['du', '2'], ['litr'], ['pien'], ['penkis simtus', '500'], ['gram', '500 gr'], ['vistien'], ['krutin'], ['tris', '3'], ['obuol']],
      },
      {
        text: 'Vienas pakelis Philadelphia sūrio ir butelis Coca-Cola Zero.',
        expect: [['pakelis', 'pakel'], ['philadelphia'], ['suri', 'sur'], ['butelis'], ['coca'], ['cola'], ['zero']],
      },
    ],
  },
];

/**
 * Six voices, cycled across phrases so the run is not one synthetic speaker
 * repeated thirty times. Not a substitute for real regional accents, but it does
 * vary pitch, pace and timbre.
 */
const TTS_VOICES = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'] as const;

/**
 * Letters that are not a base letter plus a diacritic, so NFD leaves them
 * alone and stripping combining marks does nothing for them. Without this
 * "mælk" and "maelk" compare as different words and a correct Danish
 * transcript reads as a miss.
 */
const LIGATURES: Array<[RegExp, string]> = [
  [/æ/g, 'ae'],
  [/ø/g, 'o'],
  [/å/g, 'a'],
  [/ß/g, 'ss'],
  [/ł/g, 'l'],
  [/đ/g, 'd'],
  [/ı/g, 'i'],
];

/**
 * Lowercase, fold diacritics and ligatures, drop punctuation, collapse
 * whitespace.
 *
 * Diacritics go because a transcript is not wrong for writing "apfel" where the
 * speaker said "Äpfel" — the item lookup that follows is diacritic-insensitive
 * too. The expected terms above are written already folded, so both sides of
 * the comparison are in the same shape.
 */
function normalize(text: string): string {
  let folded = text.toLowerCase();
  for (const [pattern, replacement] of LIGATURES) {
    folded = folded.replace(pattern, replacement);
  }
  return folded
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const CYRILLIC = /\p{Script=Cyrillic}/u;

async function speak(text: string, voice: string, apiKey: string): Promise<Buffer> {
  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'tts-1', voice, input: text, response_format: 'wav' }),
  });

  if (!response.ok) {
    throw new Error(`TTS failed: ${response.status} ${await response.text()}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/** WAV → AAC in an .m4a container, matching what the app uploads. */
async function toM4a(wav: Buffer, dir: string, id: string): Promise<Buffer> {
  const wavPath = path.join(dir, `${id}.wav`);
  const m4aPath = path.join(dir, `${id}.m4a`);
  await writeFile(wavPath, wav);
  await execFileAsync('afconvert', ['-f', 'm4af', '-d', 'aac', wavPath, m4aPath]);
  return readFile(m4aPath);
}

interface Result {
  language: string;
  code: string;
  said: string;
  heard: string;
  missing: string[][];
  total: number;
  scriptOk: boolean;
  error?: string;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--groq')) {
    console.error('The --groq comparison mode was removed with Groq in Holo upgrade S2.');
    process.exit(1);
  }
  const langFilter = args
    .find((a) => a.startsWith('--lang='))
    ?.slice('--lang='.length)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // Loaded first because it is what reads .env.
  const { env } = await import('../config/env.js');

  const ttsKey = env.OPENAI_API_KEY;
  if (!ttsKey) {
    console.error('OPENAI_API_KEY is required (it speaks the test phrases).');
    process.exit(1);
  }

  const { voiceService } = await import('../services/voiceService.js');

  const cases = langFilter
    ? LANGUAGE_CASES.filter((c) => langFilter.includes(c.code))
    : LANGUAGE_CASES;

  if (!cases.length) {
    console.error(`No languages matched. Known: ${LANGUAGE_CASES.map((c) => c.code).join(', ')}`);
    process.exit(1);
  }

  const provider = 'OpenAI whisper-1';
  console.log(`\nTranscription reliability — ${provider}`);
  console.log(`${cases.length} languages, ${cases.reduce((n, c) => n + c.utterances.length, 0)} phrases\n`);

  const dir = await mkdtemp(path.join(tmpdir(), 'holo-stt-'));
  const results: Result[] = [];
  let voiceIndex = 0;

  try {
    for (const languageCase of cases) {
      for (const utterance of languageCase.utterances) {
        const voice = TTS_VOICES[voiceIndex++ % TTS_VOICES.length];
        const id = `${languageCase.code}-${voiceIndex}`;

        try {
          const wav = await speak(utterance.text, voice, ttsKey);
          const m4a = await toM4a(wav, dir, id);
          const heard = await voiceService.speechToText(
            m4a.toString('base64'),
            'premium',
            languageCase.code,
          );

          const normalized = normalize(heard);
          const missing = utterance.expect.filter(
            (spellings) => !spellings.some((spelling) => normalized.includes(normalize(spelling))),
          );
          const scriptOk = languageCase.script !== 'cyrillic' || CYRILLIC.test(heard);

          results.push({
            language: languageCase.name,
            code: languageCase.code,
            said: utterance.text,
            heard,
            missing,
            total: utterance.expect.length,
            scriptOk,
          });

          const found = utterance.expect.length - missing.length;
          const mark = missing.length === 0 && scriptOk ? 'ok  ' : 'MISS';
          console.log(`${mark} ${languageCase.code.padEnd(2)} ${String(found).padStart(2)}/${utterance.expect.length} terms  (${voice})`);
          if (missing.length) {
            console.log(`       missing: ${missing.map((m) => m[0]).join(', ')}`);
            console.log(`       heard:   ${heard.trim()}`);
          }
          if (!scriptOk) {
            console.log(`       wrong script (expected ${languageCase.script}): ${heard.trim()}`);
          }
        } catch (error: any) {
          results.push({
            language: languageCase.name,
            code: languageCase.code,
            said: utterance.text,
            heard: '',
            missing: utterance.expect,
            total: utterance.expect.length,
            scriptOk: false,
            error: error?.message || String(error),
          });
          console.log(`ERR  ${languageCase.code.padEnd(2)} ${error?.message || error}`);
        }
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  const terms = results.reduce((n, r) => n + r.total, 0);
  const missed = results.reduce((n, r) => n + r.missing.length, 0);
  const cleanPhrases = results.filter((r) => !r.error && r.missing.length === 0 && r.scriptOk).length;
  const failedLanguages = [...new Set(results.filter((r) => r.error || r.missing.length || !r.scriptOk).map((r) => r.code))];

  console.log(`\n${'─'.repeat(60)}`);
  console.log(`provider        ${provider}`);
  console.log(`term recall     ${terms - missed}/${terms} (${(((terms - missed) / terms) * 100).toFixed(1)}%)`);
  console.log(`clean phrases   ${cleanPhrases}/${results.length}`);
  console.log(`languages with any miss  ${failedLanguages.length ? failedLanguages.join(', ') : 'none'}`);
  console.log(`${'─'.repeat(60)}\n`);

  // Non-zero exit only when a phrase could not be transcribed at all. A missed
  // term is a number to look at, not a broken build: the phrases deliberately
  // include words that inflect, and tightening the expectations until they
  // always pass would make this check unable to fail.
  process.exit(results.some((r) => r.error) ? 1 : 0);
}

void main();
