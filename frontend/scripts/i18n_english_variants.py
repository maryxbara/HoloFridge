#!/usr/bin/env python3
"""
26 Nov 2026 (Mariia): British, American and Australian English.
en.json stays the one English source; this writes the spelling and kitchen-word
overrides for each variant (only the strings that change) to
src/i18n/variants/en-GB.json, en-US.json, en-AU.json. Run again after en.json changes.
"""
import json, re, os
HERE = os.path.dirname(os.path.abspath(__file__))
LOC = os.path.join(HERE, '..', 'src', 'i18n', 'locales')
VAR = os.path.join(HERE, '..', 'src', 'i18n', 'variants')
en = json.load(open(os.path.join(LOC, 'en.json')))

SPELL_US = [  # British -> American (stems keep their endings)
    ('favourit', 'favorit'), ('colour', 'color'), ('flavour', 'flavor'), ('savour', 'savor'), ('honour', 'honor'),
    ('behaviour', 'behavior'), ('neighbour', 'neighbor'),
    ('organis', 'organiz'), ('personalis', 'personaliz'), ('recognis', 'recogniz'), ('prioritis', 'prioritiz'),
    ('customis', 'customiz'), ('optimis', 'optimiz'), ('minimis', 'minimiz'), ('summaris', 'summariz'),
    ('categoris', 'categoriz'), ('memoris', 'memoriz'), ('normalis', 'normaliz'), ('apologis', 'apologiz'),
    ('analyse', 'analyze'), ('analysed', 'analyzed'), ('analysing', 'analyzing'),
    ('centre', 'center'), ('litre', 'liter'), ('metre', 'meter'), ('fibre', 'fiber'), ('theatre', 'theater'),
    ('cancelled', 'canceled'), ('cancelling', 'canceling'), ('travelling', 'traveling'), ('labelled', 'labeled'),
    ('labelling', 'labeling'), ('grey', 'gray'), ('yoghurt', 'yogurt'), ('catalogue', 'catalog'), ('aluminium', 'aluminum'),
]
FOOD_US = [('courgette', 'zucchini'), ('aubergine', 'eggplant'), ('coriander', 'cilantro'), ('spring onion', 'green onion'),
           ('minced meat', 'ground meat'), ('minced beef', 'ground beef'), ('crisps', 'chips')]
FOOD_AU = [('courgette', 'zucchini'), ('aubergine', 'eggplant'), ('cilantro', 'coriander'), ('green onion', 'spring onion'),
           ('ground beef', 'beef mince'), ('ground meat', 'mince')]
FOOD_GB = [('zucchini', 'courgette'), ('eggplant', 'aubergine'), ('cilantro', 'coriander'), ('green onion', 'spring onion'),
           ('ground beef', 'minced beef'), ('ground meat', 'minced meat')]

def us_to_gb():
    out = []
    for gb, us in SPELL_US:
        if gb in ('yoghurt', 'catalogue', 'grey'):
            continue  # both read fine in the UK; keep what the text says
        out.append((us, gb))
    return out

RULES = {
    'en-US': SPELL_US + FOOD_US,
    'en-GB': us_to_gb() + FOOD_GB,
    'en-AU': us_to_gb() + FOOD_AU,
}

def case_like(src, word):
    if src.isupper():
        return word.upper()
    if src[:1].isupper():
        return word[:1].upper() + word[1:]
    return word

def convert(text, rules):
    parts = re.split(r'(\{\{.*?\}\}|https?://\S+|<[^>]+>)', text)
    for i in range(0, len(parts), 2):
        s = parts[i]
        for a, b in rules:
            s = re.sub(r'(?<![A-Za-z])((?:un)?)(' + re.escape(a) + ')', lambda m: m.group(1) + case_like(m.group(2), b), s, flags=re.IGNORECASE)
        parts[i] = s
    return ''.join(parts)

def walk(node, rules):
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            r = walk(v, rules)
            if r is not None:
                out[k] = r
        return out or None
    if isinstance(node, list):
        conv = [walk(x, rules) if not isinstance(x, str) else convert(x, rules) for x in node]
        return conv if conv != node else None
    if isinstance(node, str):
        c = convert(node, rules)
        return c if c != node else None
    return None

for code, rules in RULES.items():
    over = walk(en, rules) or {}
    json.dump(over, open(os.path.join(VAR, f'{code}.json'), 'w'), ensure_ascii=False, indent=2)
    n = sum(1 for _ in re.finditer(r'": "', json.dumps(over, ensure_ascii=False)))
    print(code, n, 'strings')
