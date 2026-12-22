/**
 * Multilingual Search Dictionary
 * Maps ingredient names, recipe types, and cuisine names across languages
 * Ensures manual search works in any supported language
 */

// Map of normalized English terms to multilingual aliases
export const SEARCH_DICTIONARY: Record<string, string[]> = {
  // Common ingredients
  chicken: ['курка', 'pollo', 'vištiena', 'pui', 'курица', 'kurczak', 'huhn', 'poulet', 'pollo', 'pollo'],
  beef: ['яловичина', 'carne', 'jautiena', 'carne de vită', 'говядина', 'wołowina', 'rindfleisch', 'bœuf', 'manzo', 'carne'],
  pork: ['свинина', 'cerdo', 'kiauliena', 'porc', 'свинина', 'wieprzowina', 'schweinefleisch', 'porc', 'maiale', 'carne de porc'],
  fish: ['риба', 'pescado', 'žuvis', 'pește', 'рыба', 'ryba', 'fisch', 'poisson', 'pesce', 'peixe'],
  egg: ['яйце', 'huevo', 'kiaušinis', 'ouă', 'яйцо', 'jajko', 'ei', 'œuf', 'uovo', 'ovo'],
  milk: ['молоко', 'leche', 'pienas', 'lapte', 'молоко', 'mleko', 'milch', 'lait', 'latte', 'leite'],
  cheese: ['сир', 'queso', 'sūris', 'brânză', 'сыр', 'ser', 'käse', 'fromage', 'formaggio', 'queijo'],
  bread: ['хліб', 'pan', 'duona', 'pâine', 'хлеб', 'chleb', 'brot', 'pain', 'pane', 'pão'],
  rice: ['рис', 'arroz', 'ryžiai', 'orez', 'рис', 'ryż', 'reis', 'riz', 'riso', 'arroz'],
  pasta: ['паста', 'pasta', 'makaronai', 'paste', 'паста', 'makaron', 'nudeln', 'pâtes', 'pasta', 'massa'],
  tomato: ['помідор', 'tomate', 'pomidoras', 'roșie', 'помидор', 'pomidor', 'tomate', 'tomate', 'pomodoro', 'tomate'],
  onion: ['цибуля', 'cebolla', 'svogūnas', 'ceapă', 'лук', 'cebula', 'zwiebel', 'oignon', 'cipolla', 'cebola'],
  garlic: ['часник', 'ajo', 'česnakas', 'usturoi', 'чеснок', 'czosnek', 'knoblauch', 'ail', 'aglio', 'alho'],
  potato: ['картопля', 'patata', 'bulvė', 'cartof', 'картофель', 'ziemniak', 'kartoffel', 'pomme de terre', 'patata', 'batata'],
  carrot: ['морква', 'zanahoria', 'morkva', 'morcov', 'морковь', 'marchew', 'karotte', 'carotte', 'carota', 'cenoura'],
  pepper: ['перець', 'pimiento', 'pipiras', 'ardei', 'перец', 'pieprz', 'paprika', 'poivron', 'peperone', 'pimentão'],
  salt: ['сіль', 'sal', 'druska', 'sare', 'соль', 'sól', 'salz', 'sel', 'sale', 'sal'],
  sugar: ['цукор', 'azúcar', 'cukrus', 'zahăr', 'сахар', 'cukier', 'zucker', 'sucre', 'zucchero', 'açúcar'],
  flour: ['борошно', 'harina', 'miltai', 'făină', 'мука', 'mąka', 'mehl', 'farine', 'farina', 'farinha'],
  oil: ['олія', 'aceite', 'aliejus', 'ulei', 'масло', 'olej', 'öl', 'huile', 'olio', 'óleo'],
  butter: ['масло', 'mantequilla', 'sviestas', 'unt', 'масло', 'masło', 'butter', 'beurre', 'burro', 'manteiga'],
  
  // Recipe types
  salad: ['салат', 'ensalada', 'salotos', 'salată', 'салат', 'sałatka', 'salat', 'salade', 'insalata', 'salada'],
  soup: ['суп', 'sopa', 'sriuba', 'supă', 'суп', 'zupa', 'suppe', 'soupe', 'zuppa', 'sopa'],
  pizza: ['піца', 'pizza', 'pica', 'pizza', 'пицца', 'pizza', 'pizza', 'pizza', 'pizza', 'pizza'],
  cake: ['торт', 'pastel', 'pyragas', 'tort', 'торт', 'ciasto', 'kuchen', 'gâteau', 'torta', 'bolo'],
  dessert: ['десерт', 'postre', 'desertas', 'desert', 'десерт', 'deser', 'dessert', 'dessert', 'dolce', 'sobremesa'],
  breakfast: ['сніданок', 'desayuno', 'pusryčiai', 'mic dejun', 'завтрак', 'śniadanie', 'frühstück', 'petit déjeuner', 'colazione', 'café da manhã'],
  lunch: ['обід', 'almuerzo', 'pietūs', 'prânz', 'обед', 'obiad', 'mittagessen', 'déjeuner', 'pranzo', 'almoço'],
  dinner: ['вечеря', 'cena', 'vakarienė', 'cină', 'ужин', 'kolacja', 'abendessen', 'dîner', 'cena', 'jantar'],
  
  // Cuisine types
  italian: ['італійська', 'italiana', 'italų', 'italiană', 'итальянская', 'włoska', 'italienisch', 'italienne', 'italiana', 'italiana'],
  asian: ['азійська', 'asiática', 'azijiečių', 'asiatică', 'азиатская', 'azjatycka', 'asiatisch', 'asiatique', 'asiatica', 'asiática'],
  mexican: ['мексиканська', 'mexicana', 'meksikiečių', 'mexicană', 'мексиканская', 'meksykańska', 'mexikanisch', 'mexicaine', 'messicana', 'mexicana'],
  french: ['французька', 'francesa', 'prancūzų', 'franceză', 'французская', 'francuska', 'französisch', 'française', 'francese', 'francesa'],
  chinese: ['китайська', 'china', 'kinų', 'chineză', 'китайская', 'chińska', 'chinesisch', 'chinoise', 'cinese', 'chinesa'],
  japanese: ['японська', 'japonesa', 'japonų', 'japoneză', 'японская', 'japońska', 'japanisch', 'japonaise', 'giapponese', 'japonesa'],
  
  // Diet types
  vegetarian: ['вегетаріанська', 'vegetariana', 'vegetariška', 'vegetariană', 'вегетарианская', 'wegetariańska', 'vegetarisch', 'végétarienne', 'vegetariana', 'vegetariana'],
  vegan: ['веганська', 'vegana', 'veganiška', 'vegană', 'веганская', 'wegańska', 'vegan', 'végane', 'vegana', 'vegana'],
  gluten_free: ['без глютену', 'sin gluten', 'be gluteno', 'fără gluten', 'без глютена', 'bez glutenu', 'glutenfrei', 'sans gluten', 'senza glutine', 'sem glúten'],
  low_carb: ['низьковуглеводна', 'baja en carbohidratos', 'mažai angliavandenių', 'scăzut în carbohidrați', 'низкоуглеводная', 'niskowęglowodanowa', 'kohlenhydratarm', 'faible en glucides', 'basso contenuto di carboidrati', 'baixo teor de carboidratos'],
  high_protein: ['високобілкова', 'alta en proteínas', 'didelis baltymų', 'mare în proteine', 'высокобелковая', 'wysokobiałkowa', 'proteinreich', 'riche en protéines', 'ricca di proteine', 'rica em proteínas'],
  
  // Cooking methods
  grilled: ['на грилі', 'a la parrilla', 'ant krosnies', 'la grătar', 'на гриле', 'z grilla', 'gegrillt', 'grillé', 'alla griglia', 'grelhado'],
  baked: ['запечений', 'al horno', 'keptas', 'copt', 'запеченный', 'pieczony', 'gebacken', 'cuit au four', 'al forno', 'assado'],
  fried: ['смажений', 'frito', 'keptas', 'prăjit', 'жареный', 'smażony', 'gebraten', 'frit', 'fritto', 'frito'],
  steamed: ['на пару', 'al vapor', 'garuotas', 'la abur', 'на пару', 'na parze', 'gedämpft', 'cuit à la vapeur', 'al vapore', 'cozido no vapor'],
};

