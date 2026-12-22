/**
 * Micro-Use Product Detection & Defaults
 *
 * Micro-use products (seasonings, condiments, oils used in tiny amounts)
 * have special behavior:
 *  - Stay in their current section after recipe usage (never move to just_used)
 *  - Reduce quantity silently in place
 *  - Never sent to Recently Deleted
 *  - Tracked internally in exact units (g / ml)
 *  - Shopping list shows simple purchase counts (1 bottle, 1 pack)
 *  - Only suggested for purchase when remaining amount is actually low
 *
 * Supports all 10 app languages: EN, UA, RU, RO, PL, DE, ES, IT, FR, LT.
 *
 * NOTE: All patterns use \s (whitespace) boundaries instead of \b (word boundary)
 * because JavaScript \b only works with ASCII characters. The input is padded
 * with spaces in getMicroUseKey() so \s always has something to match against.
 */

// ---------------------------------------------------------------------------
// Exclusion patterns — products that contain a micro-use keyword but are NOT
// micro-use themselves. Checked BEFORE the main patterns.
// ---------------------------------------------------------------------------
const MICRO_USE_EXCLUSIONS: RegExp[] = [
  // Bell / sweet peppers are vegetables, not seasoning
  /\s(?:bell|sweet|red|green|yellow|stuffed)\s+pepper/i,
  // DE: Paprikaschote (bell pepper pod), but NOT Paprikapulver
  /\spaprikaschote/i,
  // ES: pimiento / pimientos (bell pepper), but pimienta = seasoning
  /\spimiento/i,
  // IT: peperone / peperoni (bell pepper), but pepe = seasoning
  /\speperoni?\s/i,
  // FR: poivron (bell pepper), but poivre = seasoning
  /\spoivron/i,
  // RO: ardei (bell pepper)
  /\sardei/i,
  // PL: papryka can be both spice & vegetable — exclude when clearly vegetable
  /\spapryka\s+(?:czerwona|zielona|żółta|słodka)/i,

  // Fresh herbs — used in larger amounts, not micro-use
  /\sfresh\s+(?:basil|thyme|rosemary|oregano|coriander|mint|dill|parsley|herbs?)/i,
  /\scilantro\s/i,
  /\sfrische[rnms]?\s+(?:basilikum|thymian|rosmarin|oregano|koriander|minze|dill|petersilie)/i, // DE
  /\sfrais\s+(?:basilic|thym|romarin|origan|coriandre|menthe|aneth|persil)/i, // FR
  /\sfresc[oa]\s+(?:basilico|timo|rosmarino|origano|coriandolo|menta|aneto|prezzemolo)/i, // IT

  // Vanilla-flavoured products (not the extract)
  /\svanilla\s+(?:ice|yogurt|cream|pudding|cake|cookie|custard|milk|shake)/i,
  /\svanille[- ]?(?:eis|joghurt|pudding|kuchen|creme)/i, // DE

  // Cinnamon-flavoured baked goods
  /\scinnamon\s+(?:roll|bun|bread|cake|cookie|stick|toast|swirl)/i,
  /\szimt(?:schnecke|rolle|kuchen|stern)/i, // DE

  // Fennel bulb (the vegetable)
  /\sfennel\s+bulb/i,
  /\sfenchel(?:knolle)?\s/i, // DE

  // Mustard greens (the vegetable)
  /\smustard\s+green/i,

  // Butter in every language — never micro-use
  /\sbutter\s/i,             // EN / DE
  /\sbeurre\s/i,             // FR
  /\sburro\s/i,              // IT
  /\smantequilla\s/i,        // ES
  /\smasło\s/i,              // PL (masło = butter; olej = oil)
  /\sunt\s/i,                // RO
  /\ssviestas\s/i,           // LT
  /\sвершков\S*\s+масл/i,    // UA butter
  /\sсливочн\S*\s+масл/i,    // RU butter
  /\sарахісов\S*\s+масл/i,   // UA peanut butter
  /\sарахисов\S*\s+масл/i,   // RU peanut butter
  /\sтопл[еёо]н\S*\s+масл/i, // RU / UA ghee
];

