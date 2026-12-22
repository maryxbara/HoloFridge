/**
 * The app's path, L7 step sets and v2 tasks (frontend/src/academy/content/
 * path.json, orderSets.json and taskQuestions.json), copied here because the
 * backend deploys on its own. backend/tests/academy/generate.test.ts and
 * tasks.test.ts fail when the copies drift.
 */
import type { Level } from './rules.js';

export interface PathNode {
  id: string;
  day: number;
  kind: 'lesson' | 'cook' | 'video' | 'test' | 'practice' | 'basket';
  track: string;
  level: Level;
  minutes: number;
  titleKey: string;
  templates?: string[];
  questions?: number;
  task?: string;
  products?: 'own';
  nutrients?: ('kcal' | 'protein' | 'fat' | 'carbs' | 'fibre' | 'sugars')[];
  video?: string;
  recipe?: { kind: string; day?: number; id?: string; tag?: string };
}

export interface OrderSet {
  id: string;
  dishKey: string;
  whyKey: string;
  holoKey: string;
  steps: string[];
}

export const PATH: { version: number; days: number; first_week: Record<string, string>; units: { id: string; days: number[]; nodes: PathNode[] }[] } = {
  "version": 1,
  "days": 21,
  "first_week": {
    "fill": "u1.d1.fill",
    "meet": "u1.d2.meet",
    "list": "u1.d4.list",
    "rescue": "u1.d5.rescue"
  },
  "units": [
    {
      "id": "u1",
      "days": [
        1,
        7
      ],
      "nodes": [
        {
          "id": "u1.d1.fill",
          "day": 1,
          "kind": "cook",
          "track": "fridge",
          "level": "easy",
          "minutes": 2,
          "titleKey": "academy.node.d1",
          "task": "fill"
        },
        {
          "id": "u1.d2.meet",
          "day": 2,
          "kind": "lesson",
          "track": "fridge",
          "level": "easy",
          "minutes": 1,
          "titleKey": "academy.node.d2_meet",
          "templates": [
            "meet"
          ],
          "task": "meet"
        },
        {
          "id": "u1.d2.sort",
          "day": 2,
          "kind": "lesson",
          "track": "fridge",
          "level": "easy",
          "minutes": 2,
          "titleKey": "academy.node.d2",
          "templates": [
            "L1"
          ],
          "questions": 6
        },
        {
          "id": "u1.d3.cook",
          "day": 3,
          "kind": "cook",
          "track": "kitchen",
          "level": "easy",
          "minutes": 5,
          "titleKey": "academy.node.d3",
          "recipe": {
            "kind": "streak",
            "day": 3
          }
        },
        {
          "id": "u1.d4.list",
          "day": 4,
          "kind": "lesson",
          "track": "market",
          "level": "easy",
          "minutes": 2,
          "titleKey": "academy.node.d4",
          "templates": [
            "L3"
          ],
          "questions": 3,
          "task": "list"
        },
        {
          "id": "u1.d5.rescue",
          "day": 5,
          "kind": "cook",
          "track": "save",
          "level": "easy",
          "minutes": 5,
          "titleKey": "academy.node.d5",
          "task": "rescue"
        },
        {
          "id": "u1.d6.shelf",
          "day": 6,
          "kind": "lesson",
          "track": "fridge",
          "level": "easy",
          "minutes": 2,
          "titleKey": "academy.node.d6",
          "templates": [
            "L2"
          ],
          "questions": 5
        },
        {
          "id": "u1.d7.egg",
          "day": 7,
          "kind": "cook",
          "track": "kitchen",
          "level": "easy",
          "minutes": 5,
          "titleKey": "academy.node.d7",
          "recipe": {
            "kind": "handwritten",
            "id": "perfect_egg"
          }
        },
        {
          "id": "u1.d7.video",
          "day": 7,
          "kind": "video",
          "track": "kitchen",
          "level": "easy",
          "minutes": 1,
          "titleKey": "academy.node.d7_video",
          "video": "d7"
        },
        {
          "id": "u1.test",
          "day": 7,
          "kind": "test",
          "track": "fridge",
          "level": "easy",
          "minutes": 2,
          "titleKey": "academy.node.u1_test",
          "templates": [
            "L1",
            "L2",
            "L3"
          ],
          "questions": 8
        }
      ]
    },
    {
      "id": "u2",
      "days": [
        8,
        14
      ],
      "nodes": [
        {
          "id": "u2.d8.oil",
          "day": 8,
          "kind": "lesson",
          "track": "kitchen",
          "level": "medium",
          "minutes": 2,
          "titleKey": "academy.node.d8",
          "templates": [
            "L7",
            "L3"
          ],
          "questions": 5
        },
        {
          "id": "u2.d9.onion",
          "day": 9,
          "kind": "cook",
          "track": "kitchen",
          "level": "medium",
          "minutes": 5,
          "titleKey": "academy.node.d9",
          "recipe": {
            "kind": "handwritten",
            "id": "dice_onion"
          }
        },
        {
          "id": "u2.d10.protein",
          "day": 10,
          "kind": "lesson",
          "track": "nutrition",
          "level": "medium",
          "minutes": 2,
          "titleKey": "academy.node.d10",
          "templates": [
            "L3"
          ],
          "questions": 5,
          "nutrients": [
            "protein"
          ]
        },
        {
          "id": "u2.d11.waste",
          "day": 11,
          "kind": "lesson",
          "track": "save",
          "level": "medium",
          "minutes": 2,
          "titleKey": "academy.node.d11",
          "templates": [
            "L1",
            "L2"
          ],
          "questions": 6
        },
        {
          "id": "u2.d11.video",
          "day": 11,
          "kind": "video",
          "track": "save",
          "level": "medium",
          "minutes": 1,
          "titleKey": "academy.node.d11_video",
          "video": "d11"
        },
        {
          "id": "u2.d12.sauce",
          "day": 12,
          "kind": "cook",
          "track": "kitchen",
          "level": "medium",
          "minutes": 5,
          "titleKey": "academy.node.d12",
          "recipe": {
            "kind": "handwritten",
            "id": "sauce"
          }
        },
        {
          "id": "u2.d13.plan",
          "day": 13,
          "kind": "lesson",
          "track": "plan",
          "level": "medium",
          "minutes": 2,
          "titleKey": "academy.node.d13",
          "templates": [
            "L7"
          ],
          "questions": 4,
          "task": "plan3"
        },
        {
          "id": "u2.d14.cook",
          "day": 14,
          "kind": "cook",
          "track": "kitchen",
          "level": "medium",
          "minutes": 5,
          "titleKey": "academy.node.d14",
          "recipe": {
            "kind": "streak",
            "day": 14
          }
        },
        {
          "id": "u2.d14.video",
          "day": 14,
          "kind": "video",
          "track": "kitchen",
          "level": "medium",
          "minutes": 1,
          "titleKey": "academy.node.d14_video",
          "video": "d14"
        },
        {
          "id": "u2.test",
          "day": 14,
          "kind": "test",
          "track": "kitchen",
          "level": "medium",
          "minutes": 2,
          "titleKey": "academy.node.u2_test",
          "templates": [
            "L1",
            "L2",
            "L3",
            "L7"
          ],
          "questions": 8
        }
      ]
    },
    {
      "id": "u3",
      "days": [
        15,
        21
      ],
      "nodes": [
        {
          "id": "u3.d15.audit",
          "day": 15,
          "kind": "lesson",
          "track": "fridge",
          "level": "hard",
          "minutes": 2,
          "titleKey": "academy.node.d15",
          "templates": [
            "L2"
          ],
          "questions": 5,
          "products": "own",
          "task": "audit"
        },
        {
          "id": "u3.d16.three",
          "day": 16,
          "kind": "cook",
          "track": "save",
          "level": "hard",
          "minutes": 5,
          "titleKey": "academy.node.d16",
          "recipe": {
            "kind": "tag",
            "tag": "from_fridge"
          }
        },
        {
          "id": "u3.d17.plate",
          "day": 17,
          "kind": "lesson",
          "track": "nutrition",
          "level": "hard",
          "minutes": 2,
          "titleKey": "academy.node.d17",
          "templates": [
            "L3"
          ],
          "questions": 6,
          "nutrients": [
            "kcal",
            "protein",
            "fat",
            "fibre"
          ]
        },
        {
          "id": "u3.d18.dough",
          "day": 18,
          "kind": "cook",
          "track": "kitchen",
          "level": "hard",
          "minutes": 5,
          "titleKey": "academy.node.d18",
          "recipe": {
            "kind": "handwritten",
            "id": "dough"
          }
        },
        {
          "id": "u3.d19.nobuy",
          "day": 19,
          "kind": "lesson",
          "track": "save",
          "level": "hard",
          "minutes": 2,
          "titleKey": "academy.node.d19",
          "templates": [
            "L1",
            "L2"
          ],
          "questions": 6,
          "products": "own"
        },
        {
          "id": "u3.d20.prep",
          "day": 20,
          "kind": "cook",
          "track": "plan",
          "level": "hard",
          "minutes": 5,
          "titleKey": "academy.node.d20",
          "recipe": {
            "kind": "handwritten",
            "id": "prep_two_days"
          }
        },
        {
          "id": "u3.d21.dish",
          "day": 21,
          "kind": "cook",
          "track": "kitchen",
          "level": "hard",
          "minutes": 5,
          "titleKey": "academy.node.d21",
          "recipe": {
            "kind": "rank"
          }
        },
        {
          "id": "u3.d21.video",
          "day": 21,
          "kind": "video",
          "track": "kitchen",
          "level": "hard",
          "minutes": 1,
          "titleKey": "academy.node.d21_video",
          "video": "d21"
        },
        {
          "id": "u3.test",
          "day": 21,
          "kind": "test",
          "track": "kitchen",
          "level": "hard",
          "minutes": 2,
          "titleKey": "academy.node.u3_test",
          "templates": [
            "L1",
            "L2",
            "L3",
            "L7"
          ],
          "questions": 8
        }
      ]
    }
  ]
};

