/**
 * Comprehensive Product Taxonomy for HOLO Scan Classification
 * 
 * Maps keywords → Location + Category for accurate product classification.
 * Covers virtually all home food storage items.
 * 
 * Structure: { location: { category: keywords[] } }
 */

import type { Location, Category } from '../../types/addItemSchemas.js';

export interface TaxonomyEntry {
  keywords: string[];
  /** Optional: higher priority entries are checked first */
  priority?: number;
}

export type CategoryTaxonomy = Partial<Record<Category, TaxonomyEntry>>;
export type LocationTaxonomy = Record<Location, CategoryTaxonomy>;

/**
 * Master Taxonomy Dictionary
 * Keywords are lowercase, space-normalized for matching
 */
export const PRODUCT_TAXONOMY: LocationTaxonomy = {
  // ============================================================
  // FRIDGE
  // ============================================================
  'Fridge': {
    'Vegetables & Fruits': {
      keywords: [
        // Leafy greens
        'lettuce', 'spinach', 'arugula', 'kale', 'cabbage', 'mixed salad', 'salad mix', 'salad bag',
        'салат', 'шпинат', 'рукола', 'кейл', 'капуста',
        // Herbs
        'parsley', 'dill', 'cilantro', 'basil', 'mint', 'chives', 'fresh herb',
        'петрушка', 'кріп', 'коріандр', 'базилік', 'м\'ята', 'зелена цибуля',
        // Cruciferous
        'broccoli', 'cauliflower', 'brussels sprout',
        'броколі', 'цвітна капуста', 'брюссельська капуста',
        // Root vegetables
        'carrot', 'beet', 'radish', 'turnip', 'ginger', 'celery',
        'морква', 'буряк', 'редис', 'ріпа', 'імбир', 'селера',
        // Alliums
        'onion', 'green onion', 'leek', 'garlic', 'shallot',
        'цибуля', 'порей', 'часник',
        // Nightshades
        'tomato', 'pepper', 'cucumber', 'eggplant', 'zucchini', 'bell pepper',
        'помідор', 'помідори', 'перець', 'огірок', 'огірки', 'баклажан', 'кабачок',
        // Mushrooms
        'mushroom', 'champignon', 'oyster mushroom', 'shiitake', 'portobello',
        'гриб', 'гриби', 'печериця', 'печериці', 'шиітаке', 'глива',
        // Fresh legumes
        'green bean', 'pea pod', 'edamame', 'snap pea', 'sugar pea',
        'зелена квасоля', 'стручок гороху',
        // Pre-cut/prepped
        'washed salad', 'cut fruit', 'veggie stick', 'coleslaw', 'vegetable mix',
        // Fruits
        'apple', 'pear', 'grape', 'berry', 'strawberry', 'blueberry', 'raspberry', 'blackberry',
        'citrus', 'orange', 'lemon', 'lime', 'grapefruit', 'tangerine', 'clementine', 'mandarin',
        'kiwi', 'mango', 'melon', 'watermelon', 'cantaloupe', 'honeydew',
        'avocado', 'banana', 'peach', 'nectarine', 'plum', 'apricot', 'cherry', 'fig',
        'pomegranate', 'passion fruit', 'papaya', 'pineapple', 'coconut',
        'яблуко', 'яблука', 'груша', 'груші', 'виноград', 'ягода', 'ягоди', 'полуниця', 'полуниці', 'чорниця', 'малина',
        'апельсин', 'апельсини', 'лимон', 'лимони', 'лайм', 'грейпфрут', 'мандарин', 'мандарини',
        'ківі', 'манго', 'диня', 'кавун', 'авокадо', 'банан', 'банани', 'персик', 'персики', 'слива', 'сливи', 'абрикос', 'абрикоси', 'вишня', 'вишні',
        // Ukrainian plurals & additional forms
        'морквина', 'буряки', 'цибулина', 'цибулини', 'картопля', 'картоплі',
        'овочі', 'фрукти', 'зелень',
        // Sprouts
        'sprout', 'microgreen', 'bean sprout',
        'проростки', 'мікрозелень',
        // RU
        'овощи', 'фрукты', 'салат', 'помидор', 'помидоры', 'огурец', 'огурцы', 'морковь', 'свекла',
        'капуста', 'лук', 'чеснок', 'картофель', 'картошка', 'перец', 'баклажан', 'кабачок',
        'грибы', 'шампиньон', 'укроп', 'петрушка', 'базилик', 'кинза', 'яблоко', 'яблоки',
        'груша', 'банан', 'апельсин', 'лимон', 'виноград', 'клубника', 'малина', 'черника',
        'арбуз', 'дыня', 'персик', 'слива', 'абрикос', 'вишня', 'авокадо', 'манго', 'ананас', 'имбирь', 'сельдерей',
        // PL
        'warzywa', 'owoce', 'pomidor', 'pomidory', 'ogorek', 'ogórki', 'marchew', 'marchewka',
        'burak', 'buraki', 'kapusta', 'cebula', 'czosnek', 'ziemniak', 'ziemniaki', 'kartofle',
        'papryka', 'bakłażan', 'cukinia', 'pieczarka', 'pieczarki', 'grzyb', 'grzyby',
        'sałata', 'szpinak', 'brokuł', 'kalafior', 'por', 'rzodkiewka',
        'jabłko', 'jabłka', 'gruszka', 'banan', 'pomarańcza', 'cytryna', 'winogrono',
        'truskawka', 'malina', 'borówka', 'arbuz', 'melon', 'brzoskwinia', 'śliwka',
        'koper', 'pietruszka', 'bazylia', 'kolendra', 'mięta',
        // DE
        'gemüse', 'obst', 'tomate', 'tomaten', 'gurke', 'gurken', 'karotte', 'karotten', 'möhre',
        'rübe', 'kartoffel', 'kartoffeln', 'zwiebel', 'knoblauch', 'lauch', 'sellerie',
        'paprika', 'aubergine', 'zucchini', 'pilz', 'pilze', 'champignon',
        'salat', 'spinat', 'brokkoli', 'blumenkohl', 'rosenkohl', 'kohlrabi',
        'apfel', 'äpfel', 'birne', 'banane', 'orange', 'zitrone', 'weintraube', 'traube',
        'erdbeere', 'himbeere', 'heidelbeere', 'wassermelone', 'melone', 'pfirsich', 'pflaume',
        'kirsche', 'avocado', 'mango', 'ananas', 'ingwer',
        'petersilie', 'dill', 'basilikum', 'koriander', 'minze', 'schnittlauch',
        // ES
        'verdura', 'verduras', 'fruta', 'frutas', 'tomate', 'tomates', 'pepino', 'pepinos',
        'zanahoria', 'remolacha', 'patata', 'patatas', 'cebolla', 'ajo', 'puerro', 'apio',
        'pimiento', 'berenjena', 'calabacín', 'champiñón', 'seta', 'setas',
        'lechuga', 'espinaca', 'brócoli', 'coliflor',
        'manzana', 'pera', 'plátano', 'naranja', 'limón', 'uva', 'uvas',
        'fresa', 'frambuesa', 'arándano', 'sandía', 'melón', 'melocotón', 'ciruela',
        'cereza', 'aguacate', 'mango', 'piña', 'jengibre',
        'perejil', 'eneldo', 'albahaca', 'cilantro', 'menta',
        // IT
        'verdura', 'verdure', 'frutta', 'pomodoro', 'pomodori', 'cetriolo', 'cetrioli',
        'carota', 'carote', 'barbabietola', 'patata', 'patate', 'cipolla', 'aglio', 'porro', 'sedano',
        'peperone', 'melanzana', 'zucchina', 'fungo', 'funghi', 'champignon',
        'lattuga', 'spinaci', 'broccoli', 'cavolfiore',
        'mela', 'mele', 'pera', 'banana', 'arancia', 'limone', 'uva',
        'fragola', 'lampone', 'mirtillo', 'anguria', 'melone', 'pesca', 'prugna',
        'ciliegia', 'avocado', 'mango', 'ananas', 'zenzero',
        'prezzemolo', 'aneto', 'basilico', 'coriandolo', 'menta',
        // FR
        'légume', 'légumes', 'fruit', 'fruits', 'tomate', 'tomates', 'concombre',
        'carotte', 'carottes', 'betterave', 'pomme de terre', 'oignon', 'ail', 'poireau', 'céleri',
        'poivron', 'aubergine', 'courgette', 'champignon', 'champignons',
        'laitue', 'épinard', 'brocoli', 'chou-fleur', 'chou',
        'pomme', 'pommes', 'poire', 'banane', 'orange', 'citron', 'raisin',
        'fraise', 'framboise', 'myrtille', 'pastèque', 'melon', 'pêche', 'prune',
        'cerise', 'avocat', 'mangue', 'ananas', 'gingembre',
        'persil', 'aneth', 'basilic', 'coriandre', 'menthe',
        // RO
        'legume', 'fructe', 'roșie', 'roșii', 'castravete', 'castraveti',
        'morcov', 'morcovi', 'sfeclă', 'cartof', 'cartofi', 'ceapă', 'usturoi', 'praz', 'țelină',
        'ardei', 'vinete', 'dovlecel', 'ciupercă', 'ciuperci',
        'salată', 'spanac', 'broccoli', 'conopidă', 'varză',
        'măr', 'mere', 'pară', 'banană', 'portocală', 'lămâie', 'strugure', 'struguri',
        'căpșună', 'zmeură', 'afină', 'pepene', 'piersică', 'prună',
        'cireașă', 'avocado', 'mango', 'ananas', 'ghimbir',
        'pătrunjel', 'mărar', 'busuioc', 'coriandru', 'mentă',
        // LT
        'daržovės', 'vaisiai', 'pomidoras', 'pomidorai', 'agurkas', 'agurkai',
        'morka', 'morkos', 'burokėlis', 'bulvė', 'bulvės', 'svogūnas', 'česnakas', 'poras', 'salierai',
        'paprika', 'baklažanas', 'cukinija', 'grybas', 'grybai',
        'salotos', 'špinatai', 'brokoliai', 'žiediniai kopūstai', 'kopūstas',
        'obuolys', 'obuoliai', 'kriaušė', 'bananas', 'apelsinas', 'citrina', 'vynuogė',
        'braškė', 'avietė', 'mėlynė', 'arbūzas', 'melionas', 'persikas', 'slyva',
        'vyšnia', 'avokadas', 'mangas', 'ananasas', 'imbieras',
        'petražolė', 'krapai', 'bazilikas', 'kalendras', 'mėta',
      ],
      priority: 3,
    },

    'Dairy & Eggs': {
      keywords: [
        // Milk
        'milk', 'cow milk', 'lactose-free', 'goat milk', 'protein milk', 'whole milk', 'skim milk', '2% milk',
        'молоко', 'коров\'яче молоко', 'безлактозне', 'козяче молоко',
        // Plant milks
        'oat milk', 'almond milk', 'soy milk', 'coconut milk', 'rice milk', 'cashew milk', 'plant milk',
        'вівсяне молоко', 'мигдальне молоко', 'соєве молоко', 'кокосове молоко', 'рослинне молоко',
        // Yogurt
        'yogurt', 'yoghurt', 'greek yogurt', 'skyr', 'drinkable yogurt', 'fruit yogurt', 'plain yogurt',
        'йогурт', 'грецький йогурт', 'скір',
        // Fermented dairy
        'kefir', 'ryazhenka', 'buttermilk', 'acidophilus', 'probiotic drink',
        'кефір', 'ряжанка', 'пахта',
        // Cheese
        'cheese', 'cheddar', 'mozzarella', 'parmesan', 'brie', 'camembert', 'gouda', 'swiss cheese',
        'feta', 'blue cheese', 'cream cheese', 'cottage cheese', 'ricotta', 'mascarpone', 'burrata',
        'hard cheese', 'soft cheese', 'semi-hard cheese', 'sliced cheese', 'shredded cheese', 'grated cheese',
        'сир', 'моцарела', 'пармезан', 'фета', 'творог', 'плавлений сир', 'бринза',
        // Cream
        'cream', 'heavy cream', 'whipping cream', 'sour cream', 'creme fraiche', 'cooking cream', 'light cream',
        'вершки', 'сметана', 'збиті вершки',
        // Butter & spreads
        'butter', 'unsalted butter', 'salted butter', 'ghee', 'margarine', 'spread',
        'масло', 'вершкове масло', 'маргарин',
        // Eggs
        'egg', 'chicken egg', 'egg white', 'liquid egg', 'quail egg', 'duck egg', 'organic egg', 'free-range egg',
        'яйце', 'яйця', 'курячі яйця', 'білок',
        // Dairy desserts
        'pudding', 'curd dessert', 'dairy dessert', 'custard', 'flan', 'panna cotta',
        'пудинг', 'сирок', 'десерт молочний',
        // Kids dairy
        'kids yogurt', 'baby yogurt', 'curd bar', 'yogurt pouch',
        'дитячий йогурт', 'сирок дитячий',
        // RU
        'молоко', 'кефир', 'йогурт', 'сметана', 'творог', 'сыр', 'масло сливочное',
        'яйцо', 'яйца', 'сливки', 'ряженка', 'простокваша', 'сырок', 'брынза',
        'моцарелла', 'пармезан', 'маргарин', 'топлёное масло',
        // PL
        'mleko', 'jogurt', 'ser', 'masło', 'jajko', 'jajka', 'śmietana', 'śmietanka',
        'twaróg', 'twarożek', 'kefir', 'maślanka', 'serek',
        'mozzarella', 'parmezan', 'ricotta', 'camembert', 'brie', 'gouda',
        'margaryna', 'budyń',
        // DE
        'milch', 'vollmilch', 'magermilch', 'joghurt', 'käse', 'butter', 'ei', 'eier',
        'sahne', 'schlagsahne', 'schmand', 'quark', 'frischkäse',
        'mozzarella', 'parmesan', 'gouda', 'emmentaler', 'camembert', 'brie',
        'margarine', 'hüttenkäse', 'pudding',
        // ES
        'leche', 'yogur', 'queso', 'mantequilla', 'huevo', 'huevos', 'nata', 'crema',
        'requesón', 'cuajada', 'kéfir',
        'mozzarella', 'parmesano', 'manchego', 'brie', 'gouda',
        'margarina', 'natillas', 'flan',
        // IT
        'latte', 'yogurt', 'formaggio', 'burro', 'uovo', 'uova', 'panna', 'crema',
        'ricotta', 'mascarpone', 'mozzarella', 'parmigiano', 'gorgonzola', 'pecorino',
        'stracchino', 'scamorza', 'provola', 'margarina', 'budino',
        // FR
        'lait', 'yaourt', 'fromage', 'beurre', 'oeuf', 'oeufs', 'crème', 'crème fraîche',
        'fromage blanc', 'petit suisse', 'faisselle',
        'mozzarella', 'parmesan', 'camembert', 'brie', 'roquefort', 'comté', 'gruyère',
        'margarine', 'flan', 'crème dessert',
        // RO
        'lapte', 'iaurt', 'brânză', 'branza', 'unt', 'ou', 'ouă', 'smântână', 'smantana',
        'telemea', 'cașcaval', 'cascaval', 'urda', 'brânză de vaci',
        'margarină', 'margarina',
        // LT
        'pienas', 'jogurtas', 'sūris', 'suris', 'sviestas', 'kiaušinis', 'kiausiniai',
        'grietinė', 'grietinėlė', 'grietine', 'varškė', 'varške', 'kefyras',
        'mocarela', 'parmezanas', 'margarinas', 'pudingas',
      ],
      priority: 5,
    },

    'Meat, Fish & Protein': {
      keywords: [
        // Fresh meat
        'beef', 'pork', 'lamb', 'veal', 'venison', 'rabbit', 'goat meat', 'bison',
        'ground beef', 'minced meat', 'ground pork', 'steak', 'ribeye', 'sirloin', 'tenderloin', 'filet',
        'яловичина', 'свинина', 'баранина', 'телятина', 'фарш', 'м\'ясо',
        // Poultry
        'chicken', 'turkey', 'duck', 'goose', 'quail', 'cornish hen',
        'chicken breast', 'chicken thigh', 'chicken wing', 'chicken leg', 'chicken drumstick', 'whole chicken',
        'turkey breast', 'ground turkey', 'ground chicken',
        'курка', 'курятина', 'куряче філе', 'курячі стегна', 'курячі крильця', 'індичка', 'качка',
        // Fish
        'fish', 'salmon', 'tuna', 'cod', 'tilapia', 'trout', 'halibut', 'sea bass', 'snapper',
        'white fish', 'mackerel', 'sardine', 'anchovy', 'herring', 'carp', 'pike', 'perch',
        'fish fillet', 'fish steak', 'smoked fish', 'gravlax',
        'риба', 'лосось', 'тунець', 'тріска', 'форель', 'скумбрія', 'оселедець',
        // Seafood
        'shrimp', 'prawn', 'mussel', 'crab', 'lobster', 'clam', 'oyster', 'scallop', 'squid', 'calamari', 'octopus',
        'seafood', 'mixed seafood', 'cocktail shrimp',
        'креветки', 'мідії', 'краб', 'кальмар', 'морепродукти',
        // Deli/cured
        'ham', 'turkey slice', 'deli meat', 'salami', 'prosciutto', 'pancetta', 'bacon', 'pepperoni',
        'bologna', 'pastrami', 'corned beef', 'mortadella', 'capicola', 'bresaola',
        'шинка', 'бекон', 'ковбаса', 'ковбаси', 'салямі', 'прошутто',
        // Sausages
        'sausage', 'hot dog', 'frankfurter', 'bratwurst', 'chorizo', 'kielbasa', 'italian sausage',
        'breakfast sausage', 'smoked sausage', 'cooked sausage', 'link sausage',
        'сосиски', 'ковбаски',
        // Ready proteins
        'rotisserie chicken', 'cooked chicken', 'pulled pork', 'sliced meat', 'meat portion',
        // Plant proteins
        'tofu', 'tempeh', 'seitan', 'vegan deli', 'plant protein', 'veggie protein', 'beyond meat', 'impossible',
        'vegan sausage', 'vegan bacon', 'vegan chicken', 'meat alternative', 'mock meat',
        'тофу', 'сейтан',
        // Protein add-ons
        'hummus', 'tzatziki', 'protein pudding', 'protein snack',
        'хумус',
        // Marinated/prepared
        'marinated meat', 'marinated chicken', 'marinated fish', 'kebab', 'cutlet', 'schnitzel', 'meatball',
        // Broths
        'broth', 'stock', 'bone broth', 'chicken broth', 'beef broth',
        'бульйон',
        // RU
        'мясо', 'говядина', 'свинина', 'баранина', 'телятина', 'фарш', 'стейк',
        'курица', 'курятина', 'куриная грудка', 'куриное филе', 'индейка', 'утка',
        'рыба', 'лосось', 'тунец', 'треска', 'форель', 'скумбрия', 'сельдь',
        'креветки', 'мидии', 'краб', 'кальмар', 'морепродукты',
        'ветчина', 'бекон', 'колбаса', 'сосиски', 'сарделька', 'салями',
        'тофу', 'хумус', 'бульон',
        // PL
        'mięso', 'wołowina', 'wieprzowina', 'baranina', 'cielęcina', 'mielone',
        'stek', 'polędwica', 'schab', 'karkówka',
        'kurczak', 'pierś kurczaka', 'udko', 'skrzydełko', 'indyk', 'kaczka',
        'ryba', 'łosoś', 'tuńczyk', 'dorsz', 'pstrąg', 'makrela', 'śledź',
        'krewetki', 'małże', 'krab', 'kalmar', 'owoce morza',
        'szynka', 'boczek', 'kiełbasa', 'parówka', 'parówki', 'kabanos', 'salami',
        'tofu', 'hummus',
        // DE
        'fleisch', 'rindfleisch', 'schweinefleisch', 'lammfleisch', 'kalbfleisch', 'hackfleisch',
        'steak', 'schnitzel', 'braten',
        'hähnchen', 'hühnchen', 'hühnerbrust', 'putenfleisch', 'pute', 'ente',
        'fisch', 'lachs', 'thunfisch', 'kabeljau', 'forelle', 'makrele', 'hering',
        'garnele', 'garnelen', 'krabbe', 'tintenfisch', 'meeresfrüchte',
        'schinken', 'speck', 'wurst', 'bratwurst', 'würstchen', 'salami',
        'tofu', 'hummus',
        // ES
        'carne', 'ternera', 'cerdo', 'cordero', 'carne picada', 'carne molida',
        'filete', 'bistec', 'chuleta',
        'pollo', 'pechuga', 'muslo', 'ala', 'pavo', 'pato',
        'pescado', 'salmón', 'atún', 'bacalao', 'trucha', 'caballa', 'sardina',
        'camarón', 'camarones', 'gamba', 'gambas', 'mejillón', 'cangrejo', 'calamar', 'marisco', 'mariscos',
        'jamón', 'tocino', 'chorizo', 'salchicha', 'salchichón', 'salami',
        'tofu', 'hummus',
        // IT
        'carne', 'manzo', 'maiale', 'agnello', 'vitello', 'carne macinata',
        'bistecca', 'filetto', 'costata',
        'pollo', 'petto di pollo', 'coscia', 'tacchino', 'anatra',
        'pesce', 'salmone', 'tonno', 'merluzzo', 'trota', 'sgombro', 'sardina', 'acciuga',
        'gambero', 'gamberetti', 'cozza', 'granchio', 'calamaro', 'frutti di mare',
        'prosciutto', 'pancetta', 'salame', 'salsiccia', 'bresaola', 'mortadella', 'speck',
        'tofu', 'hummus',
        // FR
        'viande', 'boeuf', 'porc', 'agneau', 'veau', 'viande hachée', 'steak',
        'filet', 'entrecôte', 'côtelette',
        'poulet', 'blanc de poulet', 'cuisse', 'dinde', 'canard',
        'poisson', 'saumon', 'thon', 'cabillaud', 'truite', 'maquereau', 'sardine', 'hareng',
        'crevette', 'crevettes', 'moule', 'moules', 'crabe', 'calamar', 'fruits de mer',
        'jambon', 'lard', 'lardons', 'saucisse', 'saucisson', 'salami', 'rillettes',
        'tofu', 'houmous',
        // RO
        'carne', 'vită', 'porc', 'miel', 'vițel', 'carne tocată',
        'friptură', 'mușchi', 'antricot',
        'pui', 'piept de pui', 'pulpă', 'curcan', 'rață',
        'pește', 'somon', 'ton', 'cod', 'păstrăv', 'macrou', 'sardină', 'hering',
        'creveți', 'midii', 'crab', 'calamar', 'fructe de mare',
        'șuncă', 'bacon', 'cârnați', 'salam', 'cârnat',
        'tofu', 'humus',
        // LT
        'mėsa', 'jautiena', 'kiauliena', 'aviena', 'veršiena', 'malta mėsa', 'maltiena',
        'kepsnys', 'nugarinė',
        'vištiena', 'vištos krūtinėlė', 'šlaunelė', 'kalakutiena', 'antis', 'antiena',
        'žuvis', 'lašiša', 'tunas', 'menkė', 'upėtakis', 'skumbrė', 'silkė',
        'krevetės', 'midijos', 'krabas', 'kalmaras', 'jūros gėrybės',
        'kumpis', 'šoninė', 'dešra', 'dešrelė', 'dešrelės', 'salami',
        'tofu', 'humusas',
      ],
      priority: 4,
    },

    'Grains & Bakery': {
      keywords: [
        // Bread
        'bread', 'loaf', 'sandwich bread', 'white bread', 'whole wheat bread', 'rye bread', 'sourdough',
        'multigrain bread', 'gluten-free bread', 'brioche', 'challah',
        'хліб', 'буханець', 'білий хліб', 'чорний хліб', 'житній хліб',
        // Flatbreads
        'wrap', 'tortilla', 'pita', 'naan', 'lavash', 'flatbread', 'roti', 'chapati',
        'тортилья', 'піта', 'лаваш',
        // Rolls & buns
        'bagel', 'bun', 'roll', 'hamburger bun', 'hot dog bun', 'dinner roll', 'kaiser roll',
        'croissant', 'danish', 'pain au chocolat', 'cinnamon roll',
        'бейгл', 'булка', 'булочка', 'круасан',
        // Fresh pasta
        'fresh pasta', 'fresh gnocchi', 'fresh ravioli', 'fresh tortellini', 'refrigerated pasta',
        'свіжа паста', 'ньокі',
        // Dough
        'pizza dough', 'pastry dough', 'puff pastry', 'pie crust', 'filo dough', 'phyllo',
        'cookie dough', 'biscuit dough', 'crescent roll dough',
        'тісто', 'листкове тісто',
        // Cooked grains
        'cooked rice', 'cooked quinoa', 'cooked buckwheat', 'meal prep grain', 'grain bowl',
        // Batters
        'pancake batter', 'waffle batter', 'overnight oats', 'prepared batter',
        // RU
        'хлеб', 'батон', 'булка', 'лаваш', 'лепёшка', 'багет', 'круассан',
        // PL
        'chleb', 'bułka', 'bułki', 'rogalik', 'bagietka', 'croissant',
        // DE
        'brot', 'brötchen', 'semmel', 'brezel', 'croissant', 'baguette',
        // ES
        'pan', 'barra de pan', 'bollo', 'bollería', 'croissant', 'baguette',
        // IT
        'pane', 'panino', 'focaccia', 'ciabatta', 'grissini', 'cornetto', 'brioche',
        // FR
        'pain', 'baguette', 'croissant', 'brioche', 'pain de mie', 'ficelle',
        // RO
        'pâine', 'paine', 'chiflă', 'cornulețe', 'croissant', 'baghetă',
        // LT
        'duona', 'bandelė', 'batonas', 'kruasanas', 'bagetė',
      ],
    },

    'Fats & Oils': {
      keywords: [
        // Butter spreads
        'butter spread', 'soft butter', 'butter blend', 'compound butter', 'garlic butter',
        // Cooking fats
        'lard', 'duck fat', 'goose fat', 'tallow', 'schmaltz', 'bacon fat',
        'сало', 'смалець',
        // Specialty oils (refrigerated)
        'flaxseed oil', 'walnut oil', 'truffle oil', 'pumpkin seed oil', 'hemp oil',
        'лляна олія', 'горіхова олія',
        // Guacamole/avocado
        'guacamole', 'avocado dip', 'avocado spread',
        'гуакамоле',
        // RU
        'сало', 'смалец', 'топлёный жир',
        // PL
        'smalec', 'słonina',
        // DE
        'schmalz', 'griebenschmalz',
        // ES
        'manteca', 'manteca de cerdo',
        // IT
        'strutto', 'lardo',
        // FR
        'saindoux', 'graisse',
        // RO
        'untură', 'slănină',
        // LT
        'taukai', 'lašiniai',
      ],
    },

    'Ready Meals & Leftovers': {
      keywords: [
        // Meal prep
        'meal prep', 'prepped meal', 'lunch box', 'bento', 'portion', 'leftover',
        'залишки', 'готова їжа',
        // Soups & stews
        'soup', 'stew', 'borscht', 'chili', 'goulash', 'curry', 'broth container',
        'суп', 'борщ', 'рагу', 'гуляш', 'карі',
        // Cooked dishes
        'cooked rice', 'cooked pasta', 'stir-fry', 'casserole', 'lasagna portion',
        // Salads
        'salad kit', 'prepared salad', 'salad bowl', 'coleslaw', 'potato salad', 'pasta salad',
        // Sandwiches
        'sandwich', 'sub', 'hoagie', 'club sandwich', 'wrap sandwich',
        'сендвіч',
        // Takeout
        'takeout', 'take-out', 'pizza slice', 'leftover pizza', 'restaurant leftover',
        // Sauced dishes
        'sauce container', 'gravy', 'prepared dish', 'ready to eat',
        // Baby food (opened)
        'opened baby food', 'baby puree',
        // RU
        'суп', 'борщ', 'рагу', 'гуляш', 'каша', 'остатки', 'готовая еда', 'бутерброд',
        // PL
        'zupa', 'barszcz', 'gulasz', 'resztki', 'gotowe jedzenie', 'kanapka',
        // DE
        'suppe', 'eintopf', 'gulasch', 'reste', 'fertiggericht', 'belegtes brötchen',
        // ES
        'sopa', 'guiso', 'estofado', 'sobras', 'comida preparada', 'bocadillo',
        // IT
        'zuppa', 'minestrone', 'stufato', 'avanzi', 'pasto pronto', 'panino',
        // FR
        'soupe', 'potage', 'ragoût', 'restes', 'plat préparé', 'sandwich',
        // RO
        'supă', 'ciorbă', 'tocană', 'gulaș', 'resturi', 'mâncare gata',
        // LT
        'sriuba', 'troškinys', 'likučiai', 'paruoštas maistas', 'sumuštinis',
      ],
    },

    'Sweets & Snacks': {
      keywords: [
        // Chocolate brands (high priority - avoid dairy false positives)
        'milka', 'lindt', 'ferrero', 'kinder', 'nutella', 'oreo', 'snickers', 'mars', 'twix',
        'bounty', 'kitkat', 'kit kat', 'toblerone', 'raffaello', 'ritter sport', 'cadbury',
        'hershey', 'reese', 'maltesers', 'm&m', 'skittles', 'haribo', 'trolli',
        'roshen', 'корона', 'рошен', 'світоч', 'svitoch', 'avk',
        // Chocolate
        'chocolate', 'chocolate bar', 'praline', 'truffle chocolate', 'bonbon',
        'шоколад', 'шоколадка', 'цукерка',
        // Candy
        'candy', 'gummy', 'jelly bean', 'licorice', 'lollipop', 'caramel', 'toffee', 'fudge',
        'цукерки', 'желейки', 'карамель',
        // Cakes & pastries
        'cake', 'pastry', 'donut', 'doughnut', 'eclair', 'muffin', 'cupcake',
        'торт', 'тістечко', 'пончик', 'еклер', 'мафін', 'капкейк',
        // Specialty desserts
        'cheesecake', 'tiramisu', 'mousse', 'pudding cup', 'cream puff', 'profiterole',
        'чізкейк', 'тірамісу', 'мус',
        // Cookies & biscuits
        'cookie', 'biscuit', 'wafer', 'cracker snack', 'sweet cracker',
        'печиво', 'вафля', 'бісквіт',
        // Chips & savory snacks
        'chip', 'crisp', 'pretzel', 'popcorn', 'nut snack', 'trail mix', 'snack mix',
        'чіпси', 'крекер', 'снек', 'попкорн',
        // Dips
        'salsa', 'dip', 'cheese dip', 'bean dip', 'spinach dip', 'onion dip',
        'сальса',
        // Fresh dessert
        'fruit cup', 'berry bowl', 'fruit salad', 'parfait',
        // RU
        'шоколад', 'конфеты', 'конфета', 'торт', 'пирожное', 'печенье', 'вафля',
        'мармелад', 'карамель', 'чипсы', 'крекер', 'снеки', 'попкорн', 'пончик', 'кекс',
        // PL
        'czekolada', 'cukierek', 'cukierki', 'ciasto', 'ciastko', 'ciasteczko',
        'herbatnik', 'wafel', 'wafle', 'chipsy', 'krakersy', 'popcorn', 'pączek', 'muffinka',
        // DE
        'schokolade', 'bonbon', 'bonbons', 'kuchen', 'torte', 'gebäck', 'keks', 'plätzchen',
        'waffel', 'chips', 'kräcker', 'popcorn', 'donut', 'muffin',
        // ES
        'chocolate', 'caramelo', 'caramelos', 'tarta', 'pastel', 'galleta', 'galletas',
        'oblea', 'patatas fritas', 'palomitas', 'rosquilla', 'magdalena',
        // IT
        'cioccolato', 'caramella', 'caramelle', 'torta', 'dolce', 'biscotto', 'biscotti',
        'cialda', 'patatine', 'cracker', 'popcorn', 'ciambella', 'muffin',
        // FR
        'chocolat', 'bonbon', 'bonbons', 'gâteau', 'pâtisserie', 'biscuit', 'gaufrette',
        'chips', 'crackers', 'popcorn', 'beignet', 'muffin',
        // RO
        'ciocolată', 'ciocolata', 'bomboană', 'bomboane', 'tort', 'prăjitură', 'prajitura',
        'biscuit', 'napolitană', 'chipsuri', 'floricele', 'gogoașă', 'brioșă',
        // LT
        'šokoladas', 'saldainis', 'saldainiai', 'tortas', 'pyragaitis', 'sausainis', 'sausainiai',
        'vafliai', 'traškučiai', 'krekeriai', 'spragėsiai', 'spurga', 'keksas',
      ],
      priority: 3,
    },

    'Drinks': {
      keywords: [
        // Juices
        'juice', 'orange juice', 'apple juice', 'grape juice', 'cranberry juice', 'fruit juice',
        'vegetable juice', 'tomato juice', 'carrot juice', 'fresh juice', 'cold-pressed juice',
        'сік', 'апельсиновий сік', 'яблучний сік', 'фреш',
        // Soda & carbonated
        'soda', 'cola', 'coke', 'pepsi', 'sprite', 'fanta', 'ginger ale', '7up', 'dr pepper',
        'sparkling drink', 'carbonated drink', 'tonic', 'club soda',
        'газовані напої', 'кола',
        // Lemonade & iced tea
        'lemonade', 'iced tea', 'sweet tea', 'arnold palmer', 'fruit punch',
        'лимонад', 'холодний чай',
        // Smoothies & shakes
        'smoothie', 'milkshake', 'protein shake', 'fruit smoothie', 'green smoothie',
        'смузі', 'молочний коктейль',
        // Energy & sports
        'energy drink', 'red bull', 'monster', 'sports drink', 'gatorade', 'powerade', 'electrolyte',
        'енергетик',
        // Water
        'water bottle', 'sparkling water', 'flavored water', 'coconut water', 'mineral water',
        'вода', 'мінеральна вода', 'газована вода',
        // Plant-based drinks (ready to drink)
        'iced coffee', 'cold brew', 'frappuccino', 'iced latte', 'kombucha', 'kvas', 'kvass',
        'холодна кава', 'комбуча', 'квас',
        // Напої (drinks general)
        'напій', 'напої',
        // RU
        'сок', 'апельсиновый сок', 'яблочный сок', 'газировка', 'лимонад',
        'смузи', 'молочный коктейль', 'энергетик', 'квас', 'компот', 'морс',
        // PL
        'sok', 'sok pomarańczowy', 'sok jabłkowy', 'napój gazowany', 'lemoniada',
        'koktajl', 'koktajl mleczny', 'napój energetyczny', 'kompot',
        // DE
        'saft', 'orangensaft', 'apfelsaft', 'limonade', 'brause', 'sprudel',
        'smoothie', 'milchshake', 'energiegetränk', 'getränk',
        // ES
        'zumo', 'jugo', 'zumo de naranja', 'refresco', 'limonada',
        'batido', 'bebida energética', 'bebida',
        // IT
        'succo', 'succo d\'arancia', 'bibita', 'limonata', 'frullato',
        'bevanda energetica', 'bevanda',
        // FR
        'jus', 'jus d\'orange', 'jus de pomme', 'soda', 'limonade',
        'smoothie', 'milk-shake', 'boisson énergétique', 'boisson',
        // RO
        'suc', 'suc de portocale', 'suc de mere', 'băutură carbogazoasă', 'limonadă',
        'smoothie', 'băutură energizantă', 'băutură',
        // LT
        'sultys', 'apelsinų sultys', 'obuolių sultys', 'gazuotas gėrimas', 'limonadas',
        'kokteilis', 'energinis gėrimas', 'gėrimas',
      ],
      priority: 3,
    },
  },

  // ============================================================
  // FREEZER
  // ============================================================
  'Freezer': {
    'Frozen Protein': {
      keywords: [
        // Frozen meat
        'frozen beef', 'frozen pork', 'frozen lamb', 'frozen minced', 'frozen ground',
        'frozen chicken', 'frozen turkey', 'frozen duck', 'frozen poultry',
        'заморожена яловичина', 'заморожена свинина', 'заморожена курка', 'заморожена індичка',
        // Frozen fish & seafood
        'frozen fish', 'frozen salmon', 'frozen tuna', 'frozen cod', 'frozen tilapia',
        'fish stick', 'fish finger', 'frozen fillet', 'frozen seafood',
        'frozen shrimp', 'frozen prawn', 'frozen mussel', 'frozen calamari', 'frozen crab',
        'заморожена риба', 'заморожений лосось', 'заморожені креветки', 'заморожені морепродукти',
        // Frozen plant protein
        'veggie burger', 'frozen tofu', 'frozen tempeh', 'vegan nugget', 'plant burger',
        'frozen beyond', 'frozen impossible',
        // Ready protein items
        'frozen nugget', 'chicken nugget', 'frozen meatball', 'frozen cutlet', 'frozen schnitzel',
        'frozen dumpling', 'meat dumpling', 'pelmeni', 'gyoza',
        'наггетси', 'пельмені', 'котлети',
        // RU
        'замороженное мясо', 'замороженная курица', 'замороженная рыба', 'замороженные креветки',
        'замороженные морепродукты', 'наггетсы', 'котлеты замороженные', 'пельмени',
        // PL
        'mrożone mięso', 'mrożony kurczak', 'mrożona ryba', 'mrożone krewetki',
        'mrożone owoce morza', 'nuggetsy', 'kotlety mrożone', 'pierogi mrożone',
        // DE
        'tiefkühl fleisch', 'tiefkühl hähnchen', 'tiefkühl fisch', 'tiefkühl garnelen',
        'tiefkühl meeresfrüchte', 'nuggets', 'frikadelle', 'schnitzel tiefkühl',
        // ES
        'carne congelada', 'pollo congelado', 'pescado congelado', 'camarones congelados',
        'mariscos congelados', 'nuggets', 'croquetas congeladas',
        // IT
        'carne surgelata', 'pollo surgelato', 'pesce surgelato', 'gamberi surgelati',
        'frutti di mare surgelati', 'nuggets', 'cotoletta surgelata',
        // FR
        'viande surgelée', 'poulet surgelé', 'poisson surgelé', 'crevettes surgelées',
        'fruits de mer surgelés', 'nuggets', 'escalope surgelée',
        // RO
        'carne congelată', 'pui congelat', 'pește congelat', 'creveți congelați',
        'fructe de mare congelate',
        // LT
        'šaldyta mėsa', 'šaldyta vištiena', 'šaldyta žuvis', 'šaldytos krevetės',
      ],
    },

    'Frozen Veggies': {
      keywords: [
        // Single vegetables
        'frozen pea', 'frozen corn', 'frozen broccoli', 'frozen cauliflower', 'frozen spinach',
        'frozen green bean', 'frozen carrot', 'frozen brussels', 'frozen asparagus',
        'frozen edamame', 'frozen artichoke', 'frozen okra',
        'заморожений горох', 'заморожена кукурудза', 'заморожене броколі', 'заморожений шпинат',
        // Vegetable blends
        'frozen vegetable', 'vegetable mix', 'stir-fry mix', 'soup mix', 'mixed vegetable',
        'frozen blend', 'california blend', 'asian blend', 'mediterranean mix',
        'заморожені овочі', 'овочева суміш',
        // Frozen herbs
        'frozen herb', 'frozen dill', 'frozen parsley', 'herb cube',
        'заморожена зелень', 'заморожений кріп',
        // Frozen mushrooms & others
        'frozen mushroom', 'frozen onion', 'frozen pepper',
        'заморожені гриби',
        // Frozen fruit for smoothies (can also be Ice & Smoothies)
        'frozen berry', 'frozen mango', 'frozen strawberry', 'frozen blueberry',
        'frozen raspberry', 'frozen fruit', 'smoothie fruit',
        'заморожені ягоди', 'заморожені фрукти',
        // RU
        'замороженные овощи', 'овощная смесь замороженная', 'замороженные ягоды', 'замороженные фрукты',
        'замороженный горошек', 'замороженная кукуруза', 'замороженный шпинат', 'замороженные грибы',
        // PL
        'mrożone warzywa', 'mieszanka warzywna', 'mrożone owoce', 'mrożone jagody',
        'mrożony groszek', 'mrożona kukurydza', 'mrożony szpinak', 'mrożone grzyby',
        // DE
        'tiefkühl gemüse', 'gemüsemischung', 'tiefkühl obst', 'tiefkühl beeren',
        'tiefkühl erbsen', 'tiefkühl mais', 'tiefkühl spinat', 'tiefkühl pilze',
        // ES
        'verduras congeladas', 'mezcla de verduras', 'frutas congeladas', 'bayas congeladas',
        'guisantes congelados', 'maíz congelado', 'espinacas congeladas',
        // IT
        'verdure surgelate', 'misto di verdure', 'frutta surgelata', 'frutti di bosco surgelati',
        'piselli surgelati', 'mais surgelato', 'spinaci surgelati',
        // FR
        'légumes surgelés', 'mélange de légumes', 'fruits surgelés', 'baies surgelées',
        'petits pois surgelés', 'maïs surgelé', 'épinards surgelés',
        // RO
        'legume congelate', 'amestec de legume', 'fructe congelate',
        'mazăre congelată', 'porumb congelat', 'spanac congelat',
        // LT
        'šaldytos daržovės', 'daržovių mišinys', 'šaldyti vaisiai', 'šaldytos uogos',
        'šaldyti žirniai', 'šaldyti kukurūzai', 'šaldyti špinatai',
      ],
    },

    'Ready Meals': {
      keywords: [
        // Frozen pizza & Italian
        'frozen pizza', 'frozen lasagna', 'frozen casserole', 'frozen pasta dish',
        'заморожена піца', 'заморожена лазанья',
        // Dumplings & Eastern European
        'vareniki', 'vareniky', 'pierogi', 'perogy', 'frozen dumpling',
        'khinkali', 'manti', 'frozen ravioli',
        'вареники', 'пельмені', 'хінкалі',
        // Asian
        'gyoza', 'spring roll', 'egg roll', 'wonton', 'dim sum', 'bao', 'frozen sushi',
        'гьоза', 'спрінг рол',
        // Frozen soups & bowls
        'frozen soup', 'frozen bowl', 'tv dinner', 'frozen entree', 'microwave meal',
        'frozen burrito', 'frozen breakfast',
        // Potatoes
        'french fries', 'fries', 'frozen fries', 'wedges', 'hash brown', 'tater tot',
        'frozen potato', 'potato croquette',
        'заморожена картопля', 'картопля фрі',
        // Baked items
        'frozen croissant', 'frozen puff pastry', 'frozen bread roll',
        'unbaked', 'bake at home',
        // RU
        'замороженная пицца', 'замороженная лазанья', 'вареники замороженные', 'пельмени',
        'замороженный картофель', 'картофель фри', 'замороженные блинчики',
        // PL
        'mrożona pizza', 'mrożona lasagne', 'pierogi', 'krokiety mrożone',
        'frytki mrożone', 'mrożone naleśniki',
        // DE
        'tiefkühlpizza', 'tiefkühl lasagne', 'tiefkühl pommes', 'pommes frites',
        'tiefkühl knödel', 'tiefkühl schnitzel',
        // ES
        'pizza congelada', 'lasaña congelada', 'empanada congelada',
        'patatas fritas congeladas', 'croquetas congeladas',
        // IT
        'pizza surgelata', 'lasagna surgelata', 'ravioli surgelati',
        'patatine fritte surgelate', 'crocchette surgelate',
        // FR
        'pizza surgelée', 'lasagne surgelée', 'frites surgelées',
        'quiche surgelée', 'crêpes surgelées',
        // RO
        'pizza congelată', 'lasagna congelată', 'cartofi congelați',
        // LT
        'šaldyta pica', 'šaldyta lazanija', 'šaldytos bulvytės',
      ],
    },

    'Desserts': {
      keywords: [
        // Ice cream
        'ice cream', 'gelato', 'sorbet', 'frozen yogurt', 'ice cream bar', 'ice cream sandwich',
        'ice cream cake', 'sundae', 'pint', 'tub',
        'морозиво', 'джелато', 'сорбет',
        // Frozen cakes & pastries
        'frozen cake', 'frozen pie', 'frozen cheesecake', 'frozen eclair', 'frozen pastry',
        'frozen cream puff',
        'заморожений торт',
        // Frozen breakfast sweets
        'frozen pancake', 'frozen waffle', 'frozen french toast', 'toaster pastry',
        // Asian desserts
        'mochi', 'mochi ice cream', 'frozen dango',
        'моті',
        // Ready to bake
        'cookie dough', 'brownie batter', 'frozen cookie', 'frozen brownie',
        'cinnabon', 'cinnamon roll',
        // RU
        'мороженое', 'пломбир', 'сорбет', 'замороженный торт', 'замороженный пирог',
        // PL
        'lody', 'sorbet', 'mrożony tort', 'mrożone ciasto',
        // DE
        'eiscreme', 'eis', 'sorbet', 'tiefkühltorte', 'tiefkühlkuchen',
        // ES
        'helado', 'sorbete', 'tarta congelada', 'pastel congelado',
        // IT
        'gelato', 'sorbetto', 'torta surgelata', 'semifreddo',
        // FR
        'glace', 'sorbet', 'gâteau surgelé', 'bûche glacée',
        // RO
        'înghețată', 'inghetata', 'sorbet', 'tort congelat',
        // LT
        'ledai', 'sorbetas', 'šaldytas tortas',
      ],
    },

    'Ice & Smoothies': {
      keywords: [
        // Ice
        'ice cube', 'crushed ice', 'ice pack', 'party ice', 'ice bag',
        'кубики льоду', 'лід',
        // Smoothie packs
        'smoothie pack', 'smoothie mix', 'acai pack', 'pitaya pack', 'smoothie bowl',
        'frozen acai', 'frozen pitaya',
        'пакет для смузі',
        // Frozen fruit for smoothies
        'frozen banana', 'frozen mango chunk', 'frozen pineapple', 'frozen peach',
        'frozen spinach cube', 'greens cube', 'frozen kale',
        'заморожений банан', 'заморожене манго',
        // Popsicles
        'popsicle', 'ice pop', 'ice lolly', 'fruit bar', 'frozen fruit bar',
        'outshine', 'frozen treat',
        'ескімо', 'фруктовий лід',
        // RU
        'кубики льда', 'лёд', 'эскимо', 'фруктовый лёд',
        // PL
        'kostki lodu', 'lód', 'lody na patyku',
        // DE
        'eiswürfel', 'eis am stiel',
        // ES
        'cubitos de hielo', 'hielo', 'paleta', 'polo',
        // IT
        'cubetti di ghiaccio', 'ghiaccio', 'ghiacciolo',
        // FR
        'glaçons', 'glace', 'esquimau',
        // RO
        'cuburi de gheață', 'gheață', 'înghețată pe băț',
        // LT
        'ledo kubeliai', 'ledas', 'ledai ant pagaliuko',
      ],
    },
  },

  // ============================================================
  // PANTRY
  // ============================================================
  'Pantry': {
    'Grains & Pasta': {
      keywords: [
        // Rice
        'rice', 'white rice', 'brown rice', 'jasmine rice', 'basmati rice', 'wild rice',
        'arborio', 'sushi rice', 'sticky rice', 'rice bag',
        'рис', 'білий рис', 'коричневий рис', 'басматі', 'жасминовий рис',
        // Oats
        'oat', 'rolled oats', 'steel-cut oats', 'instant oats', 'oatmeal', 'quick oats',
        'вівсянка', 'вівсяні пластівці',
        // Other grains
        'buckwheat', 'quinoa', 'couscous', 'bulgur', 'millet', 'farro', 'barley', 'spelt',
        'amaranth', 'teff', 'freekeh', 'kasha',
        'гречка', 'кіноа', 'кускус', 'булгур', 'пшоно', 'перлова крупа', 'ячмінь',
        // Pasta
        'pasta', 'spaghetti', 'penne', 'fusilli', 'farfalle', 'rigatoni', 'linguine',
        'fettuccine', 'tagliatelle', 'orzo', 'macaroni', 'elbow', 'shell', 'rotini',
        'lasagna sheet', 'cannelloni', 'egg noodle', 'udon', 'soba', 'rice noodle', 'vermicelli',
        'ramen', 'instant noodle', 'noodle',
        'макарони', 'паста', 'спагеті', 'локшина', 'вермішель',
        // Cereals
        'cereal', 'muesli', 'granola', 'corn flakes', 'bran flakes', 'cheerios',
        'breakfast cereal', 'kids cereal',
        'мюслі', 'гранола', 'пластівці',
        // Crackers & crisp bread
        'cracker', 'crispbread', 'rice cake', 'matzo', 'water cracker',
        'крекер', 'хлібці',
        // Breadcrumbs
        'breadcrumb', 'panko', 'crouton',
        'панірувальні сухарі',
        // Instant
        'instant porridge', 'oatmeal cup', 'instant rice',
        // RU
        'рис', 'гречка', 'овсянка', 'пшено', 'перловка', 'булгур', 'кускус', 'киноа', 'ячмень',
        'макароны', 'спагетти', 'лапша', 'вермишель', 'мюсли', 'гранола', 'хлопья',
        'крупа', 'каша', 'сухари', 'крекер',
        // PL
        'ryż', 'kasza', 'kasza gryczana', 'owsianka', 'płatki owsiane', 'kasza jaglana',
        'kasza jęczmienna', 'bulgur', 'kuskus', 'komosa ryżowa',
        'makaron', 'spaghetti', 'penne', 'łazanki', 'kluski', 'musli', 'granola', 'płatki',
        'sucharki', 'krakersy',
        // DE
        'reis', 'buchweizen', 'haferflocken', 'haferbrei', 'hirse', 'graupen',
        'bulgur', 'couscous', 'quinoa', 'gerste',
        'nudeln', 'spaghetti', 'penne', 'makkaroni', 'müsli', 'granola', 'cornflakes',
        'knäckebrot', 'zwieback',
        // ES
        'arroz', 'avena', 'trigo', 'cebada', 'mijo', 'quinoa', 'cuscús', 'bulgur',
        'pasta', 'espaguetis', 'macarrones', 'fideos', 'tallarines',
        'cereales', 'muesli', 'granola', 'galletas saladas',
        // IT
        'riso', 'avena', 'farro', 'orzo', 'miglio', 'quinoa', 'couscous', 'bulgur',
        'pasta', 'spaghetti', 'penne', 'fusilli', 'rigatoni', 'tagliatelle', 'maccheroni',
        'cereali', 'muesli', 'granola', 'crackers', 'grissini',
        // FR
        'riz', 'avoine', 'flocons d\'avoine', 'sarrasin', 'boulgour', 'semoule',
        'quinoa', 'orge', 'millet', 'épeautre',
        'pâtes', 'spaghetti', 'penne', 'macaroni', 'nouilles', 'vermicelle',
        'céréales', 'muesli', 'granola', 'biscottes',
        // RO
        'orez', 'hrișcă', 'ovăz', 'fulgi de ovăz', 'mei', 'orz', 'bulgur', 'cușcuș',
        'paste', 'spaghete', 'macaroane', 'tăiței', 'fidea',
        'cereale', 'musli', 'granola', 'pesmeți', 'biscuiți',
        // LT
        'ryžiai', 'grikiai', 'avižos', 'avižiniai dribsniai', 'soros', 'miežiai',
        'bulguras', 'kuskusas', 'bolivinė balanda',
        'makaronai', 'spagečiai', 'vermišeliai', 'kruopos',
        'dribsniai', 'muesli', 'granola', 'džiūvėsiai',
      ],
    },

    'Legumes & Beans': {
      keywords: [
        // Dry beans
        'bean', 'dry bean', 'kidney bean', 'black bean', 'white bean', 'pinto bean',
        'navy bean', 'cannellini', 'great northern', 'lima bean', 'butter bean',
        'квасоля', 'чорна квасоля', 'біла квасоля',
        // Lentils
        'lentil', 'red lentil', 'green lentil', 'brown lentil', 'black lentil', 'french lentil',
        'сочевиця', 'червона сочевиця', 'зелена сочевиця',
        // Chickpeas & peas
        'chickpea', 'garbanzo', 'split pea', 'yellow pea', 'green split pea',
        'нут', 'горох',
        // Other legumes
        'soybean', 'mung bean', 'adzuki', 'black eyed pea', 'fava bean',
        'соя',
        // Dried snacks
        'dried edamame', 'roasted chickpea', 'bean snack',
        // RU
        'фасоль', 'чечевица', 'горох', 'нут', 'бобы', 'соя',
        // PL
        'fasola', 'soczewica', 'groch', 'ciecierzyca', 'bób', 'soja',
        // DE
        'bohne', 'bohnen', 'linse', 'linsen', 'erbse', 'erbsen', 'kichererbse', 'kichererbsen', 'soja',
        // ES
        'judía', 'judías', 'frijol', 'frijoles', 'lenteja', 'lentejas', 'garbanzo', 'garbanzos', 'soja', 'guisante',
        // IT
        'fagiolo', 'fagioli', 'lenticchia', 'lenticchie', 'cece', 'ceci', 'soia', 'pisello', 'fava',
        // FR
        'haricot', 'haricots', 'lentille', 'lentilles', 'pois chiche', 'pois', 'soja', 'fève',
        // RO
        'fasole', 'linte', 'năut', 'mazăre', 'soia', 'bob',
        // LT
        'pupelė', 'pupelės', 'lęšiai', 'avinžirniai', 'žirniai', 'soja',
      ],
    },

    'Spices & Seasonings': {
      keywords: [
        // Salt
        'salt', 'sea salt', 'kosher salt', 'iodized salt', 'himalayan salt', 'flaky salt',
        'finishing salt', 'smoked salt',
        'сіль', 'морська сіль', 'йодована сіль',
        // Pepper
        'pepper', 'black pepper', 'white pepper', 'mixed pepper', 'peppercorn', 'ground pepper',
        'pink pepper', 'green pepper',
        'перець', 'чорний перець',
        // Single spices
        'paprika', 'smoked paprika', 'cumin', 'turmeric', 'cinnamon', 'nutmeg', 'clove',
        'cardamom', 'coriander seed', 'cayenne', 'chili powder', 'red pepper flake',
        'garlic powder', 'onion powder', 'ginger powder', 'mustard seed', 'mustard powder',
        'allspice', 'bay leaf', 'fennel seed', 'caraway', 'fenugreek', 'sumac', 'za\'atar',
        'saffron', 'star anise', 'juniper',
        'паприка', 'кмин', 'куркума', 'кориця', 'мускатний горіх', 'гвоздика',
        'кардамон', 'коріандр', 'часниковий порошок',
        // Dried herbs
        'oregano', 'dried basil', 'thyme', 'rosemary', 'sage', 'marjoram', 'tarragon',
        'dried parsley', 'dried dill', 'herbes de provence', 'italian seasoning', 'dried mint',
        'орегано', 'тим\'ян', 'розмарин', 'шавлія', 'майоран',
        // Spice blends
        'curry powder', 'curry blend', 'garam masala', 'taco seasoning', 'fajita seasoning',
        'cajun', 'creole', 'old bay', 'everything bagel', 'lemon pepper',
        'bbq rub', 'dry rub', 'steak seasoning', 'poultry seasoning', 'pumpkin spice',
        'chinese five spice', 'ras el hanout', 'berbere', 'harissa powder', 'dukkah',
        'суміш спецій', 'каррі', 'приправа',
        // Bouillon & base
        'bouillon', 'stock cube', 'broth cube', 'seasoning packet', 'flavor base',
        'vegetable base', 'chicken base', 'beef base',
        'бульйонний кубик',
        // Other
        'msg', 'citric acid', 'cream of tartar',
        // RU
        'соль', 'перец', 'чёрный перец', 'паприка', 'куркума', 'корица', 'тмин', 'гвоздика',
        'кардамон', 'кориандр', 'мускатный орех', 'орегано', 'тимьян', 'розмарин', 'шалфей',
        'лавровый лист', 'карри', 'приправа', 'специи', 'бульонный кубик',
        // PL
        'sól', 'pieprz', 'pieprz czarny', 'papryka', 'kurkuma', 'cynamon', 'kminek',
        'goździk', 'kardamon', 'kolendra', 'oregano', 'tymianek', 'rozmaryn', 'szałwia',
        'liść laurowy', 'curry', 'przyprawa', 'przyprawy', 'kostka rosołowa',
        // DE
        'salz', 'pfeffer', 'schwarzer pfeffer', 'paprika', 'kurkuma', 'zimt', 'kümmel',
        'nelke', 'kardamom', 'koriander', 'muskat', 'oregano', 'thymian', 'rosmarin', 'salbei',
        'lorbeerblatt', 'curry', 'gewürz', 'gewürze', 'brühwürfel',
        // ES
        'sal', 'pimienta', 'pimienta negra', 'pimentón', 'cúrcuma', 'canela', 'comino',
        'clavo', 'cardamomo', 'cilantro', 'orégano', 'tomillo', 'romero', 'salvia',
        'laurel', 'curry', 'especias', 'especia', 'caldo en cubo',
        // IT
        'sale', 'pepe', 'pepe nero', 'paprica', 'curcuma', 'cannella', 'cumino',
        'chiodo di garofano', 'cardamomo', 'coriandolo', 'origano', 'timo', 'rosmarino', 'salvia',
        'alloro', 'curry', 'spezia', 'spezie', 'dado',
        // FR
        'sel', 'poivre', 'poivre noir', 'paprika', 'curcuma', 'cannelle', 'cumin',
        'clou de girofle', 'cardamome', 'coriandre', 'origan', 'thym', 'romarin', 'sauge',
        'laurier', 'curry', 'épice', 'épices', 'bouillon cube',
        // RO
        'sare', 'piper', 'piper negru', 'boia', 'turmeric', 'scorțișoară', 'chimen',
        'cuișoare', 'cardamon', 'coriandru', 'oregano', 'cimbru', 'rozmarin', 'salvie',
        'dafin', 'curry', 'condiment', 'condimente', 'cub de bulion',
        // LT
        'druska', 'pipirai', 'juodieji pipirai', 'paprika', 'ciberžolė', 'cinamonas', 'kmynai',
        'gvazdikėlis', 'kardamonas', 'kalendras', 'raudonėlis', 'čiobrelis', 'rozmarinas', 'šalavijas',
        'lauro lapas', 'karis', 'prieskoniai', 'prieskoniu mišinys', 'sultinio kubelis',
      ],
    },

    'Baking Essentials': {
      keywords: [
        // Flour
        'flour', 'all-purpose flour', 'bread flour', 'whole wheat flour', 'pastry flour',
        'cake flour', 'self-rising flour', 'gluten-free flour', 'almond flour', 'coconut flour',
        'oat flour', 'rice flour', 'chickpea flour', 'semolina', 'tipo 00',
        'борошно', 'мука', 'пшеничне борошно', 'цільнозернове борошно',
        // Sugar & sweeteners
        'sugar', 'white sugar', 'brown sugar', 'powdered sugar', 'confectioner', 'icing sugar',
        'caster sugar', 'raw sugar', 'turbinado', 'demerara', 'muscovado',
        'sugar substitute', 'stevia', 'erythritol', 'monk fruit', 'xylitol',
        'цукор', 'білий цукор', 'коричневий цукор', 'цукрова пудра',
        // Chocolate & cocoa
        'cocoa', 'cocoa powder', 'cacao', 'chocolate chip', 'baking chocolate',
        'dark chocolate chip', 'milk chocolate chip', 'white chocolate chip',
        'какао', 'какао порошок', 'шоколадна крихта',
        // Leavening
        'baking powder', 'baking soda', 'bicarbonate', 'yeast', 'active dry yeast',
        'instant yeast', 'fresh yeast',
        'розпушувач', 'сода', 'дріжджі',
        // Extracts & flavoring
        'vanilla', 'vanilla extract', 'vanilla bean', 'vanilla paste', 'vanilla sugar',
        'almond extract', 'lemon extract', 'peppermint extract', 'flavor drop', 'food coloring',
        'ваніль', 'ванільний цукор', 'екстракт',
        // Thickeners
        'gelatin', 'agar', 'pectin', 'cornstarch', 'corn starch', 'starch', 'arrowroot',
        'tapioca starch', 'xanthan gum',
        'желатин', 'агар', 'крохмаль',
        // Nuts, seeds, dried fruits for baking
        'almond', 'walnut', 'pecan', 'hazelnut', 'pistachio', 'cashew', 'macadamia', 'pine nut',
        'sunflower seed', 'pumpkin seed', 'chia seed', 'flax seed', 'hemp seed', 'sesame seed',
        'raisin', 'dried cranberry', 'dried apricot', 'dried fig', 'date', 'dried mango', 'candied peel',
        'горіхи', 'мигдаль', 'волоський горіх', 'насіння', 'родзинки', 'сухофрукти',
        // Baking mixes
        'pancake mix', 'waffle mix', 'muffin mix', 'cake mix', 'brownie mix', 'cookie mix', 'bread mix',
        'суміш для випічки', 'суміш для млинців',
        // Decorating
        'sprinkle', 'decoration', 'frosting', 'fondant', 'edible glitter', 'candy melt',
        'декор', 'посипка',
        // RU
        'мука', 'сахар', 'сахарная пудра', 'дрожжи', 'разрыхлитель', 'сода', 'крахмал',
        'ваниль', 'ванилин', 'желатин', 'какао', 'шоколадная крошка',
        'миндаль', 'грецкий орех', 'фундук', 'орехи', 'семечки', 'изюм', 'курага',
        // PL
        'mąka', 'cukier', 'cukier puder', 'drożdże', 'proszek do pieczenia', 'soda',
        'skrobia', 'wanilia', 'żelatyna', 'kakao', 'czekolada do pieczenia',
        'migdał', 'migdały', 'orzech', 'orzechy', 'rodzynki',
        // DE
        'mehl', 'zucker', 'puderzucker', 'hefe', 'backpulver', 'natron',
        'stärke', 'vanille', 'gelatine', 'kakao', 'backschokolade',
        'mandel', 'mandeln', 'walnuss', 'haselnuss', 'nüsse', 'rosine', 'rosinen',
        // ES
        'harina', 'azúcar', 'azúcar glas', 'levadura', 'polvo de hornear', 'bicarbonato',
        'almidón', 'vainilla', 'gelatina', 'cacao', 'chocolate para hornear',
        'almendra', 'almendras', 'nuez', 'nueces', 'avellana', 'pasas',
        // IT
        'farina', 'zucchero', 'zucchero a velo', 'lievito', 'lievito in polvere', 'bicarbonato',
        'amido', 'vaniglia', 'gelatina', 'cacao', 'cioccolato da forno',
        'mandorla', 'mandorle', 'noce', 'noci', 'nocciola', 'uvetta',
        // FR
        'farine', 'sucre', 'sucre glace', 'levure', 'levure chimique', 'bicarbonate',
        'amidon', 'vanille', 'gélatine', 'cacao', 'chocolat pâtissier',
        'amande', 'amandes', 'noix', 'noisette', 'raisins secs',
        // RO
        'făină', 'faina', 'zahăr', 'zahar', 'zahăr pudră', 'drojdie', 'praf de copt', 'bicarbonat',
        'amidon', 'vanilie', 'gelatină', 'cacao', 'ciocolată de copt',
        'migdală', 'migdale', 'nucă', 'nuci', 'alune', 'stafide',
        // LT
        'miltai', 'cukrus', 'cukraus pudra', 'mielės', 'kepimo milteliai', 'soda',
        'krakmolas', 'vanilė', 'želatina', 'kakava', 'kepimo šokoladas',
        'migdolas', 'migdolai', 'graikiniai riešutai', 'riešutai', 'razinos',
      ],
      priority: 2,
    },

    'Canned Goods & Jars': {
      keywords: [
        // Canned vegetables
        'canned corn', 'canned pea', 'canned green bean', 'canned carrot', 'canned beet',
        'canned asparagus', 'canned artichoke', 'canned palm heart',
        'консервована кукурудза', 'консервований горох', 'консерви овочеві',
        // Canned tomatoes
        'canned tomato', 'diced tomato', 'crushed tomato', 'whole peeled tomato',
        'tomato puree', 'tomato paste', 'passata', 'marinara', 'pizza sauce',
        'консервовані томати', 'томатна паста',
        // Canned beans
        'canned bean', 'canned kidney', 'canned black bean', 'canned chickpea',
        'baked bean', 'refried bean',
        'консервована квасоля',
        // Canned fruit
        'canned peach', 'canned pear', 'canned pineapple', 'canned mandarin',
        'fruit cocktail', 'applesauce', 'canned cherry', 'maraschino',
        'компот', 'консервовані фрукти',
        // Canned fish
        'canned tuna', 'canned salmon', 'canned sardine', 'canned mackerel', 'canned anchovy',
        'canned crab', 'canned clam',
        'тунець консервований', 'консервована риба', 'сардини', 'шпроти',
        // Shelf-stable soups & broths
        'canned soup', 'soup can', 'broth carton', 'stock carton',
        'консервований суп', 'бульйон',
        // Jars
        'jar', 'pickle jar', 'olive jar', 'roasted pepper jar', 'sun-dried tomato',
        'artichoke jar', 'capers', 'pesto jar', 'tapenade',
        'банка', 'соління',
        // Nut butters & spreads
        'peanut butter', 'almond butter', 'cashew butter', 'sunflower butter', 'tahini',
        'hazelnut spread', 'chocolate spread', 'cookie butter', 'lotus spread',
        'арахісове масло', 'тахіні',
        // Jams (also Preserves)
        'jam', 'jelly', 'marmalade', 'fruit spread', 'preserve',
        'джем', 'повидло', 'мармелад',
        // Baby food
        'baby food jar', 'baby puree', 'baby cereal',
        'дитяче харчування',
        // RU
        'консервы', 'консервированные', 'тушёнка', 'рыбные консервы', 'шпроты', 'сардины',
        'томатная паста', 'горошек консервированный', 'кукуруза консервированная',
        'джем', 'варенье', 'повидло', 'арахисовая паста',
        // PL
        'konserwa', 'konserwy', 'puszka', 'tuńczyk w puszce', 'szprotki', 'sardynki',
        'koncentrat pomidorowy', 'groszek konserwowy', 'kukurydza konserwowa',
        'dżem', 'powidło', 'masło orzechowe',
        // DE
        'konserve', 'konserven', 'dose', 'thunfisch dose', 'sardinen', 'sprotten',
        'tomatenmark', 'erbsen dose', 'mais dose',
        'marmelade', 'konfitüre', 'erdnussbutter',
        // ES
        'conserva', 'conservas', 'lata', 'atún en lata', 'sardinas', 'tomate en lata',
        'pasta de tomate', 'guisantes en lata', 'maíz en lata',
        'mermelada', 'mantequilla de maní', 'crema de cacahuete',
        // IT
        'conserva', 'conserve', 'scatola', 'tonno in scatola', 'sardine', 'pomodori pelati',
        'passata', 'piselli in scatola', 'mais in scatola',
        'marmellata', 'confettura', 'burro di arachidi',
        // FR
        'conserve', 'conserves', 'boîte', 'thon en boîte', 'sardines', 'tomates pelées',
        'concentré de tomate', 'petits pois en boîte', 'maïs en boîte',
        'confiture', 'beurre de cacahuète',
        // RO
        'conservă', 'conserve', 'cutie', 'ton conservat', 'sardine', 'pasta de tomate',
        'mazăre conservată', 'porumb conservat',
        'gem', 'dulceață', 'unt de arahide',
        // LT
        'konservai', 'konservuota', 'skardinė', 'tunas konservuotas', 'sardinės',
        'pomidorų pasta', 'žirniai konservuoti', 'kukurūzai konservuoti',
        'džemas', 'uogienė', 'žemės riešutų sviestas',
      ],
    },

    'Drinks': {
      keywords: [
        // Water
        'bottled water', 'spring water', 'mineral water', 'purified water', 'distilled water',
        'вода', 'мінеральна вода',
        // Tea
        'tea', 'tea bag', 'loose leaf tea', 'black tea', 'green tea', 'herbal tea',
        'chamomile tea', 'peppermint tea', 'earl grey', 'english breakfast', 'oolong',
        'rooibos', 'chai', 'matcha', 'tea tin',
        'чай', 'чорний чай', 'зелений чай', 'трав\'яний чай', 'пакетований чай',
        // Coffee
        'coffee', 'coffee bean', 'ground coffee', 'instant coffee', 'espresso', 'decaf',
        'coffee pod', 'k-cup', 'nespresso', 'cold brew concentrate',
        'dark roast', 'medium roast', 'light roast',
        'кава', 'кавові зерна', 'мелена кава', 'розчинна кава',
        // Hot cocoa
        'hot chocolate', 'hot cocoa', 'cocoa mix', 'drinking chocolate',
        'cocoa powder', 'какао', 'гаряче какао',
        // Juice (shelf stable)
        'juice box', 'shelf stable juice', 'uht juice', 'juice carton', 'concentrate',
        // Soda (ambient)
        'soda can', 'soda bottle', 'tonic water', 'ginger beer',
        // Drink mixes
        'electrolyte powder', 'drink mix', 'lemonade mix', 'crystal light', 'mio',
        'protein powder', 'collagen powder', 'greens powder',
        // Shelf-stable milk
        'uht milk', 'shelf stable milk', 'evaporated milk', 'condensed milk', 'coconut cream',
        'згущене молоко', 'кокосові вершки',
        // RU
        'чай', 'чёрный чай', 'зелёный чай', 'травяной чай',
        'кофе', 'кофейные зёрна', 'молотый кофе', 'растворимый кофе',
        'какао', 'горячий шоколад', 'сгущёнка', 'сгущённое молоко',
        // PL
        'herbata', 'herbata czarna', 'herbata zielona', 'herbata ziołowa',
        'kawa', 'kawa ziarnista', 'kawa mielona', 'kawa rozpuszczalna',
        'kakao', 'gorąca czekolada', 'mleko skondensowane',
        // DE
        'tee', 'schwarztee', 'grüntee', 'kräutertee',
        'kaffee', 'kaffeebohnen', 'gemahlener kaffee', 'instantkaffee',
        'kakao', 'trinkschokolade', 'kondensmilch',
        // ES
        'té', 'té negro', 'té verde', 'infusión',
        'café', 'café en grano', 'café molido', 'café instantáneo',
        'cacao', 'chocolate caliente', 'leche condensada',
        // IT
        'tè', 'tè nero', 'tè verde', 'tisana',
        'caffè', 'chicchi di caffè', 'caffè macinato', 'caffè solubile',
        'cacao', 'cioccolata calda', 'latte condensato',
        // FR
        'thé', 'thé noir', 'thé vert', 'tisane', 'infusion',
        'café', 'grains de café', 'café moulu', 'café soluble',
        'cacao', 'chocolat chaud', 'lait concentré', 'lait condensé',
        // RO
        'ceai', 'ceai negru', 'ceai verde', 'ceai de plante',
        'cafea', 'boabe de cafea', 'cafea măcinată', 'cafea instant',
        'cacao', 'ciocolată caldă', 'lapte condensat',
        // LT
        'arbata', 'juodoji arbata', 'žalioji arbata', 'žolelių arbata',
        'kava', 'kavos pupelės', 'malta kava', 'tirpi kava',
        'kakava', 'karštas šokoladas', 'kondensuotas pienas',
      ],
      priority: 4,
    },

    'Oils & Sauces': {
      keywords: [
        // Cooking oils
        'oil', 'olive oil', 'extra virgin', 'vegetable oil', 'canola oil', 'sunflower oil',
        'avocado oil', 'coconut oil', 'peanut oil', 'sesame oil', 'grapeseed oil',
        'corn oil', 'safflower oil', 'cooking spray', 'pam',
        'олія', 'оливкова олія', 'соняшникова олія', 'кокосова олія', 'кунжутна олія',
        // Vinegar
        'vinegar', 'balsamic', 'apple cider vinegar', 'red wine vinegar', 'white wine vinegar',
        'rice vinegar', 'sherry vinegar', 'malt vinegar', 'distilled vinegar',
        'оцет', 'бальзамічний оцет', 'яблучний оцет',
        // Asian sauces
        'soy sauce', 'tamari', 'teriyaki', 'fish sauce', 'oyster sauce', 'hoisin',
        'ponzu', 'mirin', 'rice wine', 'sake cooking', 'gochujang', 'doenjang', 'miso paste',
        'sriracha', 'sambal', 'sweet chili', 'chili garlic', 'thai curry paste',
        'соєвий соус', 'теріякі', 'рибний соус',
        // Western sauces
        'ketchup', 'mustard', 'mayo', 'mayonnaise', 'bbq sauce', 'barbecue sauce',
        'worcestershire', 'a1', 'steak sauce', 'hot sauce', 'tabasco', 'frank\'s',
        'horseradish', 'tartar sauce', 'cocktail sauce',
        'кетчуп', 'гірчиця', 'майонез', 'гострий соус',
        // Pasta sauces
        'pasta sauce', 'marinara sauce', 'alfredo', 'bolognese', 'pesto',
        'соус для пасти', 'песто',
        // Salad dressings
        'salad dressing', 'ranch', 'caesar', 'italian dressing', 'balsamic dressing',
        'vinaigrette', 'thousand island', 'blue cheese dressing',
        'заправка для салату',
        // Sweeteners
        'honey', 'maple syrup', 'agave', 'molasses', 'golden syrup', 'corn syrup',
        'pancake syrup', 'date syrup', 'rice syrup',
        'мед', 'кленовий сироп', 'патока',
        // Spreads (also jars)
        'nutella', 'chocolate hazelnut', 'dulce de leche', 'caramel sauce',
        // RU
        'масло растительное', 'оливковое масло', 'подсолнечное масло', 'кокосовое масло',
        'уксус', 'бальзамический уксус', 'яблочный уксус',
        'соевый соус', 'кетчуп', 'майонез', 'горчица', 'соус', 'заправка',
        'мёд', 'кленовый сироп', 'патока',
        // PL
        'olej', 'oliwa', 'oliwa z oliwek', 'olej słonecznikowy', 'olej kokosowy',
        'ocet', 'ocet balsamiczny', 'ocet jabłkowy',
        'sos sojowy', 'keczup', 'majonez', 'musztarda', 'sos', 'dressing',
        'miód', 'syrop klonowy',
        // DE
        'öl', 'olivenöl', 'sonnenblumenöl', 'kokosöl', 'rapsöl',
        'essig', 'balsamico', 'apfelessig',
        'sojasoße', 'ketchup', 'mayonnaise', 'senf', 'soße', 'dressing',
        'honig', 'ahornsirup',
        // ES
        'aceite', 'aceite de oliva', 'aceite de girasol', 'aceite de coco',
        'vinagre', 'vinagre balsámico', 'vinagre de manzana',
        'salsa de soja', 'kétchup', 'mayonesa', 'mostaza', 'salsa', 'aderezo',
        'miel', 'jarabe de arce',
        // IT
        'olio', 'olio d\'oliva', 'olio di girasole', 'olio di cocco',
        'aceto', 'aceto balsamico', 'aceto di mele',
        'salsa di soia', 'ketchup', 'maionese', 'senape', 'salsa', 'condimento',
        'miele', 'sciroppo d\'acero',
        // FR
        'huile', 'huile d\'olive', 'huile de tournesol', 'huile de coco',
        'vinaigre', 'vinaigre balsamique', 'vinaigre de cidre',
        'sauce soja', 'ketchup', 'mayonnaise', 'moutarde', 'sauce', 'vinaigrette',
        'miel', 'sirop d\'érable',
        // RO
        'ulei', 'ulei de măsline', 'ulei de floarea soarelui', 'ulei de cocos',
        'oțet', 'oțet balsamic', 'oțet de mere',
        'sos de soia', 'ketchup', 'maioneză', 'muștar', 'sos', 'dressing',
        'miere', 'sirop de arțar',
        // LT
        'aliejus', 'alyvuogių aliejus', 'saulėgrąžų aliejus', 'kokosų aliejus',
        'actas', 'balzaminis actas', 'obuolių actas',
        'sojų padažas', 'kečupas', 'majonezas', 'garstyčios', 'padažas',
        'medus', 'klevų sirupas',
      ],
    },
  },

  // ============================================================
  // LONG-TERM
  // ============================================================
  'Long-term': {
    'Bulk Storage': {
      keywords: [
        // Big bags
        'bulk', 'big bag', 'large bag', 'wholesale', 'family size', 'economy size',
        '5kg', '10kg', '25kg', '50kg', 'sack', '50 pound', '25 pound',
        'мішок', 'оптом', 'великий пакет',
        // Bulk grains
        'bulk rice', 'bulk flour', 'bulk sugar', 'bulk oat', 'bulk pasta',
        // Bulk legumes
        'bulk bean', 'bulk lentil', 'bulk chickpea',
        // Bulk nuts
        'bulk nut', 'bulk almond', 'bulk walnut', 'vacuum sealed nut',
        // Bulk salt & supplies
        'bulk salt', 'bulk cooking supply', 'restaurant supply',
        // RU
        'оптом', 'мешок', 'большая упаковка',
        // PL
        'hurtowo', 'worek', 'duże opakowanie',
        // DE
        'großpackung', 'sack', 'großgebinde',
        // ES
        'mayoreo', 'saco', 'paquete grande',
        // IT
        'ingrosso', 'sacco', 'confezione grande',
        // FR
        'en gros', 'sac', 'grand paquet',
        // RO
        'en gros', 'sac', 'pachet mare',
        // LT
        'didmeninė', 'maišas', 'didelė pakuotė',
      ],
    },

    'Ferments & Pickles': {
      keywords: [
        // Pickles
        'pickle', 'pickled cucumber', 'dill pickle', 'bread and butter pickle', 'sweet pickle',
        'gherkin', 'cornichon',
        'солоні огірки', 'мариновані огірки',
        // Fermented cabbage
        'sauerkraut', 'kimchi', 'fermented cabbage',
        'квашена капуста', 'кімчі',
        // Other fermented vegetables
        'fermented', 'pickled beet', 'pickled carrot', 'pickled onion', 'pickled pepper',
        'pickled jalapeno', 'pickled garlic', 'fermented vegetable',
        'ферментовані овочі', 'мариновані овочі',
        // Olives
        'olive', 'kalamata', 'green olive', 'black olive', 'stuffed olive', 'olive brine',
        'оливки', 'маслини',
        // Fermented drinks
        'kombucha', 'water kefir', 'jun', 'tepache',
        'комбуча',
        // Vinegar-preserved
        'vinegar pickle', 'marinated vegetable', 'antipasto', 'giardiniera',
        // RU
        'солёные огурцы', 'маринованные огурцы', 'квашеная капуста', 'кимчи',
        'маринованные овощи', 'оливки', 'маслины', 'ферментированные',
        // PL
        'ogórek kiszony', 'ogórki kiszone', 'kiszona kapusta', 'kimchi',
        'marynowane warzywa', 'oliwki',
        // DE
        'essiggurke', 'saure gurke', 'sauerkraut', 'kimchi',
        'eingelegtes gemüse', 'oliven',
        // ES
        'pepinillo', 'pepinillos', 'chucrut', 'kimchi',
        'verduras encurtidas', 'aceitunas', 'encurtido',
        // IT
        'cetriolo sottaceto', 'crauti', 'kimchi',
        'verdure sott\'aceto', 'olive', 'sottaceti',
        // FR
        'cornichon', 'cornichons', 'choucroute', 'kimchi',
        'légumes marinés', 'olives',
        // RO
        'castraveți murați', 'varză murată', 'murături',
        'legume murate', 'măsline',
        // LT
        'rauginti agurkai', 'rauginti kopūstai', 'kimchi',
        'marinuotos daržovės', 'alyvuogės',
      ],
    },

    'Preserves': {
      keywords: [
        // Jams & fruit preserves
        'jam', 'jelly', 'marmalade', 'fruit preserve', 'fruit butter', 'curd',
        'strawberry jam', 'raspberry jam', 'apricot jam', 'orange marmalade', 'grape jelly',
        'fig jam', 'cherry preserve',
        'варення', 'джем', 'мармелад', 'повидло',
        // Honey
        'honey', 'raw honey', 'manuka', 'honeycomb', 'creamed honey',
        'мед', 'соти',
        // Canned & compote
        'canned fruit', 'compote', 'fruit compote', 'pear compote',
        'компот',
        // Dried fruit
        'dried fruit', 'dried apricot', 'dried fig', 'dried date', 'dried mango',
        'prune', 'raisin', 'dried cranberry', 'dried cherry', 'dried banana',
        'fruit leather', 'dehydrated fruit',
        'сухофрукти', 'курага', 'чорнослив', 'ізюм',
        // Dehydrated snacks
        'dried snack', 'dehydrated vegetable', 'veggie chip', 'kale chip',
        // Sealed spreads
        'sealed nut butter', 'sealed spread', 'sealed honey', 'sealed jam',
        // RU
        'варенье', 'джем', 'мармелад', 'повидло', 'мёд', 'сухофрукты', 'курага', 'чернослив', 'изюм',
        // PL
        'dżem', 'marmolada', 'powidło', 'miód', 'suszone owoce', 'rodzynki',
        // DE
        'marmelade', 'konfitüre', 'gelee', 'honig', 'trockenfrüchte', 'rosinen',
        // ES
        'mermelada', 'jalea', 'miel', 'frutas secas', 'pasas', 'orejones',
        // IT
        'marmellata', 'confettura', 'miele', 'frutta secca', 'uvetta',
        // FR
        'confiture', 'gelée', 'miel', 'fruits secs', 'raisins secs',
        // RO
        'gem', 'dulceață', 'marmeladă', 'miere', 'fructe uscate', 'stafide',
        // LT
        'džemas', 'uogienė', 'medus', 'džiovinti vaisiai', 'razinos',
      ],
    },

    'Emergency Shelf': {
      keywords: [
        // Canned proteins
        'canned tuna', 'canned salmon', 'canned chicken', 'canned beef', 'spam',
        'canned sardine', 'canned bean', 'canned lentil',
        'консерви', 'тушонка',
        // Instant meals
        'instant noodle', 'cup noodle', 'ramen pack', 'instant soup', 'cup soup',
        'instant porridge', 'instant oatmeal',
        'локшина швидкого приготування', 'бомж-пакет',
        // Ready meals (shelf stable)
        'shelf stable meal', 'mre', 'meal ready to eat', 'pouch meal', 'retort pouch',
        'готова страва',
        // Crackers & biscuits
        'long life cracker', 'hardtack', 'ship biscuit', 'emergency ration', 'survival food',
        'галети',
        // Powdered goods
        'powdered milk', 'milk powder', 'protein powder', 'meal replacement',
        'сухе молоко', 'протеїн',
        // Water & electrolytes
        'water reserve', 'water storage', 'emergency water', 'electrolyte mix', 'oral rehydration',
        // Miscellaneous
        'ration', 'survival', 'emergency', 'long shelf life', 'prepper',
        'екстрений запас',
        // RU
        'тушёнка', 'консервы', 'лапша быстрого приготовления', 'сухое молоко',
        'сухой паёк', 'протеин', 'запас', 'выживание',
        // PL
        'konserwa', 'zupa instant', 'mleko w proszku', 'racja żywnościowa',
        // DE
        'notvorrat', 'dosensuppe', 'milchpulver', 'überlebensration',
        // ES
        'comida de emergencia', 'sopa instantánea', 'leche en polvo', 'ración',
        // IT
        'scorta di emergenza', 'zuppa istantanea', 'latte in polvere',
        // FR
        'ration de survie', 'soupe instantanée', 'lait en poudre',
        // RO
        'conserve de urgență', 'supă instant', 'lapte praf',
        // LT
        'avarinės atsargos', 'greitai paruošiama sriuba', 'pieno milteliai',
      ],
    },
  },
};