// ---------------------------------------------------------------------------
// Main patterns — order matters: specific patterns must come before generic.
// ---------------------------------------------------------------------------
const MICRO_USE_PATTERNS: Array<{ pattern: RegExp; key: string }> = [
  // ===== OILS =====
  // -- Olive oil --
  { pattern: /\solive\s*oil\s/i, key: 'olive_oil' },
  { pattern: /\solivenöl\s/i, key: 'olive_oil' },                      // DE
  { pattern: /\saceite\s+de\s+oliva\s/i, key: 'olive_oil' },           // ES
  { pattern: /\solio\s+d[i'']\s*oliva\s/i, key: 'olive_oil' },         // IT
  { pattern: /\shuile\s+d['']\s*olive\s/i, key: 'olive_oil' },         // FR
  { pattern: /\sulei\s+de\s+m[ăa]sline\s/i, key: 'olive_oil' },       // RO
  { pattern: /\soliwa\s+z\s+oliwek\s/i, key: 'olive_oil' },           // PL
  { pattern: /\salyvu?ogi[ųu]\s+aliejus\s/i, key: 'olive_oil' },      // LT
  { pattern: /\sоливков[аеої]*\s*(?:олі[яїю]|масл[оа])\s/i, key: 'olive_oil' }, // UA / RU

  // -- Sunflower oil --
  { pattern: /\ssunflower\s*oil\s/i, key: 'sunflower_oil' },
  { pattern: /\ssonnenblumenöl\s/i, key: 'sunflower_oil' },            // DE
  { pattern: /\saceite\s+de\s+girasol\s/i, key: 'sunflower_oil' },     // ES
  { pattern: /\solio\s+di\s+girasole\s/i, key: 'sunflower_oil' },      // IT
  { pattern: /\shuile\s+de\s+tournesol\s/i, key: 'sunflower_oil' },    // FR
  { pattern: /\sulei\s+de\s+floarea\s+soarelui\s/i, key: 'sunflower_oil' }, // RO
  { pattern: /\solej\s+słonecznikowy\s/i, key: 'sunflower_oil' },      // PL
  { pattern: /\ssaulėgr[ąa]ž[ųu]\s+aliejus\s/i, key: 'sunflower_oil' }, // LT
  { pattern: /\sсоняшников[аеої]*\s*(?:олі[яїю]|масл[оа])\s/i, key: 'sunflower_oil' }, // UA
  { pattern: /\sподсолнечн\S*\s+масл[оа]\s/i, key: 'sunflower_oil' }, // RU

  // -- Vegetable / cooking oil --
  { pattern: /\svegetable\s*oil\s/i, key: 'vegetable_oil' },
  { pattern: /\scanola\s*oil\s/i, key: 'canola_oil' },
  { pattern: /\ssesame\s*oil\s/i, key: 'sesame_oil' },
  { pattern: /\scoconut\s*oil\s/i, key: 'coconut_oil' },
  { pattern: /\savocado\s*oil\s/i, key: 'avocado_oil' },
  { pattern: /\srapsöl\s/i, key: 'canola_oil' },                       // DE
  { pattern: /\ssesamöl\s/i, key: 'sesame_oil' },                      // DE
  { pattern: /\skokos(?:nuss)?öl\s/i, key: 'coconut_oil' },            // DE
  { pattern: /\sрослинн[аеої]*\s*(?:олі[яїю]|масл[оа])\s/i, key: 'vegetable_oil' }, // UA
  { pattern: /\sрастительн\S*\s+масл[оа]\s/i, key: 'vegetable_oil' }, // RU
  { pattern: /\sкунжутн\S*\s+масл[оа]\s/i, key: 'sesame_oil' },      // RU
  { pattern: /\sкокосов\S*\s+масл[оа]\s/i, key: 'coconut_oil' },     // RU

  // -- Generic oil --
  { pattern: /\s(?:cooking\s+)?oil\s/i, key: 'oil' },
  { pattern: /\söl\s/i, key: 'oil' },                                  // DE
  { pattern: /\saceite\s/i, key: 'oil' },                              // ES
  { pattern: /\solio\s/i, key: 'oil' },                                // IT
  { pattern: /\shuile\s/i, key: 'oil' },                               // FR
  { pattern: /\sulei\s/i, key: 'oil' },                                // RO
  { pattern: /\solej\s/i, key: 'oil' },                                // PL
  { pattern: /\saliejus\s/i, key: 'oil' },                             // LT
  { pattern: /\sолі[яїю]\s/i, key: 'oil' },                           // UA

  // ===== SALT =====
  { pattern: /\ssalt\s/i, key: 'salt' },
  { pattern: /\ssalz\s/i, key: 'salt' },                               // DE
  { pattern: /\ssal\s/i, key: 'salt' },                                // ES
  { pattern: /\ssale\s/i, key: 'salt' },                               // IT
  { pattern: /\ssel\s/i, key: 'salt' },                                // FR
  { pattern: /\ssare\s/i, key: 'salt' },                               // RO
  { pattern: /\ssól\s/i, key: 'salt' },                                // PL
  { pattern: /\sdruska\s/i, key: 'salt' },                             // LT
  { pattern: /\sсіль\s/i, key: 'salt' },                               // UA
  { pattern: /\sсоль\s/i, key: 'salt' },                               // RU

  // ===== PEPPER (seasoning) =====
  // -- Black pepper (specific first) --
  { pattern: /\sblack\s+pepper\s/i, key: 'black_pepper' },
  { pattern: /\sschwarzer\s+pfeffer\s/i, key: 'black_pepper' },        // DE
  { pattern: /\spimienta\s+negra\s/i, key: 'black_pepper' },           // ES
  { pattern: /\spepe\s+nero\s/i, key: 'black_pepper' },                // IT
  { pattern: /\spoivre\s+noir\s/i, key: 'black_pepper' },              // FR
  { pattern: /\spiper\s+negru\s/i, key: 'black_pepper' },              // RO
  { pattern: /\sczarny\s+pieprz\s/i, key: 'black_pepper' },            // PL
  { pattern: /\sjuod(?:ieji|asis)\s+pipir(?:ai|as)\s/i, key: 'black_pepper' }, // LT
  { pattern: /\sчорний\s+перець\s/i, key: 'black_pepper' },            // UA
  { pattern: /\sчёрный\s+перец\s/i, key: 'black_pepper' },             // RU

  // -- White pepper --
  { pattern: /\swhite\s+pepper\s/i, key: 'white_pepper' },

  // -- Generic ground pepper --
  { pattern: /\s(?:ground\s+)?pepper(?:corn)?s?\s/i, key: 'pepper' },
  { pattern: /\spfeffer\s/i, key: 'pepper' },                          // DE
  { pattern: /\spimienta\s/i, key: 'pepper' },                         // ES
  { pattern: /\spepe\s/i, key: 'pepper' },                             // IT
  { pattern: /\spoivre\s/i, key: 'pepper' },                           // FR
  { pattern: /\spiper\s/i, key: 'pepper' },                            // RO
  { pattern: /\spieprz\s/i, key: 'pepper' },                           // PL
  { pattern: /\spipir(?:ai|as)\s/i, key: 'pepper' },                   // LT
  { pattern: /\sперець\s/i, key: 'pepper' },                           // UA
  { pattern: /\sперец\s/i, key: 'pepper' },                            // RU

  // ===== PAPRIKA =====
  { pattern: /\spaprika(?:pulver)?\s/i, key: 'paprika' },              // EN / DE(pulver)
  { pattern: /\spimentón\s/i, key: 'paprika' },                        // ES
  { pattern: /\spaprica\s/i, key: 'paprika' },                         // IT
  { pattern: /\sboia\s/i, key: 'paprika' },                            // RO
  { pattern: /\sпаприка\s/i, key: 'paprika' },                         // UA / RU

  // ===== CURRY =====
  { pattern: /\scurry(?:\s*(?:powder|pulver|en\s+polvo|in\s+polvere))?\s/i, key: 'curry' },
  { pattern: /\skaris\s/i, key: 'curry' },                             // LT
  { pattern: /\sкаррі\s/i, key: 'curry' },                             // UA

  // ===== GARLIC POWDER =====
  { pattern: /\sgarlic\s+powder\s/i, key: 'garlic_powder' },
  { pattern: /\sknoblauchpulver\s/i, key: 'garlic_powder' },           // DE
  { pattern: /\sajo\s+en\s+polvo\s/i, key: 'garlic_powder' },          // ES
  { pattern: /\saglio\s+in\s+polvere\s/i, key: 'garlic_powder' },      // IT
  { pattern: /\sail\s+en\s+poudre\s/i, key: 'garlic_powder' },         // FR
  { pattern: /\spraf\s+de\s+usturoi\s/i, key: 'garlic_powder' },       // RO
  { pattern: /\sczosnek\s+w\s+proszku\s/i, key: 'garlic_powder' },     // PL
  { pattern: /\sčesnakų\s+milteliai\s/i, key: 'garlic_powder' },       // LT

  // ===== ONION POWDER =====
  { pattern: /\sonion\s+powder\s/i, key: 'onion_powder' },
  { pattern: /\szwiebelpulver\s/i, key: 'onion_powder' },              // DE

  // ===== CUMIN =====
  { pattern: /\scumin\s/i, key: 'cumin' },                             // EN / FR
  { pattern: /\skreuzkümmel\s/i, key: 'cumin' },                       // DE
  { pattern: /\skümmel\s/i, key: 'cumin' },                            // DE
  { pattern: /\scomino\s/i, key: 'cumin' },                            // ES / IT
  { pattern: /\schimion\s/i, key: 'cumin' },                           // RO
  { pattern: /\skm(?:inek|in)\s/i, key: 'cumin' },                     // PL
  { pattern: /\skmynai\s/i, key: 'cumin' },                            // LT

  // ===== TURMERIC =====
  { pattern: /\sturmeric\s/i, key: 'turmeric' },
  { pattern: /\skurkuma\s/i, key: 'turmeric' },                        // DE / PL / LT-ish
  { pattern: /\scúrcuma\s/i, key: 'turmeric' },                        // ES
  { pattern: /\scurcuma\s/i, key: 'turmeric' },                        // IT / FR / RO
  { pattern: /\sciberžolė\s/i, key: 'turmeric' },                      // LT
  { pattern: /\sкурку?ма\s/i, key: 'turmeric' },                       // UA / RU

  // ===== CINNAMON =====
  { pattern: /\scinnamon\s/i, key: 'cinnamon' },
  { pattern: /\szimt\s/i, key: 'cinnamon' },                           // DE
  { pattern: /\scanela\s/i, key: 'cinnamon' },                         // ES
  { pattern: /\scannella\s/i, key: 'cinnamon' },                       // IT
  { pattern: /\scannelle\s/i, key: 'cinnamon' },                       // FR
  { pattern: /\sscorțișoară\s/i, key: 'cinnamon' },                    // RO
  { pattern: /\scynamon\s/i, key: 'cinnamon' },                        // PL
  { pattern: /\scinamonas\s/i, key: 'cinnamon' },                      // LT
  { pattern: /\sкориця\s/i, key: 'cinnamon' },                         // UA
  { pattern: /\sкорица\s/i, key: 'cinnamon' },                         // RU

  // ===== NUTMEG =====
  { pattern: /\snutmeg\s/i, key: 'nutmeg' },
  { pattern: /\smuskat(?:nuss)?\s/i, key: 'nutmeg' },                  // DE
  { pattern: /\snuez\s+moscada\s/i, key: 'nutmeg' },                   // ES
  { pattern: /\snoce\s+moscata\s/i, key: 'nutmeg' },                   // IT
  { pattern: /\s(?:noix\s+de\s+)?muscade\s/i, key: 'nutmeg' },         // FR
  { pattern: /\snucșoară\s/i, key: 'nutmeg' },                         // RO
  { pattern: /\sgałka\s+muszkatołowa\s/i, key: 'nutmeg' },             // PL

  // ===== CHILI =====
  { pattern: /\schili\s*(?:powder|flakes|pulver|flocken|en\s+polvo)?\s/i, key: 'chili' },
  { pattern: /\scayenne\s/i, key: 'cayenne' },
  { pattern: /\spiment\s/i, key: 'chili' },                            // FR
  { pattern: /\speperoncino\s/i, key: 'chili' },                       // IT
  { pattern: /\sčili\s/i, key: 'chili' },                              // LT

  // ===== DRIED HERBS =====
  { pattern: /\sdried\s+(?:basil|oregano|thyme|rosemary|parsley|dill|mint|herbs?)\s/i, key: 'dried_herbs' },
  { pattern: /\sgetrocknete\s+kräuter\s/i, key: 'dried_herbs' },       // DE
  { pattern: /\shierbas?\s+secas?\s/i, key: 'dried_herbs' },            // ES
  { pattern: /\serbe\s+(?:secche|essiccate)\s/i, key: 'dried_herbs' },  // IT
  { pattern: /\sherbes?\s+s[éè]ch[ée]s?\s/i, key: 'dried_herbs' },      // FR
  { pattern: /\sierburi\s+uscate\s/i, key: 'dried_herbs' },             // RO
  { pattern: /\ssuszone\s+zioła\s/i, key: 'dried_herbs' },              // PL
  { pattern: /\sсушен[іийые]+\s*трав[иы]\s/i, key: 'dried_herbs' },     // UA / RU

  // ===== OREGANO =====
  { pattern: /\soregano\s/i, key: 'oregano' },                         // EN / DE / PL / RO
  { pattern: /\sorigano\s/i, key: 'oregano' },                         // IT
  { pattern: /\sorigan\s/i, key: 'oregano' },                          // FR
  { pattern: /\sorégano\s/i, key: 'oregano' },                         // ES

  // ===== BASIL (dried / unspecified) =====
  { pattern: /\sbasil(?!\s*leaf)\s/i, key: 'dried_basil' },
  { pattern: /\sbasilikum\s/i, key: 'dried_basil' },                   // DE
  { pattern: /\salbahaca\s/i, key: 'dried_basil' },                    // ES
  { pattern: /\sbasilico\s/i, key: 'dried_basil' },                    // IT
  { pattern: /\sbasilic\s/i, key: 'dried_basil' },                     // FR
  { pattern: /\sbusuioc\s/i, key: 'dried_basil' },                     // RO
  { pattern: /\sbazylia\s/i, key: 'dried_basil' },                     // PL
  { pattern: /\sbazilikas\s/i, key: 'dried_basil' },                   // LT

  // ===== THYME =====
  { pattern: /\sthyme\s/i, key: 'thyme' },
  { pattern: /\sthymian\s/i, key: 'thyme' },                           // DE
  { pattern: /\stomillo\s/i, key: 'thyme' },                           // ES
  { pattern: /\stimo\s/i, key: 'thyme' },                              // IT
  { pattern: /\sthym\s/i, key: 'thyme' },                              // FR
  { pattern: /\scimbru\s/i, key: 'thyme' },                            // RO
  { pattern: /\stymianek\s/i, key: 'thyme' },                          // PL
  { pattern: /\sčiobrelis\s/i, key: 'thyme' },                         // LT

  // ===== ROSEMARY =====
  { pattern: /\srosemary\s/i, key: 'rosemary' },
  { pattern: /\srosmarin\s/i, key: 'rosemary' },                       // DE / RO
  { pattern: /\sromero\s/i, key: 'rosemary' },                         // ES
  { pattern: /\srosmarino\s/i, key: 'rosemary' },                      // IT
  { pattern: /\sromarin\s/i, key: 'rosemary' },                        // FR
  { pattern: /\srozmaryn\s/i, key: 'rosemary' },                       // PL
  { pattern: /\srozmarinas\s/i, key: 'rosemary' },                     // LT

  // ===== BAY LEAVES =====
  { pattern: /\sbay\s+leaves?\s/i, key: 'bay_leaves' },
  { pattern: /\slorbeerbl[aä]tt(?:er)?\s/i, key: 'bay_leaves' },       // DE
  { pattern: /\slaurel\s/i, key: 'bay_leaves' },                       // ES / RO
  { pattern: /\shoja\s+de\s+laurel\s/i, key: 'bay_leaves' },           // ES
  { pattern: /\salloro\s/i, key: 'bay_leaves' },                       // IT
  { pattern: /\sfeuille\s+de\s+laurier\s/i, key: 'bay_leaves' },       // FR
  { pattern: /\slaurier\s/i, key: 'bay_leaves' },                      // FR
  { pattern: /\sfoi\s+de\s+dafin\s/i, key: 'bay_leaves' },             // RO
  { pattern: /\sdafin\s/i, key: 'bay_leaves' },                        // RO
  { pattern: /\sliś[ćc]?\s+laurow[yae]\s/i, key: 'bay_leaves' },       // PL
  { pattern: /\slauro\s+lap(?:as|ai)\s/i, key: 'bay_leaves' },         // LT

  // ===== HERB BLENDS =====
  { pattern: /\sherbes?\s+de\s+provence\s/i, key: 'herbs_de_provence' },
  { pattern: /\sitalian\s+seasoning\s/i, key: 'italian_seasoning' },

  // ===== MIXED SPICES / SEASONING =====
  { pattern: /\smixed\s+spices?\s/i, key: 'mixed_spices' },
  { pattern: /\sgewürz(?:mischung|e)?\s/i, key: 'mixed_spices' },      // DE
  { pattern: /\sespecias?\s/i, key: 'mixed_spices' },                   // ES
  { pattern: /\sspezie\s/i, key: 'mixed_spices' },                     // IT
  { pattern: /\sépices?\s/i, key: 'mixed_spices' },                    // FR
  { pattern: /\scondimente\s/i, key: 'mixed_spices' },                 // RO
  { pattern: /\sprzyprawa?\s/i, key: 'mixed_spices' },                 // PL
  { pattern: /\sprieskoniai\s/i, key: 'mixed_spices' },                // LT
  { pattern: /\sспец[іиії]+\s/i, key: 'mixed_spices' },                // UA / RU

  { pattern: /\sseasoning\s/i, key: 'seasoning' },
  { pattern: /\sassaisonnement\s/i, key: 'seasoning' },                // FR
  { pattern: /\scondimento\s/i, key: 'seasoning' },                    // IT / RO
  { pattern: /\ssazón\s/i, key: 'seasoning' },                         // ES
  { pattern: /\sприправ[аи]?\s/i, key: 'seasoning' },                  // UA / RU

  // ===== VINEGAR =====
  { pattern: /\svinegar\s/i, key: 'vinegar' },
  { pattern: /\sessig\s/i, key: 'vinegar' },                           // DE
  { pattern: /\svinagre\s/i, key: 'vinegar' },                         // ES / FR(vinaigre below)
  { pattern: /\saceto\s/i, key: 'vinegar' },                           // IT
  { pattern: /\svinaigre\s/i, key: 'vinegar' },                        // FR
  { pattern: /\soțet\s/i, key: 'vinegar' },                            // RO
  { pattern: /\socet\s/i, key: 'vinegar' },                            // PL
  { pattern: /\sactas\s/i, key: 'vinegar' },                           // LT
  { pattern: /\sоцет\s/i, key: 'vinegar' },                            // UA
  { pattern: /\sуксус\s/i, key: 'vinegar' },                           // RU

  // ===== SOY SAUCE =====
  { pattern: /\ssoy\s+sauce\s/i, key: 'soy_sauce' },
  { pattern: /\ssoja(?:soße|sauce)\s/i, key: 'soy_sauce' },            // DE
  { pattern: /\ssalsa\s+(?:de\s+)?soja\s/i, key: 'soy_sauce' },        // ES / IT
  { pattern: /\ssauce\s+soja\s/i, key: 'soy_sauce' },                  // FR
  { pattern: /\ssos\s+(?:de\s+)?soia\s/i, key: 'soy_sauce' },          // RO
  { pattern: /\ssos\s+sojowy\s/i, key: 'soy_sauce' },                  // PL
  { pattern: /\ssoj[ųu]\s+padažas\s/i, key: 'soy_sauce' },             // LT
  { pattern: /\sсоєвий\s+соус\s/i, key: 'soy_sauce' },                 // UA
  { pattern: /\sсоевый\s+соус\s/i, key: 'soy_sauce' },                 // RU

  // ===== OTHER SAUCES =====
  { pattern: /\sfish\s+sauce\s/i, key: 'fish_sauce' },
  { pattern: /\sworcestershire\s/i, key: 'worcestershire' },
  { pattern: /\stabasco\s/i, key: 'tabasco' },
  { pattern: /\shot\s+sauce\s/i, key: 'hot_sauce' },

  // ===== LEMON JUICE (bottled) =====
  { pattern: /\sbottled\s+lemon\s+juice\s/i, key: 'bottled_lemon_juice' },
  { pattern: /\slemon\s+juice\s/i, key: 'lemon_juice' },
  { pattern: /\szitronensaft\s/i, key: 'lemon_juice' },                // DE
  { pattern: /\s(?:zumo|jugo)\s+de\s+limón\s/i, key: 'lemon_juice' },  // ES
  { pattern: /\ssucco\s+di\s+limone\s/i, key: 'lemon_juice' },         // IT
  { pattern: /\sjus\s+de\s+citron\s/i, key: 'lemon_juice' },           // FR
  { pattern: /\ssuc\s+de\s+l[aă]m[aâ]ie\s/i, key: 'lemon_juice' },     // RO
  { pattern: /\ssok\s+z\s+cytryny\s/i, key: 'lemon_juice' },           // PL
  { pattern: /\scitr(?:inų|inos)\s+sultys\s/i, key: 'lemon_juice' },   // LT

  // ===== VANILLA (extract / essence) =====
  { pattern: /\svanilla\s*(?:extract|essence)?\s/i, key: 'vanilla' },
  { pattern: /\svanille(?:extrakt)?\s/i, key: 'vanilla' },             // DE
  { pattern: /\svainilla\s/i, key: 'vanilla' },                        // ES
  { pattern: /\svaniglia\s/i, key: 'vanilla' },                        // IT
  { pattern: /\svanille\s/i, key: 'vanilla' },                         // FR (same as DE)
  { pattern: /\svanilie\s/i, key: 'vanilla' },                         // RO
  { pattern: /\swanilia\s/i, key: 'vanilla' },                         // PL
  { pattern: /\svanilė\s/i, key: 'vanilla' },                          // LT

  // ===== MUSTARD (powder / condiment) =====
  { pattern: /\smustard\s*(?:powder)?\s/i, key: 'mustard' },
  { pattern: /\ssenf\s/i, key: 'mustard' },                            // DE
  { pattern: /\smostaza\s/i, key: 'mustard' },                         // ES
  { pattern: /\ssenape\s/i, key: 'mustard' },                          // IT
  { pattern: /\smoutarde\s/i, key: 'mustard' },                        // FR
  { pattern: /\smuștar\s/i, key: 'mustard' },                          // RO
  { pattern: /\smusztarda\s/i, key: 'mustard' },                       // PL
  { pattern: /\sgorczyca\s/i, key: 'mustard' },                        // PL (powder form)
  { pattern: /\sgarstyčios\s/i, key: 'mustard' },                      // LT

  // ===== GINGER POWDER =====
  { pattern: /\sginger\s+powder\s/i, key: 'ginger_powder' },
  { pattern: /\singwerpulver\s/i, key: 'ginger_powder' },              // DE

  // ===== LESS COMMON SPICES (EN + UA/RU only for brevity) =====
  { pattern: /\scloves?\s*(?:ground|powder)?\s/i, key: 'cloves' },
  { pattern: /\scardamom\s/i, key: 'cardamom' },
  { pattern: /\scoriander\s*(?:ground|powder)?\s/i, key: 'coriander' },
  { pattern: /\sfennel\s*(?:seeds?)?\s/i, key: 'fennel' },
  { pattern: /\sstar\s+anise\s/i, key: 'star_anise' },
];