export const ORDER_SETS: OrderSet[] = [
  {
    "id": "omelette",
    "dishKey": "academy.dish.omelette",
    "whyKey": "academy.order.omelette.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.omelette.s1",
      "academy.order.omelette.s2",
      "academy.order.omelette.s3",
      "academy.order.omelette.s4"
    ]
  },
  {
    "id": "rice",
    "dishKey": "academy.dish.rice",
    "whyKey": "academy.order.rice.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.rice.s1",
      "academy.order.rice.s2",
      "academy.order.rice.s3",
      "academy.order.rice.s4"
    ]
  },
  {
    "id": "onion_base",
    "dishKey": "academy.dish.onion_base",
    "whyKey": "academy.order.onion_base.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.onion_base.s1",
      "academy.order.onion_base.s2",
      "academy.order.onion_base.s3",
      "academy.order.onion_base.s4"
    ]
  },
  {
    "id": "vinaigrette",
    "dishKey": "academy.dish.vinaigrette",
    "whyKey": "academy.order.vinaigrette.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.vinaigrette.s1",
      "academy.order.vinaigrette.s2",
      "academy.order.vinaigrette.s3"
    ]
  },
  {
    "id": "pancakes",
    "dishKey": "academy.dish.pancakes",
    "whyKey": "academy.order.pancakes.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.pancakes.s1",
      "academy.order.pancakes.s2",
      "academy.order.pancakes.s3",
      "academy.order.pancakes.s4"
    ]
  },
  {
    "id": "sauce",
    "dishKey": "academy.dish.sauce",
    "whyKey": "academy.order.sauce.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.sauce.s1",
      "academy.order.sauce.s2",
      "academy.order.sauce.s3",
      "academy.order.sauce.s4"
    ]
  },
  {
    "id": "pasta",
    "dishKey": "academy.dish.pasta",
    "whyKey": "academy.order.pasta.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.pasta.s1",
      "academy.order.pasta.s2",
      "academy.order.pasta.s3",
      "academy.order.pasta.s4"
    ]
  },
  {
    "id": "roast_veg",
    "dishKey": "academy.dish.roast_veg",
    "whyKey": "academy.order.roast_veg.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.roast_veg.s1",
      "academy.order.roast_veg.s2",
      "academy.order.roast_veg.s3",
      "academy.order.roast_veg.s4"
    ]
  },
  {
    "id": "salad",
    "dishKey": "academy.dish.salad",
    "whyKey": "academy.order.salad.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.salad.s1",
      "academy.order.salad.s2",
      "academy.order.salad.s3"
    ]
  },
  {
    "id": "poached_egg",
    "dishKey": "academy.dish.poached_egg",
    "whyKey": "academy.order.poached_egg.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.poached_egg.s1",
      "academy.order.poached_egg.s2",
      "academy.order.poached_egg.s3",
      "academy.order.poached_egg.s4"
    ]
  },
  {
    "id": "oats",
    "dishKey": "academy.dish.oats",
    "whyKey": "academy.order.oats.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.oats.s1",
      "academy.order.oats.s2",
      "academy.order.oats.s3"
    ]
  },
  {
    "id": "dough",
    "dishKey": "academy.dish.dough",
    "whyKey": "academy.order.dough.why",
    "holoKey": "academy.holo.order",
    "steps": [
      "academy.order.dough.s1",
      "academy.order.dough.s2",
      "academy.order.dough.s3",
      "academy.order.dough.s4"
    ]
  }
];

