/**
 * L3 compares only everyday home-kitchen products (approved 9 Nov): this
 * allowlist plus products in at least 3 users' fridges. Each product has a
 * use; two products are compared only when they share it, so milk chocolate
 * never meets sugar. Every key below was checked against the description of
 * its plain FDC link in product_facts.
 */

export type Use =
  | 'fruit'
  | 'dried_fruit'
  | 'juice'
  | 'vegetable'
  | 'potato'
  | 'cheese'
  | 'yogurt'
  | 'milk_cream'
  | 'egg'
  | 'butter'
  | 'meat'
  | 'seafood'
  | 'grain_side'
  | 'flour'
  | 'bread'
  | 'legume'
  | 'nut_seed'
  | 'oil'
  | 'sweetener'
  | 'drink'
  | 'seasoning'
  | 'sauce';

const uses = (use: Use, keys: string): [string, Use][] => keys.split(/\s+/).filter(Boolean).map((k) => [k, use]);

export const EVERYDAY: Readonly<Record<string, Use>> = Object.fromEntries([
  ...uses('fruit', `apple apples greenapple redapple apricots avocado banana bananas blackberries blueberries cherries cherry
    cranberries currants figs gooseberries grapefruit greengrapes redgrapes kiwi lemon lime mango melon nectarines orange
    oranges papaya peach pears pineapple pomegranate raspberries strawberries strawberry tangerine watermelon`),
  ...uses('dried_fruit', 'dates driedapricots raisins'),
  ...uses('juice', 'orangejuice cranberryjuice'),
  ...uses('vegetable', `artichoke arugula asparagus babycarrots carrot carrots babyspinach spinach beet beets beetroot
    bellpepper bellpeppers redbellpepper yellowbellpepper greenbellpepper peppers bokchoy brusselssprouts celery
    cherrytomatoes romatomatoes corn courgette zucchini cucumber cucumbers eggplant fennel garlic greenbean greenbeans
    iceberglettuce lettuce romainelettuce kale kohlrabi leek mushroom mushrooms creminimushrooms portobello onion onions
    redonion whiteonion springonion shallot parsnip turnip`),
  ...uses('potato', 'potato babypotatoes sweetpotato'),
  ...uses('cheese', 'cheddar mozzarella feta parmesan brie camembert gouda emmental swiss gruyere ricotta creamcheese bluecheese pecorino provolone'),
  ...uses('yogurt', 'greekyogurt yoghurt'),
  ...uses('milk_cream', 'wholemilk heavycream halfandhalf'),
  ...uses('egg', 'egg eggs eggspack6 eggspack10 eggspack12 eggspack18 eggspack30 eggwhite eggyolk'),
  ...uses('butter', 'butter'),
  ...uses('meat', 'chickenbreast chickenleg chickenthigh chickenwing groundchicken groundturkey groundbeef brisket groundpork porkchop porkbelly porkloin'),
  ...uses('seafood', 'salmon tuna cannedtuna cod trout mackerel haddock halibut herring tilapia seabass anchovies shrimp mussels squid crab clams'),
  ...uses('grain_side', `basmatirice jasminerice brownrice pasta penne fusilli farfalle lasagnasheets orzo rigatoni wholewheatpasta
    couscous bulgur quinoa buckwheat barley oats polenta ricenoodles soba`),
  ...uses('flour', 'wholewheatflour ryeflour'),
  ...uses('bread', 'baguette sourdough ciabatta ryebread pita focaccia bagels'),
  ...uses('legume', 'chickpeas lentils blackbeans kidneybeans'),
  ...uses('nut_seed', 'almonds cashews walnuts pecans pistachios macadamia flaxseeds hempseeds'),
  ...uses('oil', 'canolaoil avocadooil coconutoil sesameoil sunfloweroil'),
  ...uses('sweetener', 'sugar brownsugar honey'),
  ...uses('drink', 'greentea herbaltea sparklingwater'),
  ...uses('seasoning', 'salt'),
  ...uses('sauce', 'soyasauce'),
]);

/**
 * Common products whose plain FDC link is one variety, or another food, behind
 * a generic name. Never compared: the values would not be the food the user
 * sees. The FDC link itself is a catalog fix for later.
 */
export const LINK_IS_OTHER_FOOD: Readonly<Record<string, string>> = {
  beef: 'Beef, grass-fed, ground, raw',
  bread: 'Bread, egg',
  broccoli: 'Broccoli, leaves, raw',
  cabbage: 'Cabbage, red, raw',
  cauliflower: 'Cauliflower, green, raw',
  cereal: 'Cereals, whole wheat hot natural cereal, dry',
  cheese: 'Cheese, provolone',
  chicken: 'Chicken, ground, raw',
  coffee: 'Beverages, coffee, instant, chicory',
  cottagecheese: 'Cheese, cottage, with vegetables',
  cream: 'Cream, fluid, half and half',
  fish: 'Fish, caviar, black and red, granular',
  flour: 'Flour, soy, defatted',
  hazelnuts: 'FDC files the link under American Indian/Alaska Native foods',
  juice: 'Juice, apple, grape and pear blend',
  millet: 'Millet, puffed',
  oliveoil: 'Oil, corn, peanut, and olive',
  plums: 'FDC files the link under American Indian/Alaska Native foods',
  pork: 'Pork, ground, 84% lean / 16% fat, raw',
  spaghetti: 'Spaghetti, protein-fortified, dry, enriched',
  tomato: 'Tomatoes, orange, raw',
  yogurt: 'Yogurt, plain, skim milk',
};

/** A part of a food is compared only with its whole food or another part of it. */
export const PART_OF: Readonly<Record<string, string>> = {
  eggwhite: 'egg',
  eggyolk: 'egg',
};
export const WHOLE: Readonly<Record<string, string>> = {
  egg: 'egg',
  eggs: 'egg',
  eggspack6: 'egg',
  eggspack10: 'egg',
  eggspack12: 'egg',
  eggspack18: 'egg',
  eggspack30: 'egg',
};