// ---------------------------------------------------------------------------
// Default deduction amounts per serving when recipe doesn't specify exact qty
// ---------------------------------------------------------------------------
interface MicroUseDefaultAmount {
  quantity: number;
  unit: string;
}

const MICRO_USE_DEFAULTS: Record<string, MicroUseDefaultAmount> = {
  olive_oil:        { quantity: 7,   unit: 'ml' },
  vegetable_oil:    { quantity: 7,   unit: 'ml' },
  sunflower_oil:    { quantity: 7,   unit: 'ml' },
  canola_oil:       { quantity: 7,   unit: 'ml' },
  sesame_oil:       { quantity: 5,   unit: 'ml' },
  coconut_oil:      { quantity: 5,   unit: 'ml' },
  avocado_oil:      { quantity: 7,   unit: 'ml' },
  oil:              { quantity: 7,   unit: 'ml' },
  salt:             { quantity: 1,   unit: 'g' },
  black_pepper:     { quantity: 0.3, unit: 'g' },
  white_pepper:     { quantity: 0.3, unit: 'g' },
  pepper:           { quantity: 0.3, unit: 'g' },
  paprika:          { quantity: 1,   unit: 'g' },
  curry:            { quantity: 1,   unit: 'g' },
  garlic_powder:    { quantity: 0.5, unit: 'g' },
  onion_powder:     { quantity: 0.5, unit: 'g' },
  cumin:            { quantity: 0.3, unit: 'g' },
  turmeric:         { quantity: 0.3, unit: 'g' },
  cinnamon:         { quantity: 0.3, unit: 'g' },
  nutmeg:           { quantity: 0.2, unit: 'g' },
  chili:            { quantity: 0.3, unit: 'g' },
  cayenne:          { quantity: 0.2, unit: 'g' },
  oregano:          { quantity: 0.5, unit: 'g' },
  dried_basil:      { quantity: 0.5, unit: 'g' },
  dried_herbs:      { quantity: 0.5, unit: 'g' },
  thyme:            { quantity: 0.3, unit: 'g' },
  rosemary:         { quantity: 0.3, unit: 'g' },
  bay_leaves:       { quantity: 0.5, unit: 'g' },
  herbs_de_provence:{ quantity: 0.5, unit: 'g' },
  italian_seasoning:{ quantity: 0.5, unit: 'g' },
  mixed_spices:     { quantity: 1,   unit: 'g' },
  seasoning:        { quantity: 1,   unit: 'g' },
  vinegar:          { quantity: 5,   unit: 'ml' },
  soy_sauce:        { quantity: 5,   unit: 'ml' },
  fish_sauce:       { quantity: 3,   unit: 'ml' },
  worcestershire:   { quantity: 3,   unit: 'ml' },
  tabasco:          { quantity: 1,   unit: 'ml' },
  hot_sauce:        { quantity: 2,   unit: 'ml' },
  bottled_lemon_juice: { quantity: 5, unit: 'ml' },
  lemon_juice:      { quantity: 5,   unit: 'ml' },
  vanilla:          { quantity: 2,   unit: 'ml' },
  mustard:          { quantity: 0.5, unit: 'g' },
  ginger_powder:    { quantity: 0.3, unit: 'g' },
  cloves:           { quantity: 0.2, unit: 'g' },
  cardamom:         { quantity: 0.2, unit: 'g' },
  coriander:        { quantity: 0.3, unit: 'g' },
  fennel:           { quantity: 0.3, unit: 'g' },
  star_anise:       { quantity: 0.3, unit: 'g' },
};