// ── Academy v2 tasks and level exams (frontend/src/academy/content/taskQuestions.json) ──

export interface TaskSource {
  key: string;
  ref: string;
  /** The sentence on the source page the fact rests on; null for kitchen technique. */
  quote?: string | null;
}

interface TaskCommon {
  id: string;
  /** The path node whose lesson adds this task under academy_v2. */
  node: string;
  titleKey: string;
  holoKey: string;
  whyKey?: string | null;
  source?: TaskSource | null;
  /** Images the app does not ship yet: the task stays out of lessons and exams until they land. */
  waitsFor?: string[];
}

export type TaskContent =
  | (TaskCommon & { type: 'photo'; options: { id: string; image: string; labelKey: string }[]; answer: string })
  | (TaskCommon & { type: 'spot'; image: string; areas: { id: string; labelKey: string; box: [number, number, number, number]; more?: [number, number, number, number][] }[]; answer: string; answerKey: string; rightKey?: string | null })
  | (TaskCommon & { type: 'match'; pairs: { item: string; place: string; source: TaskSource }[] })
  | (TaskCommon & { type: 'build'; fixed: { id: string; share: number }[]; options: string[]; answer: string; cover: string })
  | (TaskCommon & { type: 'mission'; rightKey?: string | null })
  | (TaskCommon & { type: 'watch'; video: string; questionKey: string; options: { id: string; labelKey: string }[]; answer: string });