/**
 * Flattened keyword index for fast lookup
 * Maps keyword → { location, category, priority }
 */
export interface KeywordMatch {
  location: Location;
  category: Category;
  priority: number;
}

let keywordIndex: Map<string, KeywordMatch[]> | null = null;

/**
 * Build keyword index (lazy initialization)
 */
export function getKeywordIndex(): Map<string, KeywordMatch[]> {
  if (keywordIndex) return keywordIndex;
  
  keywordIndex = new Map();
  
  for (const [location, categories] of Object.entries(PRODUCT_TAXONOMY)) {
    for (const [category, entry] of Object.entries(categories)) {
      if (!entry) continue;
      const priority = entry.priority ?? 1;
      
      for (const keyword of entry.keywords) {
        const normalizedKeyword = keyword.toLowerCase().trim();
        const existing = keywordIndex.get(normalizedKeyword) || [];
        const isDuplicate = existing.some(
          e => e.location === location && e.category === category,
        );
        if (!isDuplicate) {
          existing.push({
            location: location as Location,
            category: category as Category,
            priority,
          });
          keywordIndex.set(normalizedKeyword, existing);
        }
      }
    }
  }
  
  return keywordIndex;
}

const LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u;

/**
 * Check whether `keyword` appears in `text` as a whole word
 * (i.e. surrounded by non-letter/non-digit characters or string boundaries).
 * Works for Latin, Cyrillic, and other Unicode scripts.
 */