/**
 * Normalize a search query by mapping multilingual terms to English
 * @param query - The search query in any language
 * @param lang - Optional language code for better matching
 * @returns Normalized query with English terms
 */
export function normalizeSearchQuery(query: string, lang?: string): string {
  const queryLower = query.toLowerCase().trim();
  const words = queryLower.split(/\s+/);
  const normalizedWords: string[] = [];
  
  // Check each word against the dictionary
  for (const word of words) {
    let found = false;
    
    // Check if this word matches any multilingual alias
    for (const [englishTerm, aliases] of Object.entries(SEARCH_DICTIONARY)) {
      if (aliases.some(alias => alias.toLowerCase() === word || word.includes(alias.toLowerCase()) || alias.toLowerCase().includes(word))) {
        normalizedWords.push(englishTerm);
        found = true;
        break;
      }
    }
    
    // If not found in dictionary, keep original word
    if (!found) {
      normalizedWords.push(word);
    }
  }
  
  return normalizedWords.join(' ');
}

/**
 * Get search terms for a query (original + normalized)
 * @param query - The search query
 * @param lang - Optional language code
 * @returns Array of search terms to try
 */
export function getSearchTerms(query: string, lang?: string): string[] {
  const normalized = normalizeSearchQuery(query, lang);
  const terms = [query, normalized];
  
  // Remove duplicates and empty strings
  return [...new Set(terms.filter(t => t.trim().length > 0))];
}

/**
 * Check if a term matches any dictionary entry (for highlighting)
 * @param term - The term to check
 * @returns The English equivalent if found, null otherwise
 */
export function getEnglishEquivalent(term: string): string | null {
  const termLower = term.toLowerCase();
  
  for (const [englishTerm, aliases] of Object.entries(SEARCH_DICTIONARY)) {
    if (aliases.some(alias => alias.toLowerCase() === termLower || termLower.includes(alias.toLowerCase()))) {
      return englishTerm;
    }
  }
  
  return null;
}