export interface ExamConfig {
  node: string;
  questions: number;
  pass: number;
  templates: string[];
  subject: string;
  level: string;
}

export interface TaskFile {
  version: number;
  tasks: TaskContent[];
  exams: ExamConfig[];
}

export const TASK_CONTENT: TaskFile = {
  "version": 1,
  "tasks": [
    {
      "id": "milk_door",
      "type": "spot",
      "node": "u1.d2.sort",
      "titleKey": "academy.task.spot.title",
      "holoKey": "academy.task.spot.holo",
      "rightKey": "academy.task.spot.holo_right",
      "image": "spot_fridge_milk_door",
      "areas": [
        {
          "id": "jar",
          "labelKey": "academy.task.spot.area_jar",
          "box": [
            0.34,
            0.25,
            0.44,
            0.39
          ]
        },
        {
          "id": "spinach",
          "labelKey": "academy.task.spot.area_spinach",
          "box": [
            0.47,
            0.27,
            0.67,
            0.39
          ]
        },
        {
          "id": "pot",
          "labelKey": "academy.task.spot.area_pot",
          "box": [
            0.35,
            0.47,
            0.62,
            0.6
          ]
        },
        {
          "id": "fish",
          "labelKey": "academy.task.spot.area_fish",
          "box": [
            0.32,
            0.67,
            0.64,
            0.8
          ]
        },
        {
          "id": "milk",
          "labelKey": "academy.task.spot.area_milk",
          "box": [
            0.87,
            0.52,
            0.97,
            0.93
          ]
        }
      ],
      "answer": "milk",
      "answerKey": "academy.task.spot.answer",
      "whyKey": "academy.task.spot.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://eat-move-save.extension.illinois.edu/eat/cook-smart/food-safety",
        "quote": "Store milk and other dairy products in the main part of the fridge, not the door. Many times the temperature in the door of the fridge is not cold enough for milk and other dairy products."
      }
    },
    {
      "id": "fridge_places",
      "type": "match",
      "node": "u1.d2.sort",
      "titleKey": "academy.task.match.title",
      "holoKey": "academy.task.match.holo",
      "pairs": [
        {
          "item": "raw_fish",
          "place": "bottom_shelf",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "Store raw meat, poultry, and seafood on the bottom shelf of the refrigerator so juices don’t drip onto other foods and cause cross-contamination."
          }
        },
        {
          "item": "milk",
          "place": "top_shelf",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "Top Shelf: Ready-to-eat foods; foods that will not be heated (milk, juices, beverages, cheese, raw vegetables)"
          }
        },
        {
          "item": "mustard",
          "place": "door",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "Store less perishable foods, such as condiments like mustard, pickles, jellies, and ketchup, in the door, which is often warmer than other parts of the refrigerator."
          }
        },
        {
          "item": "frozen_peas",
          "place": "freezer",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "0 F (or below) Safe temperature for frozen foods."
          }
        }
      ],
      "whyKey": "academy.task.match.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
        "quote": "Store raw meat, poultry, and seafood on the bottom shelf of the refrigerator so juices don’t drip onto other foods and cause cross-contamination."
      }
    },
    {
      "id": "balanced_plate",
      "type": "build",
      "node": "u1.d4.list",
      "titleKey": "academy.task.build.title",
      "holoKey": "academy.task.build.holo",
      "fixed": [
        {
          "id": "vegetables",
          "share": 0.5
        },
        {
          "id": "grains",
          "share": 0.25
        }
      ],
      "options": [
        "salmon",
        "more_rice"
      ],
      "answer": "salmon",
      "cover": "cover_balanced_plate",
      "whyKey": "academy.task.build.why",
      "source": {
        "key": "academy.source.harvard_plate",
        "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
        "quote": "Make most of your meal vegetables and fruits – ½ of your plate. … Go for whole grains – ¼ of your plate. … Protein power – ¼ of your plate."
      }
    },
    {
      "id": "milk_inside",
      "type": "mission",
      "node": "u1.d6.shelf",
      "titleKey": "academy.task.mission.title",
      "holoKey": "academy.task.mission.holo",
      "rightKey": "academy.task.mission.holo_right",
      "whyKey": null,
      "source": null
    },
    {
      "id": "onions_golden",
      "type": "photo",
      "node": "u2.d8.oil",
      "titleKey": "academy.task.photo.title",
      "holoKey": "academy.task.photo.holo",
      "options": [
        {
          "id": "pale",
          "image": "pq_onions_1_pale",
          "labelKey": "academy.task.photo.pale"
        },
        {
          "id": "golden",
          "image": "pq_onions_2_golden",
          "labelKey": "academy.task.photo.golden"
        },
        {
          "id": "dark",
          "image": "pq_onions_3_dark",
          "labelKey": "academy.task.photo.dark"
        }
      ],
      "answer": "golden",
      "whyKey": "academy.task.photo.why",
      "source": {
        "key": "academy.source.technique",
        "ref": "kitchen_technique",
        "quote": null
      }
    },
    {
      "id": "list_check",
      "type": "mission",
      "node": "u1.d4.list",
      "titleKey": "academy.task.mission_list.title",
      "holoKey": "academy.task.mission_list.holo",
      "rightKey": "academy.task.mission_list.holo_right",
      "whyKey": null,
      "source": null
    },
    {
      "id": "fridge_times",
      "type": "match",
      "node": "u1.d6.shelf",
      "titleKey": "academy.task.match_fridge_times.title",
      "holoKey": "academy.task.match_fridge_times.holo",
      "pairs": [
        {
          "item": "raw_ground_meat",
          "place": "days_1_2",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "Raw ground meat | 1-2 days"
          }
        },
        {
          "item": "raw_steak",
          "place": "days_3_5",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "Raw roasts, steaks, chops, smoked | 3-5 days"
          }
        },
        {
          "item": "leftovers",
          "place": "days_3_4",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "Cooked meat dishes and leftovers | 3-4 days"
          }
        },
        {
          "item": "sliced_bacon",
          "place": "days_7",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
            "quote": "Sliced bacon | 7 days"
          }
        }
      ],
      "whyKey": "academy.task.match_fridge_times.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
        "quote": "Keep uncooked, ground meat and poultry in the refrigerator only one or two days before cooking or freezing"
      }
    },
    {
      "id": "pan_handle",
      "type": "spot",
      "node": "u2.d8.oil",
      "titleKey": "academy.task.spot_pan.title",
      "holoKey": "academy.task.spot_pan.holo",
      "rightKey": "academy.task.spot_pan.holo_right",
      "image": "spot_stove_pan_handle",
      "areas": [
        {
          "id": "kettle",
          "labelKey": "academy.task.spot_pan.area_kettle",
          "box": [
            0.14,
            0.14,
            0.44,
            0.48
          ]
        },
        {
          "id": "lid",
          "labelKey": "academy.task.spot_pan.area_lid",
          "box": [
            0.51,
            0.32,
            0.85,
            0.48
          ]
        },
        {
          "id": "spoon",
          "labelKey": "academy.task.spot_pan.area_spoon",
          "box": [
            0,
            0.54,
            0.38,
            0.77
          ]
        },
        {
          "id": "handle",
          "labelKey": "academy.task.spot_pan.area_handle",
          "box": [
            0.4,
            0.49,
            0.93,
            0.93
          ],
          "more": [
            [
              0.28,
              0.78,
              0.48,
              0.94
            ]
          ]
        }
      ],
      "answer": "handle",
      "answerKey": "academy.task.spot_pan.answer",
      "whyKey": "academy.task.spot_pan.why",
      "source": {
        "key": "academy.source.usfa",
        "ref": "https://www.usfa.fema.gov/prevention/home-fires/prevent-fires/cooking/",
        "quote": "Turn pot handles toward the back of the stove so that no one can bump them or pull them over."
      }
    },
    {
      "id": "protein_choices",
      "type": "match",
      "node": "u2.d10.protein",
      "titleKey": "academy.task.match_protein.title",
      "holoKey": "academy.task.match_protein.holo",
      "pairs": [
        {
          "item": "beans",
          "place": "healthy_protein",
          "source": {
            "key": "academy.source.harvard_plate",
            "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
            "quote": "Fish, poultry, beans, and nuts are all healthy, versatile protein sources—they can be mixed into salads, and pair well with vegetables on a plate."
          }
        },
        {
          "item": "red_meat",
          "place": "limit",
          "source": {
            "key": "academy.source.harvard_plate",
            "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
            "quote": "Limit red meat, and avoid processed meats such as bacon and sausage."
          }
        },
        {
          "item": "bacon",
          "place": "avoid",
          "source": {
            "key": "academy.source.harvard_plate",
            "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
            "quote": "Limit red meat, and avoid processed meats such as bacon and sausage."
          }
        }
      ],
      "whyKey": "academy.task.match_protein.why",
      "source": {
        "key": "academy.source.harvard_plate",
        "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
        "quote": "Limit red meat, and avoid processed meats such as bacon and sausage."
      }
    },
    {
      "id": "protein_plate",
      "type": "build",
      "node": "u2.d10.protein",
      "titleKey": "academy.task.build.title",
      "holoKey": "academy.task.build_protein.holo",
      "fixed": [
        {
          "id": "vegetables",
          "share": 0.5
        },
        {
          "id": "grains",
          "share": 0.25
        }
      ],
      "options": [
        "beans",
        "bacon"
      ],
      "answer": "beans",
      "cover": "cover_protein_plate",
      "whyKey": "academy.task.build_protein.why",
      "source": {
        "key": "academy.source.harvard_plate",
        "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
        "quote": "Fish, poultry, beans, and nuts are all healthy, versatile protein sources—they can be mixed into salads, and pair well with vegetables on a plate."
      }
    },
    {
      "id": "fifo_front",
      "type": "mission",
      "node": "u2.d11.waste",
      "titleKey": "academy.task.mission_fifo.title",
      "holoKey": "academy.task.mission_fifo.holo",
      "rightKey": "academy.task.mission_fifo.holo_right",
      "whyKey": "academy.task.mission_fifo.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
        "quote": "Practice the First In, First Out method to reduce food waste."
      }
    },
    {
      "id": "fifo_shelf",
      "type": "spot",
      "node": "u2.d11.waste",
      "titleKey": "academy.task.spot_fifo.title",
      "holoKey": "academy.task.spot_fifo.holo",
      "rightKey": "academy.task.spot_fifo.holo_right",
      "image": "spot_fridge_fifo",
      "areas": [
        {
          "id": "new_yogurt",
          "labelKey": "academy.task.spot_fifo.area_new_yogurt",
          "box": [
            0.17,
            0.64,
            0.34,
            0.89
          ]
        },
        {
          "id": "cheese",
          "labelKey": "academy.task.spot_fifo.area_cheese",
          "box": [
            0.35,
            0.7,
            0.54,
            0.89
          ]
        },
        {
          "id": "eggs",
          "labelKey": "academy.task.spot_fifo.area_eggs",
          "box": [
            0.56,
            0.6,
            0.86,
            0.89
          ]
        },
        {
          "id": "old_yogurt",
          "labelKey": "academy.task.spot_fifo.area_old_yogurt",
          "box": [
            0.18,
            0.22,
            0.4,
            0.44
          ]
        }
      ],
      "answer": "old_yogurt",
      "answerKey": "academy.task.spot_fifo.answer",
      "whyKey": "academy.task.mission_fifo.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
        "quote": "Practice the First In, First Out method to reduce food waste."
      }
    },
    {
      "id": "plate_parts",
      "type": "match",
      "node": "u2.d13.plan",
      "titleKey": "academy.task.match_plate.title",
      "holoKey": "academy.task.match_plate.holo",
      "pairs": [
        {
          "item": "brown_rice",
          "place": "whole_grains",
          "source": {
            "key": "academy.source.harvard_plate",
            "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
            "quote": "Whole and intact grains—whole wheat, barley, wheat berries, quinoa, oats, brown rice, and foods made with them, such as whole wheat pasta—have a milder effect on blood sugar and insulin than white bread, white rice, and other refined grains."
          }
        },
        {
          "item": "fish",
          "place": "protein",
          "source": {
            "key": "academy.source.harvard_plate",
            "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
            "quote": "Fish, poultry, beans, and nuts are all healthy, versatile protein sources—they can be mixed into salads, and pair well with vegetables on a plate."
          }
        },
        {
          "item": "spinach",
          "place": "vegetables",
          "source": {
            "key": "academy.source.harvard_plate",
            "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
            "quote": "make about half of your ingredients a variety of colorful vegetables (carrots, celery, spinach, tomatoes, sautéed in olive oil)"
          }
        },
        {
          "item": "olive_oil",
          "place": "healthy_oil",
          "source": {
            "key": "academy.source.harvard_plate",
            "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
            "quote": "Choose healthy vegetable oils like olive, canola, soy, corn, sunflower, peanut, and others"
          }
        }
      ],
      "whyKey": "academy.task.match_plate.why",
      "source": {
        "key": "academy.source.harvard_plate",
        "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
        "quote": "Go for whole grains – ¼ of your plate. … Protein power – ¼ of your plate. … Healthy plant oils – in moderation."
      }
    },
    {
      "id": "plan_plate",
      "type": "build",
      "node": "u2.d13.plan",
      "titleKey": "academy.task.build.title",
      "holoKey": "academy.task.build_plan.holo",
      "fixed": [
        {
          "id": "vegetables",
          "share": 0.5
        },
        {
          "id": "protein",
          "share": 0.25
        }
      ],
      "options": [
        "brown_rice",
        "white_bread"
      ],
      "answer": "brown_rice",
      "cover": "cover_plan_plate",
      "whyKey": "academy.task.build_plan.why",
      "source": {
        "key": "academy.source.harvard_plate",
        "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
        "quote": "Go for whole grains – ¼ of your plate. Whole and intact grains—whole wheat, barley, wheat berries, quinoa, oats, brown rice, and foods made with them, such as whole wheat pasta—have a milder effect on blood sugar and insulin than white bread, white rice, and other refined grains."
      }
    },
    {
      "id": "raw_bottom",
      "type": "mission",
      "node": "u3.d15.audit",
      "titleKey": "academy.task.mission_raw.title",
      "holoKey": "academy.task.mission_raw.holo",
      "rightKey": "academy.task.mission_raw.holo_right",
      "whyKey": "academy.task.mission_raw.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
        "quote": "Store raw meat, poultry, and seafood on the bottom shelf of the refrigerator so juices don’t drip onto other foods and cause cross-contamination."
      }
    },
    {
      "id": "raw_top",
      "type": "spot",
      "node": "u3.d15.audit",
      "titleKey": "academy.task.spot.title",
      "holoKey": "academy.task.spot_raw.holo",
      "rightKey": "academy.task.spot_raw.holo_right",
      "image": "spot_fridge_raw_top",
      "areas": [
        {
          "id": "raw_chicken",
          "labelKey": "academy.task.spot_raw.area_chicken",
          "box": [
            0.15,
            0.24,
            0.4,
            0.38
          ]
        },
        {
          "id": "salad",
          "labelKey": "academy.task.spot_raw.area_salad",
          "box": [
            0.15,
            0.39,
            0.4,
            0.51
          ]
        },
        {
          "id": "eggs",
          "labelKey": "academy.task.spot_raw.area_eggs",
          "box": [
            0.15,
            0.55,
            0.38,
            0.66
          ]
        },
        {
          "id": "ketchup",
          "labelKey": "academy.task.spot_raw.area_ketchup",
          "box": [
            0.7,
            0.48,
            0.84,
            0.71
          ]
        }
      ],
      "answer": "raw_chicken",
      "answerKey": "academy.task.spot_raw.answer",
      "whyKey": "academy.task.mission_raw.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/refrigerator-storage",
        "quote": "Store raw meat, poultry, and seafood on the bottom shelf of the refrigerator so juices don’t drip onto other foods and cause cross-contamination."
      }
    },
    {
      "id": "plate_photo",
      "type": "photo",
      "node": "u3.d17.plate",
      "titleKey": "academy.task.photo_plate.title",
      "holoKey": "academy.task.photo_plate.holo",
      "options": [
        {
          "id": "balanced",
          "image": "pq_plate_1_balanced",
          "labelKey": "academy.task.photo_plate.balanced"
        },
        {
          "id": "pasta",
          "image": "pq_plate_2_pasta",
          "labelKey": "academy.task.photo_plate.pasta"
        },
        {
          "id": "meat",
          "image": "pq_plate_3_meat",
          "labelKey": "academy.task.photo_plate.meat"
        }
      ],
      "answer": "balanced",
      "whyKey": "academy.task.photo_plate.why",
      "source": {
        "key": "academy.source.harvard_plate",
        "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
        "quote": "Make most of your meal vegetables and fruits – ½ of your plate."
      }
    },
    {
      "id": "veg_plate",
      "type": "build",
      "node": "u3.d17.plate",
      "titleKey": "academy.task.build.title",
      "holoKey": "academy.task.build_veg.holo",
      "fixed": [
        {
          "id": "grains",
          "share": 0.25
        },
        {
          "id": "protein",
          "share": 0.25
        }
      ],
      "options": [
        "vegetables",
        "potatoes"
      ],
      "answer": "vegetables",
      "cover": "cover_veg_plate",
      "whyKey": "academy.task.build_veg.why",
      "source": {
        "key": "academy.source.harvard_plate",
        "ref": "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/",
        "quote": "Make most of your meal vegetables and fruits – ½ of your plate. Aim for color and variety, and remember that potatoes don’t count as vegetables on the Healthy Eating Plate because of their negative impact on blood sugar."
      }
    },
    {
      "id": "freezer_date",
      "type": "mission",
      "node": "u3.d19.nobuy",
      "titleKey": "academy.task.mission_freezer.title",
      "holoKey": "academy.task.mission_freezer.holo",
      "rightKey": "academy.task.mission_freezer.holo_right",
      "whyKey": "academy.task.mission_freezer.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/freezer-storage",
        "quote": "For this reason, date packages before you put them in the freezer."
      }
    },
    {
      "id": "freezer_times",
      "type": "match",
      "node": "u3.d19.nobuy",
      "titleKey": "academy.task.match_freezer.title",
      "holoKey": "academy.task.match_freezer.holo",
      "pairs": [
        {
          "item": "bread",
          "place": "months_3",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/freezer-storage",
            "quote": "Bread | 3 months; freeze commercial or homemade bread in a heavy-duty freezer bag."
          }
        },
        {
          "item": "butter",
          "place": "months_12",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/freezer-storage",
            "quote": "Butter or Margarine | 12 months"
          }
        },
        {
          "item": "cooked_poultry",
          "place": "months_4_6",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/freezer-storage",
            "quote": "Cooked Poultry | 4 to 6 months"
          }
        },
        {
          "item": "soup",
          "place": "months_2_4",
          "source": {
            "key": "academy.source.illinois",
            "ref": "https://extension.illinois.edu/food-safety/freezer-storage",
            "quote": "Soups and Stews | 2 to 4 months"
          }
        }
      ],
      "whyKey": "academy.task.match_freezer.why",
      "source": {
        "key": "academy.source.illinois",
        "ref": "https://extension.illinois.edu/food-safety/freezer-storage",
        "quote": "Storage for a long period of time is not dangerous, but flavors and textures can deteriorate."
      }
    }
  ],
  "exams": [
    {
      "node": "u1.test",
      "questions": 10,
      "pass": 8,
      "templates": [
        "L1",
        "L2",
        "L3",
        "L7",
        "match",
        "spot"
      ],
      "subject": "fridge",
      "level": "foundations"
    },
    {
      "node": "u2.test",
      "questions": 10,
      "pass": 8,
      "templates": [
        "L1",
        "L2",
        "L3",
        "L7",
        "match",
        "spot"
      ],
      "subject": "cooking",
      "level": "foundations"
    },
    {
      "node": "u3.test",
      "questions": 10,
      "pass": 8,
      "templates": [
        "L1",
        "L2",
        "L3",
        "L7",
        "match",
        "spot"
      ],
      "subject": "fridge",
      "level": "applied"
    }
  ]
};