function matchesWholeWord(text: string, keyword: string): boolean {
  let start = 0;
  while (start <= text.length - keyword.length) {
    const idx = text.indexOf(keyword, start);
    if (idx === -1) return false;

    const before = idx > 0 ? text[idx - 1] : '';
    const after  = idx + keyword.length < text.length ? text[idx + keyword.length] : '';

    const boundaryBefore = before === '' || !LETTER_OR_DIGIT_RE.test(before);
    const boundaryAfter  = after  === '' || !LETTER_OR_DIGIT_RE.test(after);

    if (boundaryBefore && boundaryAfter) return true;
    start = idx + 1;
  }
  return false;
}

/**
 * Find all keyword matches in text
 */
export function findKeywordMatches(text: string): KeywordMatch[] {
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const index = getKeywordIndex();
  const matches: KeywordMatch[] = [];
  
  for (const [keyword, entries] of index) {
    if (matchesWholeWord(normalized, keyword)) {
      matches.push(...entries);
    }
  }
  
  // Sort by priority (higher first)
  return matches.sort((a, b) => b.priority - a.priority);
}

/**
 * Get best classification from text
 */
export function classifyByTaxonomy(text: string): { location: Location; category: Category; confidence: number } | null {
  const matches = findKeywordMatches(text);
  
  if (matches.length === 0) {
    return null;
  }
  
  // Count votes per location+category combo
  const votes = new Map<string, { count: number; maxPriority: number; location: Location; category: Category }>();
  
  for (const match of matches) {
    const key = `${match.location}:${match.category}`;
    const existing = votes.get(key);
    if (existing) {
      existing.count++;
      existing.maxPriority = Math.max(existing.maxPriority, match.priority);
    } else {
      votes.set(key, {
        count: 1,
        maxPriority: match.priority,
        location: match.location,
        category: match.category,
      });
    }
  }
  
  // Find winner (highest priority first, then most votes)
  let winner: { location: Location; category: Category; count: number; maxPriority: number } | null = null;
  
  for (const entry of votes.values()) {
    if (!winner) {
      winner = entry;
    } else if (entry.maxPriority > winner.maxPriority) {
      winner = entry;
    } else if (entry.maxPriority === winner.maxPriority && entry.count > winner.count) {
      winner = entry;
    }
  }
  
  if (!winner) return null;
  
  // Calculate confidence based on vote count and priority
  const confidence = Math.min(0.95, 0.6 + (winner.count * 0.08) + (winner.maxPriority * 0.03));
  
  return {
    location: winner.location,
    category: winner.category,
    confidence,
  };
}