// ---------------------------------------------------------------------------
// Low-stock thresholds — product goes on shopping list only below this amount
// ---------------------------------------------------------------------------
const MICRO_USE_LOW_STOCK: Record<string, { threshold: number; unit: string }> = {
  olive_oil:     { threshold: 50,  unit: 'ml' },
  vegetable_oil: { threshold: 50,  unit: 'ml' },
  sunflower_oil: { threshold: 50,  unit: 'ml' },
  canola_oil:    { threshold: 50,  unit: 'ml' },
  sesame_oil:    { threshold: 30,  unit: 'ml' },
  coconut_oil:   { threshold: 30,  unit: 'ml' },
  avocado_oil:   { threshold: 50,  unit: 'ml' },
  oil:           { threshold: 50,  unit: 'ml' },
  salt:          { threshold: 50,  unit: 'g' },
  black_pepper:  { threshold: 10,  unit: 'g' },
  white_pepper:  { threshold: 10,  unit: 'g' },
  pepper:        { threshold: 10,  unit: 'g' },
  paprika:       { threshold: 10,  unit: 'g' },
  curry:         { threshold: 10,  unit: 'g' },
  garlic_powder: { threshold: 10,  unit: 'g' },
  onion_powder:  { threshold: 10,  unit: 'g' },
  cumin:         { threshold: 10,  unit: 'g' },
  turmeric:      { threshold: 10,  unit: 'g' },
  cinnamon:      { threshold: 10,  unit: 'g' },
  nutmeg:        { threshold: 5,   unit: 'g' },
  chili:         { threshold: 5,   unit: 'g' },
  cayenne:       { threshold: 5,   unit: 'g' },
  oregano:       { threshold: 5,   unit: 'g' },
  dried_basil:   { threshold: 5,   unit: 'g' },
  dried_herbs:   { threshold: 5,   unit: 'g' },
  thyme:         { threshold: 5,   unit: 'g' },
  rosemary:      { threshold: 5,   unit: 'g' },
  bay_leaves:    { threshold: 3,   unit: 'g' },
  herbs_de_provence: { threshold: 5, unit: 'g' },
  italian_seasoning: { threshold: 5, unit: 'g' },
  mixed_spices:  { threshold: 10,  unit: 'g' },
  seasoning:     { threshold: 10,  unit: 'g' },
  vinegar:       { threshold: 50,  unit: 'ml' },
  soy_sauce:     { threshold: 30,  unit: 'ml' },
  fish_sauce:    { threshold: 20,  unit: 'ml' },
  worcestershire:{ threshold: 20,  unit: 'ml' },
  tabasco:       { threshold: 10,  unit: 'ml' },
  hot_sauce:     { threshold: 15,  unit: 'ml' },
  bottled_lemon_juice: { threshold: 30, unit: 'ml' },
  lemon_juice:   { threshold: 30,  unit: 'ml' },
  vanilla:       { threshold: 10,  unit: 'ml' },
  mustard:       { threshold: 10,  unit: 'g' },
  ginger_powder: { threshold: 10,  unit: 'g' },
  cloves:        { threshold: 5,   unit: 'g' },
  cardamom:      { threshold: 5,   unit: 'g' },
  coriander:     { threshold: 5,   unit: 'g' },
  fennel:        { threshold: 5,   unit: 'g' },
  star_anise:    { threshold: 5,   unit: 'g' },
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Detect if a product name refers to a micro-use ingredient.
 * The input is padded with spaces so that \s boundaries work reliably
 * for ALL scripts (Latin, Cyrillic, etc.) — JavaScript's \b only
 * recognises ASCII word characters.
 */
export function getMicroUseKey(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;

  const padded = ` ${trimmed} `;

  for (const ex of MICRO_USE_EXCLUSIONS) {
    if (ex.test(padded)) return null;
  }

  for (const { pattern, key } of MICRO_USE_PATTERNS) {
    if (pattern.test(padded)) return key;
  }

  return null;
}

export function isMicroUseProduct(name: string): boolean {
  return getMicroUseKey(name) !== null;
}

export function getMicroUseDefaultAmount(
  name: string,
  servings: number = 1,
): MicroUseDefaultAmount | null {
  const key = getMicroUseKey(name);
  if (!key) return null;
  const base = MICRO_USE_DEFAULTS[key];
  if (!base) return null;
  return {
    quantity: Math.round(base.quantity * Math.max(servings, 1) * 100) / 100,
    unit: base.unit,
  };
}

export function isMicroUseLowStock(
  name: string,
  currentQuantity: number,
  currentUnit: string,
): boolean {
  const key = getMicroUseKey(name);
  if (!key) return false;
  const stock = MICRO_USE_LOW_STOCK[key];
  if (!stock) return false;

  const normUnit = currentUnit.toLowerCase().trim();
  let comparable = currentQuantity;

  if (stock.unit === 'ml') {
    if (normUnit === 'l') comparable = currentQuantity * 1000;
    else if (normUnit !== 'ml') return false;
  } else if (stock.unit === 'g') {
    if (normUnit === 'kg') comparable = currentQuantity * 1000;
    else if (normUnit !== 'g') return false;
  }

  return comparable <= stock.threshold;
}
