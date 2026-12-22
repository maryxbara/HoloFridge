/**
 * Product Keyword Aliases
 *
 * Curated map of product names (in every supported language, including singular /
 * plural / adjectival inflections) → canonical English product key.
 *
 * Locale files only store ONE form of each product name (usually the plural), so
 * inventory items added in another inflection (e.g. "Груша" vs locale "Груші",
 * "Курячі" vs locale "Курка") would otherwise fail to resolve and render in the
 * original language. These aliases are indexed by the ProductDetectionEngine to
 * close that gap.
 *
 * Values MUST be valid product keys present in en.json `products.*`.
 */

export const PRODUCT_KEYWORD_ALIASES: Record<string, string> = {
  // === Beverages ===
  'water': 'water', 'mineral': 'water', 'sparkling': 'sparklingwater',
  'вода': 'water', 'wasser': 'water', 'eau': 'water', 'agua': 'water', 'acqua': 'water', 'vanduo': 'water', 'apă': 'water', 'woda': 'water',
  'juice': 'juice', 'сок': 'juice', 'сік': 'juice', 'sultys': 'juice',
  'soda': 'soda', 'cola': 'soda',
  'coffee': 'coffee', 'кава': 'coffee', 'кофе': 'coffee', 'kawa': 'coffee', 'kaffee': 'coffee', 'café': 'coffee',
  'tea': 'tea', 'чай': 'tea', 'herbata': 'tea', 'arbata': 'tea', 'tee': 'tea', 'thé': 'tea', 'ceai': 'tea',
  'milk': 'milk', 'молоко': 'milk', 'mleko': 'milk', 'milch': 'milk', 'lait': 'milk', 'pienas': 'milk', 'lapte': 'milk', 'leche': 'milk', 'latte': 'milk',
  'kefir': 'kefir', 'кефір': 'kefir', 'кефир': 'kefir',

  // === Dairy ===
  'yogurt': 'yogurt', 'yoghurt': 'yogurt', 'йогурт': 'yogurt', 'jogurt': 'yogurt', 'jogurtas': 'yogurt', 'iaurt': 'yogurt',
  'greek yogurt': 'greekyogurt', 'greekyogurt': 'greekyogurt',
  'cheese': 'cheese', 'сир': 'cheese', 'сыр': 'cheese', 'ser': 'cheese', 'käse': 'cheese', 'fromage': 'cheese', 'sūris': 'cheese', 'brânză': 'cheese', 'queso': 'cheese', 'formaggio': 'cheese',
  'mozzarella': 'mozzarella', 'моцарела': 'mozzarella', 'моцарелла': 'mozzarella',
  'parmesan': 'parmesan', 'пармезан': 'parmesan',
  'feta': 'feta', 'фета': 'feta',
  'cheddar': 'cheddar', 'чедер': 'cheddar',
  'ricotta': 'ricotta', 'рікота': 'ricotta', 'рикотта': 'ricotta',
  'cottage cheese': 'cottagecheese', 'cottagecheese': 'cottagecheese', 'творог': 'cottagecheese', 'сирок': 'cottagecheese', 'tvaroh': 'cottagecheese', 'varškė': 'cottagecheese',
  'butter': 'butter', 'масло': 'butter', 'masło': 'butter', 'sviestas': 'butter', 'unt': 'butter', 'beurre': 'butter', 'mantequilla': 'butter', 'burro': 'butter',
  'cream': 'cream', 'вершки': 'cream', 'сливки': 'cream', 'grietinėlė': 'cream', 'smântână': 'cream',
  'sour cream': 'sourcream', 'sourcream': 'sourcream', 'сметана': 'sourcream', 'śmietana': 'sourcream', 'grietinė': 'sourcream',
  'eggs': 'eggs', 'egg': 'eggs', 'яйця': 'eggs', 'яйце': 'eggs', 'яйца': 'eggs', 'яйцо': 'eggs', 'jajka': 'eggs', 'jajko': 'eggs', 'kiaušiniai': 'eggs', 'kiaušinis': 'eggs', 'ouă': 'eggs', 'huevo': 'eggs', 'oeuf': 'eggs', 'uovo': 'eggs', 'ei': 'eggs', 'eier': 'eggs',

  // === Meat & Protein ===
  'chicken': 'chicken', 'chicken breast': 'chicken', 'chicken fillet': 'chicken',
  'курка': 'chicken', 'курча': 'chicken', 'куряча': 'chicken', 'куряче': 'chicken', 'курячі': 'chicken', 'курятина': 'chicken', 'курица': 'chicken', 'куриная': 'chicken', 'куриное': 'chicken', 'куриные': 'chicken', 'kurczak': 'chicken', 'vištiena': 'chicken', 'pui': 'chicken', 'pollo': 'chicken', 'poulet': 'chicken', 'hähnchen': 'chicken', 'huhn': 'chicken',
  'beef': 'beef', 'яловичина': 'beef', 'говядина': 'beef', 'wołowina': 'beef', 'jautiena': 'beef', 'vită': 'beef', 'ternera': 'beef', 'boeuf': 'beef', 'rindfleisch': 'beef', 'manzo': 'beef',
  'pork': 'pork', 'свинина': 'pork', 'wieprzowina': 'pork', 'kiauliena': 'pork', 'porc': 'pork', 'cerdo': 'pork', 'schweinefleisch': 'pork', 'maiale': 'pork',
  'steak': 'steak', 'стейк': 'steak',
  'turkey': 'turkey', 'індичка': 'turkey', 'індичатина': 'turkey', 'індик': 'turkey', 'индейка': 'turkey', 'indyk': 'turkey', 'kalakutiena': 'turkey', 'curcan': 'turkey', 'pavo': 'turkey', 'dinde': 'turkey', 'truthahn': 'turkey', 'tacchino': 'turkey',
  'lamb': 'lamb', 'баранина': 'lamb', 'ягнятина': 'lamb', 'jagnięcina': 'lamb', 'aviena': 'lamb', 'miel': 'lamb', 'agneau': 'lamb', 'lamm': 'lamb', 'agnello': 'lamb',
  'bacon': 'bacon', 'бекон': 'bacon', 'bekon': 'bacon', 'šoninė': 'bacon',
  'ham': 'ham', 'шинка': 'ham', 'ветчина': 'ham', 'szynka': 'ham', 'kumpis': 'ham', 'jambon': 'ham', 'jamón': 'ham', 'schinken': 'ham', 'prosciutto': 'ham',
  'sausage': 'sausage', 'sausages': 'sausages', 'ковбаса': 'sausage', 'ковбаски': 'sausages', 'сосиски': 'sausages', 'колбаса': 'sausage', 'kiełbasa': 'sausage', 'dešra': 'sausage',
  'fish': 'fish', 'риба': 'fish', 'рыба': 'fish', 'ryba': 'fish', 'žuvis': 'fish', 'pește': 'fish', 'pescado': 'fish', 'poisson': 'fish', 'fisch': 'fish', 'pesce': 'fish',
  'salmon': 'salmon', 'лосось': 'salmon', 'łosoś': 'salmon', 'lašiša': 'salmon', 'somon': 'salmon', 'salmón': 'salmon', 'saumon': 'salmon', 'lachs': 'salmon', 'salmone': 'salmon',
  'tuna': 'tuna', 'тунець': 'tuna', 'тунец': 'tuna', 'tuńczyk': 'tuna', 'tunas': 'tuna', 'ton': 'tuna', 'atún': 'tuna', 'thon': 'tuna', 'thunfisch': 'tuna', 'tonno': 'tuna',
  'cod': 'cod', 'тріска': 'cod', 'треска': 'cod', 'dorsz': 'cod', 'menkė': 'cod',
  'shrimp': 'shrimp', 'prawns': 'prawns', 'креветки': 'shrimp', 'креветка': 'shrimp', 'krewetki': 'shrimp', 'krevetės': 'shrimp', 'crevete': 'shrimp', 'gambas': 'shrimp', 'crevettes': 'shrimp', 'garnelen': 'shrimp', 'gamberi': 'shrimp',
  'tofu': 'tofu', 'тофу': 'tofu',
  'tempeh': 'tempeh',
  'chickpeas': 'chickpeas', 'chickpea': 'chickpeas', 'нут': 'chickpeas', 'avinžirniai': 'chickpeas', 'năut': 'chickpeas', 'garbanzos': 'chickpeas', 'pois chiches': 'chickpeas', 'kichererbsen': 'chickpeas', 'ceci': 'chickpeas',
  'lentils': 'lentils', 'lentil': 'lentils', 'сочевиця': 'lentils', 'чечевица': 'lentils', 'soczewica': 'lentils', 'lęšiai': 'lentils', 'linte': 'lentils', 'lentejas': 'lentils', 'lentilles': 'lentils', 'linsen': 'lentils', 'lenticchie': 'lentils',
  'beans': 'beans', 'bean': 'beans', 'квасоля': 'beans', 'фасоль': 'beans', 'fasola': 'beans', 'pupelės': 'beans', 'fasole': 'beans',

  // === Fruits ===
  'apple': 'apples', 'apples': 'apples', 'яблуко': 'apples', 'яблука': 'apples', 'яблоко': 'apples', 'яблоки': 'apples', 'jabłko': 'apples', 'jabłka': 'apples', 'obuolys': 'apples', 'obuoliai': 'apples', 'măr': 'apples', 'mere': 'apples', 'manzana': 'apples', 'pomme': 'apples', 'apfel': 'apples', 'mela': 'apples',
  'pear': 'pears', 'pears': 'pears', 'груша': 'pears', 'груші': 'pears', 'груши': 'pears', 'gruszka': 'pears', 'gruszki': 'pears', 'kriaušė': 'pears', 'kriaušės': 'pears', 'pară': 'pears', 'pere': 'pears', 'birne': 'pears', 'poire': 'pears', 'pera': 'pears',
  'banana': 'bananas', 'bananas': 'bananas', 'банан': 'bananas', 'банани': 'bananas', 'бананы': 'bananas', 'banán': 'bananas',
  'orange': 'oranges', 'oranges': 'oranges', 'апельсин': 'oranges', 'апельсини': 'oranges', 'апельсины': 'oranges', 'pomarańcza': 'oranges', 'apelsinas': 'oranges', 'portocală': 'oranges', 'naranja': 'oranges', 'arancia': 'oranges',
  'lemon': 'lemon', 'лимон': 'lemon', 'лимони': 'lemon', 'cytryna': 'lemon', 'citrina': 'lemon', 'lămâie': 'lemon', 'limón': 'lemon', 'citron': 'lemon', 'zitrone': 'lemon', 'limone': 'lemon',
  'lime': 'lime', 'лайм': 'lime',
  'strawberry': 'strawberries', 'strawberries': 'strawberries', 'полуниця': 'strawberries', 'полуниці': 'strawberries', 'клубника': 'strawberries', 'клубніка': 'strawberries', 'truskawka': 'strawberries', 'truskawki': 'strawberries', 'braškė': 'strawberries', 'braškės': 'strawberries', 'căpșună': 'strawberries', 'fresa': 'strawberries', 'fraise': 'strawberries', 'erdbeere': 'strawberries', 'fragola': 'strawberries',
  'grape': 'grapes', 'grapes': 'grapes', 'виноград': 'grapes', 'winogrono': 'grapes', 'vynuogė': 'grapes', 'strugure': 'grapes', 'uva': 'grapes', 'raisin': 'grapes', 'traube': 'grapes',
  'watermelon': 'watermelon', 'кавун': 'watermelon', 'арбуз': 'watermelon', 'arbuz': 'watermelon', 'arbūzas': 'watermelon', 'pepene': 'watermelon', 'sandía': 'watermelon', 'pastèque': 'watermelon', 'wassermelone': 'watermelon', 'anguria': 'watermelon',
  'pineapple': 'pineapple', 'ананас': 'pineapple', 'ananas': 'pineapple',
  'mango': 'mango', 'манго': 'mango',
  'peach': 'peach', 'персик': 'peach', 'brzoskwinia': 'peach', 'persikas': 'peach', 'piersică': 'peach', 'melocotón': 'peach', 'pêche': 'peach', 'pfirsich': 'peach', 'pesca': 'peach',
  'cherry': 'cherry', 'cherries': 'cherries', 'вишня': 'cherry', 'вишні': 'cherries', 'черешня': 'cherry', 'wiśnia': 'cherry', 'vyšnia': 'cherry', 'cireașă': 'cherry', 'cereza': 'cherry', 'cerise': 'cherry', 'kirsche': 'cherry', 'ciliegia': 'cherry',
  'avocado': 'avocado', 'авокадо': 'avocado', 'avokadas': 'avocado',
  'coconut': 'coconut', 'кокос': 'coconut',
  'blackberry': 'blackberries', 'blackberries': 'blackberries', 'ожина': 'blackberries', 'ажина': 'blackberries', 'ежевика': 'blackberries', 'jeżyna': 'blackberries', 'jeżyny': 'blackberries', 'gervuogė': 'blackberries', 'gervuogės': 'blackberries', 'mură': 'blackberries', 'mure': 'blackberries', 'mora': 'blackberries', 'zarzamora': 'blackberries', 'mûre': 'blackberries', 'brombeere': 'blackberries', 'brombeeren': 'blackberries',
  'blueberry': 'blueberries', 'blueberries': 'blueberries', 'чорниця': 'blueberries', 'чорниці': 'blueberries', 'черника': 'blueberries', 'jagoda': 'blueberries', 'jagody': 'blueberries', 'mėlynė': 'blueberries', 'mėlynės': 'blueberries', 'afină': 'blueberries', 'afine': 'blueberries', 'arándano': 'blueberries', 'arándanos': 'blueberries', 'myrtille': 'blueberries', 'myrtilles': 'blueberries', 'heidelbeere': 'blueberries', 'heidelbeeren': 'blueberries', 'mirtillo': 'blueberries', 'mirtilli': 'blueberries',
  'raspberry': 'raspberries', 'raspberries': 'raspberries', 'малина': 'raspberries', 'малини': 'raspberries', 'malina': 'raspberries', 'maliny': 'raspberries', 'avietė': 'raspberries', 'avietės': 'raspberries', 'zmeură': 'raspberries', 'frambuesa': 'raspberries', 'frambuesas': 'raspberries', 'framboise': 'raspberries', 'framboises': 'raspberries', 'himbeere': 'raspberries', 'himbeeren': 'raspberries', 'lampone': 'raspberries', 'lamponi': 'raspberries',
  'cranberry': 'cranberries', 'cranberries': 'cranberries', 'журавлина': 'cranberries', 'клюква': 'cranberries', 'żurawina': 'cranberries', 'spanguolė': 'cranberries', 'spanguolės': 'cranberries', 'merișor': 'cranberries', 'merișoare': 'cranberries', 'arándano rojo': 'cranberries', 'canneberge': 'cranberries', 'cranberrys': 'cranberries', 'preiselbeere': 'cranberries', 'mirtillo rosso': 'cranberries',
  'tomato': 'tomatoes', 'tomatoes': 'tomatoes', 'помідор': 'tomatoes', 'помідори': 'tomatoes', 'помидор': 'tomatoes', 'помидоры': 'tomatoes', 'pomidor': 'tomatoes', 'pomidory': 'tomatoes', 'pomidoras': 'tomatoes', 'pomidorai': 'tomatoes', 'roșie': 'tomatoes', 'tomate': 'tomatoes', 'pomodoro': 'tomatoes',

  // === Vegetables ===
  'carrot': 'carrots', 'carrots': 'carrots', 'морква': 'carrots', 'морквини': 'carrots', 'морковь': 'carrots', 'marchew': 'carrots', 'morka': 'carrots', 'morkos': 'carrots', 'morcov': 'carrots', 'zanahoria': 'carrots', 'carotte': 'carrots', 'karotte': 'carrots', 'möhre': 'carrots', 'carota': 'carrots',
  'potato': 'potatoes', 'potatoes': 'potatoes', 'картопля': 'potatoes', 'картошка': 'potatoes', 'картофель': 'potatoes', 'ziemniak': 'potatoes', 'ziemniaki': 'potatoes', 'bulvė': 'potatoes', 'bulvės': 'potatoes', 'cartof': 'potatoes', 'patata': 'potatoes', 'pomme de terre': 'potatoes', 'kartoffel': 'potatoes',
  'onion': 'onions', 'onions': 'onions', 'цибуля': 'onions', 'лук': 'onions', 'cebula': 'onions', 'svogūnas': 'onions', 'svogūnai': 'onions', 'ceapă': 'onions', 'cebolla': 'onions', 'oignon': 'onions', 'zwiebel': 'onions', 'cipolla': 'onions',
  'garlic': 'garlic', 'часник': 'garlic', 'чеснок': 'garlic', 'czosnek': 'garlic', 'česnakas': 'garlic', 'česnakai': 'garlic', 'usturoi': 'garlic', 'ajo': 'garlic', 'ail': 'garlic', 'knoblauch': 'garlic', 'aglio': 'garlic',
  'broccoli': 'broccoli', 'броколі': 'broccoli', 'брокколі': 'broccoli', 'брокколи': 'broccoli', 'brokuł': 'broccoli', 'brokoliai': 'broccoli',
  'spinach': 'spinach', 'шпинат': 'spinach', 'szpinak': 'spinach', 'špinatai': 'spinach', 'spanac': 'spinach', 'espinaca': 'spinach', 'épinard': 'spinach', 'spinat': 'spinach', 'spinaci': 'spinach',
  'lettuce': 'lettuce', 'салат': 'lettuce', 'sałata': 'lettuce', 'salotos': 'lettuce', 'salată': 'lettuce', 'lechuga': 'lettuce', 'laitue': 'lettuce', 'lattuga': 'lettuce',
  'cucumber': 'cucumber', 'cucumbers': 'cucumber', 'огірок': 'cucumber', 'огірки': 'cucumber', 'огурец': 'cucumber', 'огурцы': 'cucumber', 'ogórek': 'cucumber', 'agurkas': 'cucumber', 'agurkai': 'cucumber', 'castravete': 'cucumber', 'pepino': 'cucumber', 'concombre': 'cucumber', 'gurke': 'cucumber', 'cetriolo': 'cucumber',
  'pepper': 'peppers', 'peppers': 'peppers', 'bell pepper': 'bellpeppers', 'bell peppers': 'bellpeppers', 'bellpepper': 'bellpeppers', 'bellpeppers': 'bellpeppers',
  'перець': 'peppers', 'перец': 'peppers', 'papryka': 'peppers', 'paprika': 'peppers',
  'cabbage': 'cabbage', 'капуста': 'cabbage', 'kapusta': 'cabbage', 'kopūstas': 'cabbage', 'varză': 'cabbage', 'col': 'cabbage', 'chou': 'cabbage', 'kohl': 'cabbage', 'cavolo': 'cabbage',
  'corn': 'corn', 'кукурудза': 'corn', 'кукуруза': 'corn', 'kukurydza': 'corn', 'kukurūzai': 'corn', 'porumb': 'corn', 'maíz': 'corn', 'maïs': 'corn', 'mais': 'corn',
  'mushroom': 'mushrooms', 'mushrooms': 'mushrooms', 'гриби': 'mushrooms', 'гриб': 'mushrooms', 'грибы': 'mushrooms', 'grzyby': 'mushrooms', 'grybai': 'mushrooms', 'ciuperci': 'mushrooms', 'champiñón': 'mushrooms', 'champignon': 'mushrooms', 'pilz': 'mushrooms', 'fungo': 'mushrooms', 'funghi': 'mushrooms',
  'eggplant': 'eggplant', 'aubergine': 'eggplant', 'баклажан': 'eggplant', 'баклажани': 'eggplant', 'баклажаны': 'eggplant', 'bakłażan': 'eggplant', 'baklažanas': 'eggplant', 'vânătă': 'eggplant', 'berenjena': 'eggplant', 'melanzana': 'eggplant',
  'zucchini': 'zucchini', 'courgette': 'zucchini', 'кабачок': 'zucchini', 'кабачки': 'zucchini', 'цукіні': 'zucchini', 'cukinia': 'zucchini', 'cukinija': 'zucchini', 'dovlecel': 'zucchini', 'calabacín': 'zucchini',
  'celery': 'celery', 'селера': 'celery', 'сельдерей': 'celery', 'seler': 'celery', 'salierai': 'celery', 'salieras': 'celery', 'țelină': 'celery', 'apio': 'celery', 'céleri': 'celery', 'sellerie': 'celery', 'sedano': 'celery',
  'kale': 'kale', 'кейл': 'kale',
  'beet': 'beets', 'beets': 'beets', 'beetroot': 'beets', 'буряк': 'beets', 'свекла': 'beets', 'свёкла': 'beets', 'burak': 'beets', 'burokėlis': 'beets', 'sfeclă': 'beets', 'remolacha': 'beets', 'betterave': 'beets', 'rübe': 'beets', 'barbabietola': 'beets',
  'radish': 'radish', 'редиска': 'radish', 'редис': 'radish', 'rzodkiewka': 'radish', 'ridikėlis': 'radish', 'ridiche': 'radish', 'rábano': 'radish', 'radis': 'radish', 'rettich': 'radish', 'ravanello': 'radish',
  'peas': 'peas', 'pea': 'peas', 'горох': 'peas', 'горошок': 'peas', 'groszek': 'peas', 'žirniai': 'peas', 'mazăre': 'peas', 'guisante': 'peas', 'petit pois': 'peas', 'erbse': 'peas', 'pisello': 'peas',
  'green beans': 'greenbeans', 'greenbeans': 'greenbeans', 'стручкова квасоля': 'greenbeans', 'стручковая фасоль': 'greenbeans', 'fasolka szparagowa': 'greenbeans',

  // === Grains & Bread ===
  'bread': 'bread', 'хліб': 'bread', 'хлеб': 'bread', 'chleb': 'bread', 'duona': 'bread', 'pâine': 'bread', 'pan': 'bread', 'pain': 'bread', 'brot': 'bread', 'pane': 'bread',
  'rice': 'rice', 'рис': 'rice', 'ryż': 'rice', 'ryžiai': 'rice', 'orez': 'rice', 'arroz': 'rice', 'riz': 'rice', 'reis': 'rice', 'riso': 'rice',
  'pasta': 'pasta', 'макарони': 'pasta', 'макароны': 'pasta', 'makaron': 'pasta', 'makaronai': 'pasta', 'paste': 'pasta',
  'spaghetti': 'spaghetti', 'спагеті': 'spaghetti', 'спагетті': 'spaghetti', 'спагетти': 'spaghetti', 'spagečiai': 'spaghetti',
  'noodles': 'noodles', 'локшина': 'noodles', 'лапша': 'noodles',
  'oats': 'oats', 'oatmeal': 'oatmeal', 'вівсянка': 'oats', 'овсянка': 'oats', 'owsianka': 'oats', 'avižos': 'oats',
  'cereal': 'cereal', 'пластівці': 'cereal', 'хлопья': 'cereal',
  'flour': 'flour', 'борошно': 'flour', 'мука': 'flour', 'mąka': 'flour', 'miltai': 'flour', 'făină': 'flour', 'harina': 'flour', 'farine': 'flour', 'mehl': 'flour', 'farina': 'flour',
  'quinoa': 'quinoa', 'кіноа': 'quinoa', 'киноа': 'quinoa',
  'baguette': 'baguette', 'багет': 'baguette',
  'croissant': 'croissant', 'croissants': 'croissants', 'круасан': 'croissant', 'круасани': 'croissants',

  // === Sweets & Snacks ===
  'donut': 'donuts', 'donuts': 'donuts', 'doughnut': 'donuts', 'doughnuts': 'donuts', 'пончик': 'donuts', 'пончики': 'donuts', 'pączek': 'donuts',
  'chocolate': 'chocolate', 'шоколад': 'chocolate', 'czekolada': 'chocolate', 'šokoladas': 'chocolate', 'ciocolată': 'chocolate',
  'candy': 'candy', 'цукерки': 'candy', 'конфеты': 'candy', 'saldainiai': 'candy', 'bomboane': 'candy',
  'sweets': 'sweets', 'солодощі': 'sweets', 'сладости': 'sweets', 'słodycze': 'sweets', 'dulciuri': 'sweets',
  'chips': 'chips', 'crisps': 'chips', 'чіпси': 'chips', 'чипсы': 'chips', 'chipsy': 'chips', 'traškučiai': 'chips',
  'cookies': 'cookies', 'cookie': 'cookies', 'biscuit': 'cookies', 'biscuits': 'cookies', 'печиво': 'cookies', 'печенье': 'cookies', 'ciastka': 'cookies', 'sausainiai': 'cookies',
  'cake': 'cake', 'торт': 'cake', 'торти': 'cake', 'ciasto': 'cake', 'tortas': 'cake', 'tort': 'cake', 'pastel': 'cake', 'gâteau': 'cake', 'kuchen': 'cake', 'torta': 'cake',
  'ice cream': 'icecream', 'icecream': 'icecream', 'морозиво': 'icecream', 'мороженое': 'icecream', 'lody': 'icecream', 'ledai': 'icecream', 'înghețată': 'icecream', 'helado': 'icecream', 'glace': 'icecream', 'eis': 'icecream', 'gelato': 'icecream',
  'popcorn': 'popcorn', 'попкорн': 'popcorn',

  // === Nuts ===
  'nuts': 'nuts', 'горіхи': 'nuts', 'орехи': 'nuts', 'orzechy': 'nuts', 'riešutai': 'nuts', 'nuci': 'nuts',
  'almonds': 'almonds', 'almond': 'almonds', 'мигдаль': 'almonds', 'миндаль': 'almonds', 'migdały': 'almonds', 'migdolai': 'almonds',
  'peanuts': 'peanuts', 'peanut': 'peanuts', 'арахіс': 'peanuts', 'арахис': 'peanuts', 'orzeszki': 'peanuts',
  'walnuts': 'walnuts', 'walnut': 'walnuts', 'волоський горіх': 'walnuts', 'грецкий орех': 'walnuts', 'грецькі горіхи': 'walnuts',
  'cashews': 'cashews', 'cashew': 'cashews', 'кешью': 'cashews', "кеш'ю": 'cashews',

  // === Condiments & Spices ===
  'oil': 'oil', 'олія': 'oil', 'olej': 'oil', 'aliejus': 'oil', 'ulei': 'oil', 'aceite': 'oil', 'huile': 'oil', 'öl': 'oil', 'olio': 'oil',
  'olive oil': 'oliveoil', 'oliveoil': 'oliveoil', 'оливкова олія': 'oliveoil',
  'sunflower oil': 'sunfloweroil', 'sunfloweroil': 'sunfloweroil', 'соняшникова олія': 'sunfloweroil', 'подсолнечное масло': 'sunfloweroil',
  'sugar': 'sugar', 'цукор': 'sugar', 'сахар': 'sugar', 'cukier': 'sugar', 'cukrus': 'sugar', 'zahăr': 'sugar', 'azúcar': 'sugar', 'sucre': 'sugar', 'zucker': 'sugar', 'zucchero': 'sugar',
  'salt': 'salt', 'сіль': 'salt', 'соль': 'salt', 'sól': 'salt', 'druska': 'salt', 'sare': 'salt', 'sal': 'salt', 'sel': 'salt', 'salz': 'salt', 'sale': 'salt',
  'honey': 'honey', 'мед': 'honey', 'miód': 'honey', 'medus': 'honey', 'miere': 'honey', 'honig': 'honey', 'miele': 'honey',
  'vinegar': 'vinegar', 'оцет': 'vinegar', 'уксус': 'vinegar', 'ocet': 'vinegar', 'actas': 'vinegar', 'oțet': 'vinegar', 'vinagre': 'vinegar', 'vinaigre': 'vinegar', 'essig': 'vinegar', 'aceto': 'vinegar',
  'ketchup': 'ketchup', 'кетчуп': 'ketchup', 'kečupas': 'ketchup',
  'mustard': 'mustard', 'гірчиця': 'mustard', 'горчица': 'mustard', 'musztarda': 'mustard', 'garstyčios': 'mustard',
  'mayonnaise': 'mayonnaise', 'mayo': 'mayonnaise', 'майонез': 'mayonnaise', 'majonez': 'mayonnaise', 'majonezas': 'mayonnaise',
  'sauce': 'sauce', 'соус': 'sauce', 'sos': 'sauce', 'padažas': 'sauce',
  'soy sauce': 'soyasauce', 'soyasauce': 'soyasauce', 'соєвий соус': 'soyasauce', 'соевый соус': 'soyasauce',
  'jam': 'jam', 'джем': 'jam', 'варення': 'jam', 'варенье': 'jam', 'dżem': 'jam', 'uogienė': 'jam',
  'peanut butter': 'peanutbutter', 'peanutbutter': 'peanutbutter', 'арахісова паста': 'peanutbutter', 'арахисовая паста': 'peanutbutter',
  'syrup': 'syrup', 'сироп': 'syrup',
  'spices': 'spices', 'спеції': 'spices', 'специи': 'spices', 'przyprawy': 'spices', 'prieskoniai': 'spices',
  'herbs': 'herbs', 'зелень': 'herbs', 'травы': 'herbs',
  'basil': 'basil', 'базилік': 'basil', 'базилик': 'basil', 'bazylia': 'basil', 'bazilikas': 'basil', 'busuioc': 'basil', 'albahaca': 'basil', 'basilic': 'basil', 'basilikum': 'basil', 'basilico': 'basil',
  'parsley': 'parsley', 'петрушка': 'parsley', 'pietruszka': 'parsley', 'petražolės': 'parsley', 'pătrunjel': 'parsley', 'perejil': 'parsley', 'persil': 'parsley', 'petersilie': 'parsley', 'prezzemolo': 'parsley',
  'dill': 'herbs', 'кріп': 'herbs', 'укроп': 'herbs', 'koper': 'herbs', 'krapai': 'herbs', 'mărar': 'herbs', 'eneldo': 'herbs', 'aneth': 'herbs',
  'oregano': 'oregano', 'орегано': 'oregano',
  'thyme': 'thyme', 'чебрець': 'thyme', 'тимьян': 'thyme',
  'rosemary': 'rosemary', 'розмарин': 'rosemary',
  'cinnamon': 'cinnamon', 'кориця': 'cinnamon', 'корица': 'cinnamon', 'cynamon': 'cinnamon', 'cinamonas': 'cinnamon',
  'ginger': 'ginger', 'імбир': 'ginger', 'имбирь': 'ginger', 'imbir': 'ginger', 'imbieras': 'ginger', 'ghimbir': 'ginger', 'jengibre': 'ginger', 'gingembre': 'ginger', 'ingwer': 'ginger', 'zenzero': 'ginger',
  'vanilla': 'vanilla', 'ваніль': 'vanilla', 'ванілін': 'vanilla', 'ваниль': 'vanilla', 'vanilė': 'vanilla',

  // === Prepared Foods ===
  'pizza': 'pizza', 'піца': 'pizza', 'пицца': 'pizza',
  'burger': 'burger', 'hamburger': 'burger', 'бургер': 'burger', 'гамбургер': 'burger',
  'soup': 'soup', 'суп': 'soup', 'zupa': 'soup', 'sriuba': 'soup', 'supă': 'soup', 'sopa': 'soup', 'soupe': 'soup', 'suppe': 'soup', 'zuppa': 'soup',
  'curry': 'curry', 'карі': 'curry', 'карри': 'curry',
  'sushi': 'sushi', 'суші': 'sushi', 'суши': 'sushi',
  'ramen': 'ramen', 'рамен': 'ramen',
  'lasagna': 'lasagna', 'лазанья': 'lasagna',
};
