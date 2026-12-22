/**
 * Words of the eight rank recipes (four rewards and their dietary-safe
 * alternatives) in the fifteen app languages (database codes: Ukrainian is
 * 'uk'). EN and UA from docs/content/rank-recipes.md; amounts must match
 * recipes/rankRecipeRecords.ts line for line.
 */

import type { StreakTranslations } from '../streakRecipes.js';

export const RANK_TRANSLATIONS: StreakTranslations = {
  "source": "docs/content/rank-recipes.md (Mariia, 6 Nov 2026): EN and UA as written there, ingredient names added; the other 13 languages translated from EN for this seed and checked line for line against it",
  "locales": [
    "en",
    "da",
    "nl",
    "fi",
    "fr",
    "de",
    "it",
    "lt",
    "pl",
    "pt",
    "ro",
    "ru",
    "es",
    "sv",
    "uk"
  ],
  "recipes": {
    "rank_commis": {
      "en": {
        "title": "Roasted Beetroot with Goat Cheese and Walnuts",
        "description": "Sweet roasted beetroot, soft goat cheese and warm walnuts with a honey and balsamic dressing.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Beetroot",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Goat cheese",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Mixed salad greens",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Walnuts",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Honey",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Balsamic vinegar",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heat the oven to 200 °C. Wrap each beetroot in foil and roast for 40–45 minutes, until a knife slides in easily.",
          "Toast the walnuts in a dry pan for 2–3 minutes, until they smell nutty.",
          "Whisk the olive oil, honey and balsamic vinegar with a pinch of salt and pepper.",
          "Peel the warm beetroot and cut it into wedges.",
          "Lay the greens on plates, add the beetroot, crumble the goat cheese over, scatter the walnuts and spoon over the dressing."
        ]
      },
      "da": {
        "title": "Ovnbagte rødbeder med gedeost og valnødder",
        "description": "Søde ovnbagte rødbeder, blød gedeost og lune valnødder med en dressing af honning og balsamicoeddike.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rødbeder",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Gedeost",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Blandede salatblade",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Valnødder",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Honning",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Balsamicoeddike",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Varm ovnen op til 200 °C. Pak hver rødbede ind i folie, og bag dem i 40–45 minutter, til en kniv let glider igennem.",
          "Rist valnødderne på en tør pande i 2–3 minutter, til de begynder at dufte.",
          "Pisk olivenolie, honning og balsamicoeddike sammen med en knivspids salt og peber.",
          "Pil de lune rødbeder, og skær dem i både.",
          "Fordel salatbladene på tallerkener, og læg rødbederne ovenpå. Smuldr gedeosten over, drys med valnødder, og dryp dressingen over med en ske."
        ]
      },
      "nl": {
        "title": "Geroosterde rode biet met geitenkaas en walnoten",
        "description": "Zoete geroosterde rode biet, zachte geitenkaas en warme walnoten met een dressing van honing en balsamico.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rode biet",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Geitenkaas",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Gemengde sla",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Walnoten",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Honing",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Balsamicoazijn",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Verwarm de oven voor op 200 °C. Wikkel de bieten elk apart in aluminiumfolie en rooster ze 40–45 minuten, tot een mes er makkelijk in glijdt.",
          "Rooster de walnoten 2–3 minuten in een droge koekenpan, tot ze nootachtig ruiken.",
          "Klop de olijfolie, honing en balsamicoazijn los met een snufje zout en peper.",
          "Schil de warme bieten en snijd ze in partjes.",
          "Verdeel de sla over de borden, leg de biet erop, verkruimel de geitenkaas erover, bestrooi met de walnoten en besprenkel met de dressing."
        ]
      },
      "fi": {
        "title": "Uunipunajuuret vuohenjuuston ja saksanpähkinöiden kera",
        "description": "Makeat uunipunajuuret, pehmeä vuohenjuusto ja lämpimät saksanpähkinät hunajasta ja balsamiviinietikasta tehdyn kastikkeen kera.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Punajuuret",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Vuohenjuusto",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Salaattisekoitus",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Saksanpähkinät",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Hunaja",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Balsamiviinietikka",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kuumenna uuni 200 °C:seen. Kääri jokainen punajuuri folioon ja paahda 40–45 minuuttia, kunnes veitsi uppoaa helposti.",
          "Paahda saksanpähkinöitä kuivalla pannulla 2–3 minuuttia, kunnes ne alkavat tuoksua.",
          "Vatkaa sekaisin oliiviöljy, hunaja, balsamiviinietikka sekä ripaus suolaa ja pippuria.",
          "Kuori lämpimät punajuuret ja leikkaa ne lohkoiksi.",
          "Asettele salaatti lautasille ja lisää punajuuret. Murenna vuohenjuusto päälle, ripottele saksanpähkinät pinnalle ja lusikoi kastike päälle."
        ]
      },
      "fr": {
        "title": "Betteraves rôties au chèvre et aux noix",
        "description": "Des betteraves rôties et sucrées, du chèvre fondant et des noix tièdes, avec une vinaigrette au miel et au balsamique.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Betteraves",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Fromage de chèvre",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Mesclun",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Cerneaux de noix",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Miel",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Vinaigre balsamique",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Préchauffez le four à 200 °C. Enveloppez chaque betterave dans du papier aluminium et faites-les rôtir 40–45 minutes, jusqu’à ce que la lame d’un couteau s’y enfonce facilement.",
          "Faites griller les cerneaux de noix à sec dans une poêle 2–3 minutes, jusqu’à ce qu’ils libèrent leur parfum.",
          "Fouettez l’huile d’olive, le miel et le vinaigre balsamique avec une pincée de sel et de poivre.",
          "Pelez les betteraves encore tièdes et coupez-les en quartiers.",
          "Disposez le mesclun dans les assiettes, ajoutez les betteraves, émiettez le chèvre par-dessus, parsemez de noix et nappez de vinaigrette."
        ]
      },
      "de": {
        "title": "Gebackene Rote Bete mit Ziegenkäse und Walnüssen",
        "description": "Süße gebackene Rote Bete, weicher Ziegenkäse und warme Walnüsse mit einem Dressing aus Honig und Balsamico.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rote Bete",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Ziegenkäse",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Gemischte Blattsalate",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Walnüsse",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Honig",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Balsamico-Essig",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heize den Ofen auf 200 °C vor. Wickle jede Rote-Bete-Knolle einzeln in Alufolie und backe sie 40–45 Minuten, bis ein Messer leicht hineingleitet.",
          "Röste die Walnüsse 2–3 Minuten in einer trockenen Pfanne, bis sie nussig duften.",
          "Verquirle Olivenöl, Honig und Balsamico-Essig mit einer Prise Salz und Pfeffer.",
          "Schäle die warme Rote Bete und schneide sie in Spalten.",
          "Verteile den Salat auf Teller, lege die Rote Bete darauf, zerbrösle den Ziegenkäse darüber, bestreue alles mit den Walnüssen und beträufle es mit dem Dressing."
        ]
      },
      "it": {
        "title": "Barbabietole arrosto con formaggio di capra e noci",
        "description": "Barbabietole dolci arrostite, formaggio di capra morbido e noci tiepide, condite con miele e aceto balsamico.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Barbabietole",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Formaggio di capra",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Misticanza",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Noci",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Miele",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Aceto balsamico",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Scalda il forno a 200 °C. Avvolgi ogni barbabietola nella carta stagnola e cuoci in forno per 40–45 minuti, finché la lama di un coltello non affonda senza resistenza.",
          "Tosta le noci in una padella asciutta per 2–3 minuti, finché non profumano di tostato.",
          "Emulsiona con una frusta l’olio d’oliva, il miele e l’aceto balsamico, aggiungendo un pizzico di sale e di pepe.",
          "Pela le barbabietole ancora calde e tagliale a spicchi.",
          "Disponi l’insalata nei piatti, aggiungi le barbabietole, sbriciolaci sopra il formaggio di capra, cospargi con le noci e irrora con il condimento."
        ]
      },
      "lt": {
        "title": "Kepti burokėliai su ožkų sūriu ir graikiniais riešutais",
        "description": "Saldūs kepti burokėliai, minkštas ožkų sūris ir šilti graikiniai riešutai su medaus ir balzamiko acto padažu.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Burokėliai",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Ožkų sūris",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Salotų lapų mišinys",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Graikiniai riešutai",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Medus",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Balzamiko actas",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Įkaitink orkaitę iki 200 °C. Kiekvieną burokėlį suvyniok į foliją ir kepk 40–45 minutes, kol peilis lengvai sulįs.",
          "Graikinius riešutus paskrudink sausoje keptuvėje 2–3 minutes, kol pasklis riešutų kvapas.",
          "Alyvuogių aliejų, medų ir balzamiko actą išplak su žiupsneliu druskos ir pipirų.",
          "Šiltus burokėlius nulupk ir supjaustyk skiltelėmis.",
          "Salotų lapus paskleisk lėkštėse, sudėk burokėlius, ant viršaus sutrupink ožkų sūrį, pabarstyk riešutais ir apšlakstyk padažu."
        ]
      },
      "pl": {
        "title": "Pieczone buraki z kozim serem i orzechami włoskimi",
        "description": "Słodkie pieczone buraki, miękki kozi ser i ciepłe orzechy włoskie z sosem miodowo-balsamicznym.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Buraki",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Kozi ser",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Mieszanka sałat",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Orzechy włoskie",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Miód",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Ocet balsamiczny",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Rozgrzać piekarnik do 200 °C. Każdego buraka zawinąć w folię aluminiową i piec 40–45 minut, aż nóż będzie łatwo wchodził.",
          "Orzechy włoskie prażyć na suchej patelni 2–3 minuty, aż zaczną orzechowo pachnieć.",
          "Oliwę, miód i ocet balsamiczny wymieszać trzepaczką ze szczyptą soli i pieprzu.",
          "Ciepłe buraki obrać i pokroić w cząstki.",
          "Sałatę rozłożyć na talerzach, dodać buraki, pokruszyć na wierzch kozi ser, posypać orzechami i polać sosem."
        ]
      },
      "pt": {
        "title": "Beterraba assada com queijo de cabra e nozes",
        "description": "Beterraba assada e adocicada, queijo de cabra cremoso e nozes mornas, com um molho de mel e balsâmico.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Beterraba",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Queijo de cabra",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Mistura de folhas para salada",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Nozes",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Mel",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Vinagre balsâmico",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Pré-aqueça o forno a 200 °C. Embrulhe cada beterraba em papel de alumínio e asse durante 40–45 minutos, até uma faca entrar com facilidade.",
          "Toste as nozes numa frigideira sem gordura durante 2–3 minutos, até libertarem o aroma.",
          "Bata o azeite, o mel e o vinagre balsâmico com uma pitada de sal e pimenta.",
          "Descasque a beterraba ainda morna e corte-a em gomos.",
          "Disponha as folhas nos pratos, junte a beterraba, esfarele o queijo de cabra por cima, espalhe as nozes e regue com o molho."
        ]
      },
      "ro": {
        "title": "Sfeclă coaptă cu brânză de capră și nuci",
        "description": "Sfeclă roșie coaptă și dulce, brânză de capră moale și nuci calde, cu un sos de miere și oțet balsamic.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Sfeclă roșie",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Brânză de capră",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Mix de frunze verzi",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Nuci",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Miere",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Oțet balsamic",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Încălzește cuptorul la 200 °C. Învelește fiecare sfeclă în folie de aluminiu și coace-o 40–45 de minute, până când un cuțit intră ușor în ea.",
          "Prăjește nucile într-o tigaie uscată 2–3 minute, până încep să miroasă a nucă prăjită.",
          "Amestecă bine cu telul uleiul de măsline, mierea și oțetul balsamic, cu un praf de sare și piper.",
          "Curăță sfecla cât e încă caldă și taie-o în felii groase.",
          "Așază frunzele verzi pe farfurii, adaugă sfecla, sfărâmă deasupra brânza de capră, presară nucile și stropește cu sosul."
        ]
      },
      "ru": {
        "title": "Запечённая свёкла с козьим сыром и грецкими орехами",
        "description": "Сладкая запечённая свёкла, нежный козий сыр и тёплые грецкие орехи с медово-бальзамической заправкой.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Свёкла",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Козий сыр",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Салатная смесь",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Грецкие орехи",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Мёд",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Бальзамический уксус",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Разогрейте духовку до 200 °C. Заверните каждую свёклу в фольгу и запекайте 40–45 минут, пока нож не будет легко входить.",
          "Обжарьте грецкие орехи на сухой сковороде 2–3 минуты, пока не появится ореховый аромат.",
          "Взбейте оливковое масло, мёд и бальзамический уксус со щепоткой соли и перца.",
          "Очистите тёплую свёклу и нарежьте её дольками.",
          "Разложите салат по тарелкам, добавьте свёклу, раскрошите сверху козий сыр, посыпьте орехами и полейте заправкой."
        ]
      },
      "es": {
        "title": "Remolacha asada con queso de cabra y nueces",
        "description": "Remolacha asada y dulce, queso de cabra cremoso y nueces tibias con un aliño de miel y vinagre balsámico.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Remolacha",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Queso de cabra",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Brotes verdes variados",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Nueces",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Miel",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Vinagre balsámico",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Precalienta el horno a 200 °C. Envuelve cada remolacha en papel de aluminio y ásala durante 40–45 minutos, hasta que un cuchillo entre con facilidad.",
          "Tuesta las nueces en una sartén sin aceite durante 2–3 minutos, hasta que huelan a tostado.",
          "Bate el aceite de oliva, la miel y el vinagre balsámico con una pizca de sal y pimienta.",
          "Pela la remolacha aún caliente y córtala en gajos.",
          "Reparte los brotes verdes en los platos, añade la remolacha, desmenuza el queso de cabra por encima, esparce las nueces y riega con el aliño."
        ]
      },
      "sv": {
        "title": "Ugnsrostade rödbetor med getost och valnötter",
        "description": "Söta ugnsrostade rödbetor, mjuk getost och varma valnötter med en dressing på honung och balsamvinäger.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rödbetor",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Getost",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Blandade salladsblad",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Valnötter",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Honung",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Balsamvinäger",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Sätt ugnen på 200 °C. Slå in varje rödbeta i folie och rosta dem i ugnen i 40–45 minuter, tills en kniv lätt går igenom.",
          "Rosta valnötterna i en torr stekpanna i 2–3 minuter, tills de börjar dofta.",
          "Vispa ihop olivolja, honung och balsamvinäger med en nypa salt och peppar.",
          "Skala de varma rödbetorna och skär dem i klyftor.",
          "Lägg salladen på tallrikar och fördela rödbetorna ovanpå. Smula över getosten, strö över valnötterna och ringla över dressingen."
        ]
      },
      "uk": {
        "title": "Запечений буряк із козячим сиром і волоськими горіхами",
        "description": "Солодкий запечений буряк, ніжний козячий сир і теплі горіхи з медово-бальзамічною заправкою.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Буряк",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "goat_cheese",
            "name": "Козячий сир",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "mixed_salad_greens",
            "name": "Мікс салатної зелені",
            "quantity": 60,
            "unit": "g"
          },
          {
            "key": "walnuts",
            "name": "Волоські горіхи",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "honey",
            "name": "Мед",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "balsamic",
            "name": "Бальзамічний оцет",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Розігрійте духовку до 200 °C. Загорніть кожен буряк у фольгу й запікайте 40–45 хвилин, доки ніж не входитиме легко.",
          "Підсмажте волоські горіхи на сухій сковороді 2–3 хвилини, доки не з'явиться горіховий аромат.",
          "Збийте оливкову олію, мед і бальзамічний оцет зі щіпкою солі й перцю.",
          "Очистьте теплий буряк і наріжте його часточками.",
          "Викладіть зелень на тарілки, додайте буряк, розкришіть зверху козячий сир, посипте горіхами й полийте заправкою."
        ]
      }
    },
    "rank_commis_safe": {
      "en": {
        "title": "Roasted Beetroot with Lentils and Orange",
        "description": "Roasted beetroot, tender lentils and fresh orange with crunchy pumpkin seeds.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Beetroot",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Cooked green lentils",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Orange",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Arugula",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pumpkin seeds",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Red wine vinegar",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heat the oven to 200 °C. Wrap each beetroot in foil and roast for 40–45 minutes, until a knife slides in easily.",
          "Peel the orange and cut it into segments over a bowl to catch the juice.",
          "Whisk the orange juice, olive oil and vinegar with a pinch of salt and pepper.",
          "Peel the warm beetroot, cut it into wedges and toss it with the lentils and half the dressing.",
          "Lay the arugula on plates, add the beetroot and lentils, top with orange segments and pumpkin seeds, and spoon over the rest of the dressing."
        ]
      },
      "da": {
        "title": "Ovnbagte rødbeder med linser og appelsin",
        "description": "Ovnbagte rødbeder, møre linser og frisk appelsin med sprøde græskarkerner.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rødbeder",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Kogte grønne linser",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Appelsin",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rucola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Græskarkerner",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Rødvinseddike",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Varm ovnen op til 200 °C. Pak hver rødbede ind i folie, og bag dem i 40–45 minutter, til en kniv let glider igennem.",
          "Skræl appelsinen, og skær den ud i både over en skål, så saften samles i skålen.",
          "Pisk appelsinsaft, olivenolie og eddike sammen med en knivspids salt og peber.",
          "Pil de lune rødbeder, skær dem i både, og vend dem med linserne og halvdelen af dressingen.",
          "Fordel rucolaen på tallerkener, og læg rødbeder og linser ovenpå. Top med appelsinbåde og græskarkerner, og dryp resten af dressingen over."
        ]
      },
      "nl": {
        "title": "Geroosterde rode biet met linzen en sinaasappel",
        "description": "Geroosterde rode biet, zachte linzen en frisse sinaasappel met knapperige pompoenpitten.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rode biet",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Gekookte groene linzen",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Sinaasappel",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rucola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pompoenpitten",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Rodewijnazijn",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Verwarm de oven voor op 200 °C. Wikkel de bieten elk apart in aluminiumfolie en rooster ze 40–45 minuten, tot een mes er makkelijk in glijdt.",
          "Schil de sinaasappel en snijd hem boven een kom in partjes, zodat je het sap opvangt.",
          "Klop het sinaasappelsap, de olijfolie en de azijn los met een snufje zout en peper.",
          "Schil de warme bieten, snijd ze in partjes en meng ze met de linzen en de helft van de dressing.",
          "Verdeel de rucola over de borden, leg de biet en de linzen erop, maak af met de sinaasappelpartjes en pompoenpitten en schep de rest van de dressing erover."
        ]
      },
      "fi": {
        "title": "Uunipunajuuret linssien ja appelsiinin kera",
        "description": "Uunipunajuuria, pehmeitä linssejä ja raikasta appelsiinia rapeiden kurpitsansiementen kera.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Punajuuret",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Keitetyt vihreät linssit",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Appelsiini",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rucola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Kurpitsansiemenet",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Punaviinietikka",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kuumenna uuni 200 °C:seen. Kääri jokainen punajuuri folioon ja paahda 40–45 minuuttia, kunnes veitsi uppoaa helposti.",
          "Kuori appelsiini ja leikkaa se lohkoiksi kulhon päällä, jotta mehu jää talteen.",
          "Vatkaa sekaisin appelsiinimehu, oliiviöljy, etikka sekä ripaus suolaa ja pippuria.",
          "Kuori lämpimät punajuuret, leikkaa ne lohkoiksi ja sekoita joukkoon linssit ja puolet kastikkeesta.",
          "Asettele rucola lautasille ja lisää punajuuret ja linssit. Nosta päälle appelsiinilohkot ja kurpitsansiemenet ja lusikoi loput kastikkeesta pinnalle."
        ]
      },
      "fr": {
        "title": "Betteraves rôties aux lentilles et à l’orange",
        "description": "Des betteraves rôties, des lentilles fondantes et de l’orange fraîche, avec des graines de courge croquantes.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Betteraves",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Lentilles vertes cuites",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Orange",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Roquette",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Graines de courge",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Vinaigre de vin rouge",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Préchauffez le four à 200 °C. Enveloppez chaque betterave dans du papier aluminium et faites-les rôtir 40–45 minutes, jusqu’à ce que la lame d’un couteau s’y enfonce facilement.",
          "Pelez l’orange à vif et prélevez les suprêmes au-dessus d’un bol pour recueillir le jus.",
          "Fouettez le jus d’orange, l’huile d’olive et le vinaigre avec une pincée de sel et de poivre.",
          "Pelez les betteraves encore tièdes, coupez-les en quartiers et mélangez-les avec les lentilles et la moitié de la vinaigrette.",
          "Disposez la roquette dans les assiettes, ajoutez les betteraves et les lentilles, garnissez de suprêmes d’orange et de graines de courge, puis nappez du reste de vinaigrette."
        ]
      },
      "de": {
        "title": "Gebackene Rote Bete mit Linsen und Orange",
        "description": "Gebackene Rote Bete, zarte Linsen und frische Orange mit knusprigen Kürbiskernen.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rote Bete",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Gekochte grüne Linsen",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Orange",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rucola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Kürbiskerne",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Rotweinessig",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heize den Ofen auf 200 °C vor. Wickle jede Rote-Bete-Knolle einzeln in Alufolie und backe sie 40–45 Minuten, bis ein Messer leicht hineingleitet.",
          "Schäle die Orange und löse die Filets über einer Schüssel heraus, um den Saft aufzufangen.",
          "Verquirle Orangensaft, Olivenöl und Essig mit einer Prise Salz und Pfeffer.",
          "Schäle die warme Rote Bete, schneide sie in Spalten und mische sie mit den Linsen und der Hälfte des Dressings.",
          "Verteile den Rucola auf Teller, gib Rote Bete und Linsen darauf, belege alles mit Orangenfilets und Kürbiskernen und beträufle es mit dem restlichen Dressing."
        ]
      },
      "it": {
        "title": "Barbabietole arrosto con lenticchie e arancia",
        "description": "Barbabietole arrosto, lenticchie tenere e arancia fresca con semi di zucca croccanti.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Barbabietole",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Lenticchie verdi cotte",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Arancia",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rucola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Semi di zucca",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Aceto di vino rosso",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Scalda il forno a 200 °C. Avvolgi ogni barbabietola nella carta stagnola e cuoci in forno per 40–45 minuti, finché la lama di un coltello non affonda senza resistenza.",
          "Pela l’arancia a vivo e ricavane gli spicchi sopra una ciotola, così da raccoglierne il succo.",
          "Emulsiona con una frusta il succo d’arancia, l’olio d’oliva e l’aceto, aggiungendo un pizzico di sale e di pepe.",
          "Pela le barbabietole ancora calde, tagliale a spicchi e mescolale con le lenticchie e metà del condimento.",
          "Disponi la rucola nei piatti, aggiungi barbabietole e lenticchie, completa con gli spicchi d’arancia e i semi di zucca e irrora con il resto del condimento."
        ]
      },
      "lt": {
        "title": "Kepti burokėliai su lęšiais ir apelsinu",
        "description": "Kepti burokėliai, švelnūs lęšiai ir šviežias apelsinas su traškiomis moliūgų sėklomis.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Burokėliai",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Virti žalieji lęšiai",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Apelsinas",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rukola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Moliūgų sėklos",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Raudonojo vyno actas",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Įkaitink orkaitę iki 200 °C. Kiekvieną burokėlį suvyniok į foliją ir kepk 40–45 minutes, kol peilis lengvai sulįs.",
          "Apelsiną nulupk ir virš dubens išpjaustyk skilteles, kad surinktum sultis.",
          "Apelsinų sultis, alyvuogių aliejų ir actą išplak su žiupsneliu druskos ir pipirų.",
          "Šiltus burokėlius nulupk, supjaustyk skiltelėmis ir sumaišyk su lęšiais ir puse padažo.",
          "Rukolą paskleisk lėkštėse, sudėk burokėlius su lęšiais, ant viršaus dėk apelsino skilteles ir moliūgų sėklas ir apšlakstyk likusiu padažu."
        ]
      },
      "pl": {
        "title": "Pieczone buraki z soczewicą i pomarańczą",
        "description": "Pieczone buraki, delikatna soczewica i świeża pomarańcza z chrupiącymi pestkami dyni.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Buraki",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Ugotowana zielona soczewica",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Pomarańcza",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rukola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pestki dyni",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Ocet z czerwonego wina",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Rozgrzać piekarnik do 200 °C. Każdego buraka zawinąć w folię aluminiową i piec 40–45 minut, aż nóż będzie łatwo wchodził.",
          "Pomarańczę obrać i nad miską wykroić z niej cząstki, tak aby zebrać sok.",
          "Sok pomarańczowy, oliwę i ocet wymieszać trzepaczką ze szczyptą soli i pieprzu.",
          "Ciepłe buraki obrać, pokroić w cząstki i wymieszać z soczewicą i połową sosu.",
          "Rukolę rozłożyć na talerzach, dodać buraki z soczewicą, na wierzchu ułożyć cząstki pomarańczy i pestki dyni, a następnie polać resztą sosu."
        ]
      },
      "pt": {
        "title": "Beterraba assada com lentilhas e laranja",
        "description": "Beterraba assada, lentilhas macias e laranja fresca com sementes de abóbora estaladiças.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Beterraba",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Lentilhas verdes cozidas",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Laranja",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rúcula",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Sementes de abóbora",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Vinagre de vinho tinto",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Pré-aqueça o forno a 200 °C. Embrulhe cada beterraba em papel de alumínio e asse durante 40–45 minutos, até uma faca entrar com facilidade.",
          "Descasque a laranja e corte-a em gomos por cima de uma taça, para aproveitar o sumo.",
          "Bata o sumo de laranja, o azeite e o vinagre com uma pitada de sal e pimenta.",
          "Descasque a beterraba ainda morna, corte-a em gomos e envolva-a com as lentilhas e metade do molho.",
          "Disponha a rúcula nos pratos, junte a beterraba e as lentilhas, cubra com os gomos de laranja e as sementes de abóbora e regue com o resto do molho."
        ]
      },
      "ro": {
        "title": "Sfeclă coaptă cu linte și portocală",
        "description": "Sfeclă coaptă, linte fragedă și portocală proaspătă, cu semințe de dovleac crocante.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Sfeclă roșie",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Linte verde fiartă",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Portocală",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rucola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Semințe de dovleac",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Oțet de vin roșu",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Încălzește cuptorul la 200 °C. Învelește fiecare sfeclă în folie de aluminiu și coace-o 40–45 de minute, până când un cuțit intră ușor în ea.",
          "Curăță portocala și taie-o în segmente deasupra unui bol, ca să strângi sucul.",
          "Amestecă bine cu telul sucul de portocală, uleiul de măsline și oțetul, cu un praf de sare și piper.",
          "Curăță sfecla cât e încă caldă, taie-o în felii groase și amestec-o cu lintea și jumătate din sos.",
          "Așază rucola pe farfurii, adaugă sfecla și lintea, pune deasupra segmentele de portocală și semințele de dovleac, apoi stropește cu restul sosului."
        ]
      },
      "ru": {
        "title": "Запечённая свёкла с чечевицей и апельсином",
        "description": "Запечённая свёкла, нежная чечевица и свежий апельсин с хрустящими тыквенными семечками.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Свёкла",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Варёная зелёная чечевица",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Апельсин",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Руккола",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Тыквенные семечки",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Красный винный уксус",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Разогрейте духовку до 200 °C. Заверните каждую свёклу в фольгу и запекайте 40–45 минут, пока нож не будет легко входить.",
          "Очистите апельсин и нарежьте его дольками над миской, чтобы собрать сок.",
          "Взбейте апельсиновый сок, оливковое масло и уксус со щепоткой соли и перца.",
          "Очистите тёплую свёклу, нарежьте дольками и перемешайте с чечевицей и половиной заправки.",
          "Разложите рукколу по тарелкам, добавьте свёклу с чечевицей, сверху выложите дольки апельсина и тыквенные семечки и полейте оставшейся заправкой."
        ]
      },
      "es": {
        "title": "Remolacha asada con lentejas y naranja",
        "description": "Remolacha asada, lentejas tiernas y naranja fresca con semillas de calabaza crujientes.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Remolacha",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Lentejas verdes cocidas",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Naranja",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Rúcula",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Semillas de calabaza",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Vinagre de vino tinto",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Precalienta el horno a 200 °C. Envuelve cada remolacha en papel de aluminio y ásala durante 40–45 minutos, hasta que un cuchillo entre con facilidad.",
          "Pela la naranja y córtala en gajos sobre un bol para recoger el zumo.",
          "Bate el zumo de naranja, el aceite de oliva y el vinagre con una pizca de sal y pimienta.",
          "Pela la remolacha aún caliente, córtala en gajos y mézclala con las lentejas y la mitad del aliño.",
          "Reparte la rúcula en los platos, añade la remolacha y las lentejas, cubre con los gajos de naranja y las semillas de calabaza, y riega con el resto del aliño."
        ]
      },
      "sv": {
        "title": "Ugnsrostade rödbetor med linser och apelsin",
        "description": "Ugnsrostade rödbetor, mjuka linser och färsk apelsin med krispiga pumpafrön.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Rödbetor",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Kokta gröna linser",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Apelsin",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Ruccola",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pumpafrön",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Rödvinsvinäger",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Sätt ugnen på 200 °C. Slå in varje rödbeta i folie och rosta dem i ugnen i 40–45 minuter, tills en kniv lätt går igenom.",
          "Skala apelsinen och skär ut klyftorna över en skål så att du tar vara på saften.",
          "Vispa ihop apelsinsaften, olivoljan och vinägern med en nypa salt och peppar.",
          "Skala de varma rödbetorna, skär dem i klyftor och vänd runt dem med linserna och hälften av dressingen.",
          "Lägg ruccolan på tallrikar och fördela rödbetorna och linserna ovanpå. Toppa med apelsinklyftor och pumpafrön och ringla över resten av dressingen."
        ]
      },
      "uk": {
        "title": "Запечений буряк із сочевицею та апельсином",
        "description": "Запечений буряк, ніжна сочевиця і свіжий апельсин із хрустким гарбузовим насінням.",
        "ingredients": [
          {
            "key": "beetroot",
            "name": "Буряк",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "lentils",
            "name": "Варена зелена сочевиця",
            "quantity": 200,
            "unit": "g"
          },
          {
            "key": "orange",
            "name": "Апельсин",
            "quantity": 150,
            "unit": "g"
          },
          {
            "key": "arugula",
            "name": "Рукола",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Гарбузове насіння",
            "quantity": 20,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 20,
            "unit": "ml"
          },
          {
            "key": "redwinevinegar",
            "name": "Червоний винний оцет",
            "quantity": 10,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Розігрійте духовку до 200 °C. Загорніть кожен буряк у фольгу й запікайте 40–45 хвилин, доки ніж не входитиме легко.",
          "Очистьте апельсин і наріжте його часточками над мискою, щоб зібрати сік.",
          "Збийте апельсиновий сік, оливкову олію й оцет зі щіпкою солі й перцю.",
          "Очистьте теплий буряк, наріжте часточками й перемішайте із сочевицею та половиною заправки.",
          "Викладіть руколу на тарілки, додайте буряк із сочевицею, зверху — апельсин і гарбузове насіння, полийте рештою заправки."
        ]
      }
    },
    "rank_line_cook": {
      "en": {
        "title": "Lemon Garlic Chicken with Crispy Potatoes",
        "description": "Golden chicken thighs and crispy potatoes from one pan, finished with lemon, garlic and rosemary butter.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Chicken thighs (skin-on, boneless)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Baby potatoes",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lemon",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Garlic",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Fresh rosemary",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Butter",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Boil the halved potatoes in salted water for 10 minutes, drain and let them steam dry.",
          "Pat the chicken dry and season it well with salt and pepper.",
          "Heat half the oil in a large pan. Lay the chicken skin side down and cook for 8–10 minutes without moving it, until the skin is deep golden. Turn and cook 6–8 minutes more, until cooked through. Set aside.",
          "Add the rest of the oil and the potatoes to the pan and fry for 10 minutes, turning, until crisp.",
          "Add the butter, crushed garlic, rosemary and lemon juice, spoon the butter over the potatoes, return the chicken for 1 minute and serve with lemon wedges."
        ]
      },
      "da": {
        "title": "Kylling med citron og hvidløg og sprøde kartofler",
        "description": "Gyldne kyllingelår og sprøde kartofler fra én pande, vendt med citron, hvidløg og rosmarinsmør.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Kyllingelår (med skind, uden ben)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Små kartofler",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Hvidløg",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Frisk rosmarin",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Smør",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kog de halverede kartofler i saltet vand i 10 minutter, hæld vandet fra, og lad dem dampe af.",
          "Dup kyllingen tør, og krydr den godt med salt og peber.",
          "Varm halvdelen af olien op på en stor pande. Læg kyllingen i med skindsiden nedad, og steg den i 8–10 minutter uden at flytte den, til skindet er dybt gyldent. Vend den, og steg den i 6–8 minutter mere, til den er gennemstegt. Sæt den til side.",
          "Kom resten af olien og kartoflerne på panden, og steg dem i 10 minutter under vending, til de er sprøde.",
          "Tilsæt smør, knust hvidløg, rosmarin og citronsaft, og øs smørret over kartoflerne. Læg kyllingen tilbage på panden i 1 minut, og server med citronbåde."
        ]
      },
      "nl": {
        "title": "Citroen-knoflookkip met krokante aardappeltjes",
        "description": "Goudbruine kippendijen en krokante aardappeltjes uit één pan, afgemaakt met citroen, knoflook en rozemarijnboter.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Kippendijen (met vel, zonder bot)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Krieltjes",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citroen",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoflook",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Verse rozemarijn",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Boter",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kook de gehalveerde krieltjes 10 minuten in water met zout, giet ze af en laat ze uitdampen.",
          "Dep de kip droog en breng hem goed op smaak met zout en peper.",
          "Verhit de helft van de olie in een grote koekenpan. Leg de kip met het vel naar beneden in de pan en bak hem 8–10 minuten zonder hem te verschuiven, tot het vel diep goudbruin is. Keer hem om en bak hem nog 6–8 minuten, tot hij gaar is. Haal hem uit de pan en zet apart.",
          "Doe de rest van de olie en de krieltjes in de pan en bak ze al kerend 10 minuten, tot ze krokant zijn.",
          "Voeg de boter, de gekneusde knoflook, de rozemarijn en het citroensap toe, schep de boter over de krieltjes, leg de kip nog 1 minuut terug in de pan en serveer met partjes citroen."
        ]
      },
      "fi": {
        "title": "Sitruuna-valkosipulikana ja rapeat perunat",
        "description": "Kullanruskeat kanan reisifileet ja rapeat perunat samalla pannulla, viimeisteltynä sitruunalla, valkosipulilla ja rosmariinivoilla.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Kanan reisifileet (nahalliset, luuttomat)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Pikkuperunat",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Sitruuna",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Valkosipuli",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Tuore rosmariini",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Voi",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Keitä halkaistuja perunoita suolatussa vedessä 10 minuuttia, valuta ja anna niiden höyrystyä kuiviksi.",
          "Taputtele kana kuivaksi ja mausta se reilusti suolalla ja pippurilla.",
          "Kuumenna puolet öljystä isolla pannulla. Nosta kana pannulle nahkapuoli alaspäin ja paista 8–10 minuuttia liikuttamatta, kunnes nahka on syvän kullanruskea. Käännä ja paista vielä 6–8 minuuttia, kunnes kana on kypsä. Nosta sivuun.",
          "Lisää pannulle loput öljystä ja perunat ja paista 10 minuuttia välillä käännellen, kunnes ne ovat rapeita.",
          "Lisää voi, murskattu valkosipuli, rosmariini ja sitruunamehu ja lusikoi voita perunoiden päälle. Palauta kana pannulle 1 minuutiksi ja tarjoa sitruunalohkojen kanssa."
        ]
      },
      "fr": {
        "title": "Poulet au citron et à l’ail, pommes de terre croustillantes",
        "description": "Des hauts de cuisse de poulet dorés et des pommes de terre croustillantes cuits dans une seule poêle, relevés d’un beurre au citron, à l’ail et au romarin.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Hauts de cuisse de poulet (avec la peau, désossés)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Pommes de terre grenaille",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ail",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Romarin frais",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Beurre",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Faites cuire les pommes de terre coupées en deux 10 minutes dans de l’eau salée, égouttez-les et laissez-les sécher à l’air libre.",
          "Épongez le poulet et assaisonnez-le généreusement de sel et de poivre.",
          "Faites chauffer la moitié de l’huile dans une grande poêle. Posez le poulet côté peau et faites-le cuire 8–10 minutes sans le bouger, jusqu’à ce que la peau soit bien dorée. Retournez-le et poursuivez la cuisson 6–8 minutes, jusqu’à ce qu’il soit cuit à cœur. Réservez.",
          "Versez le reste de l’huile et les pommes de terre dans la poêle et faites-les revenir 10 minutes en les retournant, jusqu’à ce qu’elles soient croustillantes.",
          "Ajoutez le beurre, l’ail écrasé, le romarin et le jus de citron, arrosez les pommes de terre de beurre fondu, remettez le poulet 1 minute et servez avec des quartiers de citron."
        ]
      },
      "de": {
        "title": "Zitronen-Knoblauch-Hähnchen mit knusprigen Kartoffeln",
        "description": "Goldbraune Hähnchenschenkel und knusprige Kartoffeln aus einer Pfanne, verfeinert mit Zitrone, Knoblauch und Rosmarinbutter.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Hähnchenoberschenkel (mit Haut, ohne Knochen)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Drillinge",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Zitrone",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoblauch",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Frischer Rosmarin",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Butter",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Koche die halbierten Kartoffeln 10 Minuten in Salzwasser, gieße sie ab und lass sie ausdampfen.",
          "Tupfe das Hähnchen trocken und würze es kräftig mit Salz und Pfeffer.",
          "Erhitze die Hälfte des Öls in einer großen Pfanne. Lege das Hähnchen mit der Hautseite nach unten hinein und brate es 8–10 Minuten, ohne es zu bewegen, bis die Haut tief goldbraun ist. Wende es und brate es weitere 6–8 Minuten, bis es durchgegart ist. Stelle es beiseite.",
          "Gib das restliche Öl und die Kartoffeln in die Pfanne und brate sie unter Wenden 10 Minuten, bis sie knusprig sind.",
          "Gib Butter, angedrückten Knoblauch, Rosmarin und Zitronensaft dazu, übergieße die Kartoffeln mit der Butter, lege das Hähnchen für 1 Minute zurück in die Pfanne und serviere alles mit Zitronenspalten."
        ]
      },
      "it": {
        "title": "Pollo al limone e aglio con patate croccanti",
        "description": "Sovracosce di pollo dorate e patate croccanti cotte in un’unica padella, rifinite con burro al limone, aglio e rosmarino.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Sovracosce di pollo (con pelle, disossate)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Patate novelle",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limone",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Aglio",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Rosmarino fresco",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Burro",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Lessa le patate tagliate a metà in acqua salata per 10 minuti, scolale e lascia che il vapore le asciughi.",
          "Tampona il pollo con carta da cucina e condiscilo bene con sale e pepe.",
          "Scalda metà dell’olio in una padella grande. Adagia il pollo dalla parte della pelle e cuocilo per 8–10 minuti senza muoverlo, finché la pelle non è ben dorata. Giralo e cuoci per altri 6–8 minuti, finché non è cotto anche all’interno. Tienilo da parte.",
          "Versa nella padella il resto dell’olio e le patate e falle rosolare per 10 minuti, girandole, finché non diventano croccanti.",
          "Aggiungi il burro, l’aglio schiacciato, il rosmarino e il succo di limone, irrora le patate con il burro, rimetti il pollo in padella per 1 minuto e servi con spicchi di limone."
        ]
      },
      "lt": {
        "title": "Vištiena su citrina, česnaku ir traškiomis bulvėmis",
        "description": "Auksinės vištienos šlaunelės ir traškios bulvės iš vienos keptuvės su citrina, česnaku ir rozmarinų sviestu.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Vištienos šlaunelės (su oda, be kaulo)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Mažos bulvytės",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citrina",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Česnakas",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Šviežias rozmarinas",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Sviestas",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Perpjautas pusiau bulves virk pasūdytame vandenyje 10 minučių, nukošk ir palik, kad garuodamos apdžiūtų.",
          "Vištieną nusausink ir gerai pagardink druska bei pipirais.",
          "Didelėje keptuvėje įkaitink pusę aliejaus. Vištieną dėk oda žemyn ir kepk 8–10 minučių nejudinant, kol oda taps sodriai auksinė. Apversk ir kepk dar 6–8 minutes, kol iškeps. Atidėk.",
          "Į keptuvę įpilk likusį aliejų, sudėk bulves ir kepk 10 minučių, vis pavartant, kol taps traškios.",
          "Sudėk sviestą, sutraiškytą česnaką, rozmariną ir citrinos sultis, šaukštu užpilk sviestą ant bulvių, 1 minutei grąžink vištieną ir patiek su citrinos skiltelėmis."
        ]
      },
      "pl": {
        "title": "Kurczak z cytryną i czosnkiem z chrupiącymi ziemniakami",
        "description": "Złociste udka z kurczaka i chrupiące ziemniaki z jednej patelni, wykończone masłem z cytryną, czosnkiem i rozmarynem.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Udka z kurczaka bez kości, ze skórą",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Małe ziemniaki",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Cytryna",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Czosnek",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Świeży rozmaryn",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Masło",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Przekrojone na pół ziemniaki gotować w osolonej wodzie 10 minut, odcedzić i odstawić, aby odparowały.",
          "Kurczaka osuszyć i dobrze doprawić solą i pieprzem.",
          "Na dużej patelni rozgrzać połowę oliwy. Kurczaka ułożyć skórą do dołu i smażyć 8–10 minut, nie ruszając go, aż skóra mocno się zezłoci. Obrócić i smażyć jeszcze 6–8 minut, do pełnego usmażenia. Odłożyć na bok.",
          "Na patelnię wlać resztę oliwy, dodać ziemniaki i smażyć 10 minut, obracając, aż będą chrupiące.",
          "Dodać masło, zgnieciony czosnek, rozmaryn i sok z cytryny, polewać ziemniaki masłem z łyżki, włożyć z powrotem kurczaka na 1 minutę i podawać z cząstkami cytryny."
        ]
      },
      "pt": {
        "title": "Frango com limão e alho e batatas estaladiças",
        "description": "Coxas de frango douradas e batatas estaladiças feitas numa só frigideira, finalizadas com manteiga de limão, alho e alecrim.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Coxas de frango desossadas, com pele",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Batatinhas",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limão",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Alho",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Alecrim fresco",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Manteiga",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Coza as batatas cortadas ao meio em água temperada com sal durante 10 minutos, escorra-as e deixe evaporar a água.",
          "Seque bem o frango com papel de cozinha e tempere-o generosamente com sal e pimenta.",
          "Aqueça metade do azeite numa frigideira grande. Coloque o frango com a pele virada para baixo e cozinhe durante 8–10 minutos sem lhe mexer, até a pele ficar bem dourada. Vire e cozinhe mais 6–8 minutos, até estar bem cozinhado por dentro. Reserve.",
          "Junte o resto do azeite e as batatas à frigideira e frite durante 10 minutos, virando-as, até ficarem estaladiças.",
          "Junte a manteiga, o alho esmagado, o alecrim e o sumo de limão, regue as batatas com a manteiga, volte a colocar o frango durante 1 minuto e sirva com gomos de limão."
        ]
      },
      "ro": {
        "title": "Pui cu lămâie și usturoi, cu cartofi crocanți",
        "description": "Pulpe de pui aurii și cartofi crocanți gătiți în aceeași tigaie, cu un final de unt cu lămâie, usturoi și rozmarin.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Pulpe superioare de pui (cu piele, dezosate)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Cartofi noi",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lămâie",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Usturoi",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Rozmarin proaspăt",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Unt",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Fierbe cartofii tăiați în jumătăți în apă cu sare 10 minute, scurge-i și lasă-i să se zvânte în aburul lor.",
          "Șterge bine puiul cu prosoape de hârtie și condimentează-l din belșug cu sare și piper.",
          "Încălzește jumătate din ulei într-o tigaie mare. Așază puiul cu pielea în jos și gătește-l 8–10 minute fără să-l miști, până când pielea devine bine aurie. Întoarce-l și gătește-l încă 6–8 minute, până e făcut complet. Pune-l deoparte.",
          "Adaugă în tigaie restul uleiului și cartofii și prăjește-i 10 minute, întorcându-i, până devin crocanți.",
          "Adaugă untul, usturoiul strivit, rozmarinul și sucul de lămâie, stropește cartofii cu untul topit, pune puiul înapoi în tigaie pentru 1 minut și servește cu felii de lămâie."
        ]
      },
      "ru": {
        "title": "Курица с лимоном, чесноком и хрустящим картофелем",
        "description": "Золотистые куриные бёдра и хрустящий картофель из одной сковороды, с лимоном, чесноком и сливочным маслом с розмарином.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Куриные бёдра (с кожей, без кости)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Небольшие картофелины",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Чеснок",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Свежий розмарин",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Сливочное масло",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Отварите разрезанный пополам картофель в подсоленной воде 10 минут, слейте воду и дайте ему обсохнуть.",
          "Обсушите курицу и хорошо приправьте солью и перцем.",
          "Разогрейте половину оливкового масла в большой сковороде. Выложите курицу кожей вниз и жарьте 8–10 минут, не сдвигая, пока кожа не станет насыщенно-золотистой. Переверните и жарьте ещё 6–8 минут до готовности. Отложите.",
          "Добавьте в сковороду оставшееся оливковое масло и картофель и жарьте 10 минут, переворачивая, пока он не станет хрустящим.",
          "Добавьте сливочное масло, раздавленный чеснок, розмарин и лимонный сок, полейте картофель маслом с ложки, верните курицу на 1 минуту и подавайте с дольками лимона."
        ]
      },
      "es": {
        "title": "Pollo al limón y ajo con patatas crujientes",
        "description": "Contramuslos de pollo dorados y patatas crujientes en una sola sartén, terminados con mantequilla de limón, ajo y romero.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Contramuslos de pollo (con piel, deshuesados)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Patatas pequeñas",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limón",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ajo",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Romero fresco",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Mantequilla",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Cuece las patatas cortadas por la mitad en agua con sal durante 10 minutos, escúrrelas y deja que se sequen con su propio vapor.",
          "Seca bien el pollo con papel de cocina y salpimiéntalo generosamente.",
          "Calienta la mitad del aceite en una sartén grande. Coloca el pollo con la piel hacia abajo y cocínalo durante 8–10 minutos sin moverlo, hasta que la piel esté muy dorada. Dale la vuelta y cocínalo 6–8 minutos más, hasta que esté hecho por dentro. Resérvalo.",
          "Añade a la sartén el resto del aceite y las patatas y fríelas durante 10 minutos, dándoles la vuelta, hasta que estén crujientes.",
          "Añade la mantequilla, el ajo machacado, el romero y el zumo de limón, riega las patatas con la mantequilla, vuelve a poner el pollo en la sartén durante 1 minuto y sirve con gajos de limón."
        ]
      },
      "sv": {
        "title": "Citron- och vitlökskyckling med krispig potatis",
        "description": "Gyllene kycklinglår och krispig potatis i en och samma panna, avslutade med citron, vitlök och rosmarinsmör.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Kycklinglårfilé (med skinn, benfri)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Småpotatis",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Vitlök",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Färsk rosmarin",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Smör",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Koka den halverade potatisen i saltat vatten i 10 minuter, häll av och låt den ånga av.",
          "Torka kycklingen torr med hushållspapper och krydda den ordentligt med salt och peppar.",
          "Hetta upp hälften av oljan i en stor stekpanna. Lägg i kycklingen med skinnsidan nedåt och stek i 8–10 minuter utan att flytta den, tills skinnet är djupt gyllenbrunt. Vänd och stek 6–8 minuter till, tills den är genomstekt. Lägg åt sidan.",
          "Häll resten av oljan och potatisen i pannan och stek i 10 minuter, vänd då och då, tills potatisen är krispig.",
          "Tillsätt smöret, krossad vitlök, rosmarin och citronsaft och ös smöret över potatisen. Lägg tillbaka kycklingen i 1 minut och servera med citronklyftor."
        ]
      },
      "uk": {
        "title": "Курка з лимоном і часником та хрусткою картоплею",
        "description": "Золотисті курячі стегна й хрустка картопля з однієї сковороди, з лимоном, часником і розмариновим маслом.",
        "ingredients": [
          {
            "key": "chickenthigh",
            "name": "Курячі стегна (зі шкіркою, без кістки)",
            "quantity": 400,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Молода картопля",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Часник",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Свіжий розмарин",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 25,
            "unit": "ml"
          },
          {
            "key": "butter",
            "name": "Вершкове масло",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Відваріть розрізану навпіл картоплю в підсоленій воді 10 хвилин, злийте воду й дайте їй обсохнути.",
          "Обсушіть курку паперовим рушником і добре посоліть і поперчіть.",
          "Розігрійте половину олії у великій сковороді. Викладіть курку шкіркою донизу й смажте 8–10 хвилин, не перевертаючи, до глибокого золотистого кольору. Переверніть і смажте ще 6–8 хвилин до готовності. Відкладіть.",
          "Додайте решту олії й картоплю та смажте 10 хвилин, перевертаючи, доки вона не стане хрусткою.",
          "Додайте масло, розчавлений часник, розмарин і лимонний сік, полийте картоплю маслом, поверніть курку на 1 хвилину й подавайте з часточками лимона."
        ]
      }
    },
    "rank_line_cook_safe": {
      "en": {
        "title": "Cauliflower Steaks with Lemon Garlic Potatoes",
        "description": "Thick cauliflower steaks seared golden, with crispy potatoes, lemon, garlic and rosemary.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Cauliflower",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Baby potatoes",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lemon",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Garlic",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Fresh rosemary",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Smoked paprika",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Boil the halved potatoes in salted water for 10 minutes, drain and let them steam dry.",
          "Cut the cauliflower through the stem into two thick steaks. Rub them with a little oil, the smoked paprika, salt and pepper.",
          "Heat a third of the oil in a large pan and sear the steaks for 5–6 minutes on each side, until golden and tender. Set aside.",
          "Add the rest of the oil and the potatoes and fry for 10 minutes, turning, until crisp.",
          "Add the crushed garlic, rosemary and lemon juice for the last minute, return the cauliflower and serve with lemon wedges."
        ]
      },
      "da": {
        "title": "Blomkålsbøffer med citron- og hvidløgskartofler",
        "description": "Tykke blomkålsbøffer stegt gyldne, med sprøde kartofler, citron, hvidløg og rosmarin.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Blomkål",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Små kartofler",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Hvidløg",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Frisk rosmarin",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Røget paprika",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kog de halverede kartofler i saltet vand i 10 minutter, hæld vandet fra, og lad dem dampe af.",
          "Skær blomkålen gennem stokken i to tykke bøffer. Gnid dem med lidt olie, røget paprika, salt og peber.",
          "Varm en tredjedel af olien op på en stor pande, og brun bøfferne i 5–6 minutter på hver side, til de er gyldne og møre. Sæt dem til side.",
          "Kom resten af olien og kartoflerne på panden, og steg dem i 10 minutter under vending, til de er sprøde.",
          "Tilsæt knust hvidløg, rosmarin og citronsaft det sidste minut, læg blomkålen tilbage på panden, og server med citronbåde."
        ]
      },
      "nl": {
        "title": "Bloemkoolsteaks met citroen-knoflookaardappeltjes",
        "description": "Dikke, goudbruin aangebraden bloemkoolsteaks met krokante aardappeltjes, citroen, knoflook en rozemarijn.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Bloemkool",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Krieltjes",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citroen",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoflook",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Verse rozemarijn",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Gerookt paprikapoeder",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kook de gehalveerde krieltjes 10 minuten in water met zout, giet ze af en laat ze uitdampen.",
          "Snijd de bloemkool door de stronk in twee dikke steaks. Wrijf ze in met een beetje olie, het gerookte paprikapoeder, zout en peper.",
          "Verhit een derde van de olie in een grote koekenpan en bak de steaks 5–6 minuten per kant, tot ze goudbruin en zacht zijn. Zet ze apart.",
          "Doe de rest van de olie en de krieltjes in de pan en bak ze al kerend 10 minuten, tot ze krokant zijn.",
          "Voeg in de laatste minuut de gekneusde knoflook, de rozemarijn en het citroensap toe, leg de bloemkool terug in de pan en serveer met partjes citroen."
        ]
      },
      "fi": {
        "title": "Kukkakaalipihvit ja sitruuna-valkosipuliperunat",
        "description": "Paksut kukkakaalipihvit paistettuina kullanruskeiksi rapeiden perunoiden, sitruunan, valkosipulin ja rosmariinin kera.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Kukkakaali",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Pikkuperunat",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Sitruuna",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Valkosipuli",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Tuore rosmariini",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Savupaprikajauhe",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Keitä halkaistuja perunoita suolatussa vedessä 10 minuuttia, valuta ja anna niiden höyrystyä kuiviksi.",
          "Leikkaa kukkakaali kannan läpi kahdeksi paksuksi pihviksi. Hiero niihin hieman öljyä, savupaprikajauhetta, suolaa ja pippuria.",
          "Kuumenna kolmannes öljystä isolla pannulla ja ruskista pihvejä 5–6 minuuttia kummaltakin puolelta, kunnes ne ovat kullanruskeita ja pehmeitä. Nosta sivuun.",
          "Lisää loput öljystä ja perunat ja paista 10 minuuttia välillä käännellen, kunnes ne ovat rapeita.",
          "Lisää murskattu valkosipuli, rosmariini ja sitruunamehu viimeisen minuutin ajaksi, palauta kukkakaali pannulle ja tarjoa sitruunalohkojen kanssa."
        ]
      },
      "fr": {
        "title": "Steaks de chou-fleur, pommes de terre au citron et à l’ail",
        "description": "D’épais steaks de chou-fleur saisis jusqu’à être bien dorés, servis avec des pommes de terre croustillantes, du citron, de l’ail et du romarin.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Chou-fleur",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Pommes de terre grenaille",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ail",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Romarin frais",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Paprika fumé",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Faites cuire les pommes de terre coupées en deux 10 minutes dans de l’eau salée, égouttez-les et laissez-les sécher à l’air libre.",
          "Taillez le chou-fleur en deux steaks épais en le coupant dans la hauteur, à travers le trognon. Frottez-les avec un peu d’huile, le paprika fumé, du sel et du poivre.",
          "Faites chauffer un tiers de l’huile dans une grande poêle et saisissez les steaks 5–6 minutes de chaque côté, jusqu’à ce qu’ils soient dorés et tendres. Réservez.",
          "Ajoutez le reste de l’huile et les pommes de terre et faites-les revenir 10 minutes en les retournant, jusqu’à ce qu’elles soient croustillantes.",
          "Ajoutez l’ail écrasé, le romarin et le jus de citron pendant la dernière minute, remettez le chou-fleur dans la poêle et servez avec des quartiers de citron."
        ]
      },
      "de": {
        "title": "Blumenkohlsteaks mit Zitronen-Knoblauch-Kartoffeln",
        "description": "Dicke, goldbraun angebratene Blumenkohlsteaks mit knusprigen Kartoffeln, Zitrone, Knoblauch und Rosmarin.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Blumenkohl",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Drillinge",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Zitrone",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoblauch",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Frischer Rosmarin",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Geräuchertes Paprikapulver",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Koche die halbierten Kartoffeln 10 Minuten in Salzwasser, gieße sie ab und lass sie ausdampfen.",
          "Schneide den Blumenkohl durch den Strunk in zwei dicke Steaks. Reibe sie mit etwas Öl, dem geräucherten Paprikapulver, Salz und Pfeffer ein.",
          "Erhitze ein Drittel des Öls in einer großen Pfanne und brate die Steaks pro Seite 5–6 Minuten, bis sie goldbraun und weich sind. Stelle sie beiseite.",
          "Gib das restliche Öl und die Kartoffeln in die Pfanne und brate sie unter Wenden 10 Minuten, bis sie knusprig sind.",
          "Gib in der letzten Minute angedrückten Knoblauch, Rosmarin und Zitronensaft dazu, lege den Blumenkohl zurück in die Pfanne und serviere alles mit Zitronenspalten."
        ]
      },
      "it": {
        "title": "Bistecche di cavolfiore con patate al limone e aglio",
        "description": "Spesse bistecche di cavolfiore rosolate fino a doratura, con patate croccanti, limone, aglio e rosmarino.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Cavolfiore",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Patate novelle",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limone",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Aglio",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Rosmarino fresco",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Paprica affumicata",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Lessa le patate tagliate a metà in acqua salata per 10 minuti, scolale e lascia che il vapore le asciughi.",
          "Taglia il cavolfiore attraverso il torsolo in due bistecche spesse. Massaggiale con un filo d’olio, la paprica affumicata, sale e pepe.",
          "Scalda un terzo dell’olio in una padella grande e rosola le bistecche per 5–6 minuti per lato, finché non sono dorate e tenere. Tienile da parte.",
          "Aggiungi il resto dell’olio e le patate e falle rosolare per 10 minuti, girandole, finché non diventano croccanti.",
          "Nell’ultimo minuto aggiungi l’aglio schiacciato, il rosmarino e il succo di limone, rimetti il cavolfiore in padella e servi con spicchi di limone."
        ]
      },
      "lt": {
        "title": "Žiedinio kopūsto kepsniai su citrininėmis česnakinėmis bulvėmis",
        "description": "Stori žiedinio kopūsto kepsniai, apkepti iki auksinės spalvos, su traškiomis bulvėmis, citrina, česnaku ir rozmarinu.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Žiedinis kopūstas",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Mažos bulvytės",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citrina",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Česnakas",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Šviežias rozmarinas",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Rūkyta paprika",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Perpjautas pusiau bulves virk pasūdytame vandenyje 10 minučių, nukošk ir palik, kad garuodamos apdžiūtų.",
          "Žiedinį kopūstą perpjauk per kotą į du storus kepsnius. Įtrink juos trupučiu aliejaus, rūkyta paprika, druska ir pipirais.",
          "Didelėje keptuvėje įkaitink trečdalį aliejaus ir kepk kepsnius po 5–6 minutes iš kiekvienos pusės, kol taps auksiniai ir minkšti. Atidėk.",
          "Įpilk likusį aliejų, sudėk bulves ir kepk 10 minučių, vis pavartant, kol taps traškios.",
          "Paskutinę minutę sudėk sutraiškytą česnaką, rozmariną ir citrinos sultis, grąžink žiedinį kopūstą ir patiek su citrinos skiltelėmis."
        ]
      },
      "pl": {
        "title": "Steki z kalafiora z ziemniakami z cytryną i czosnkiem",
        "description": "Grube steki z kalafiora zrumienione na złoto, z chrupiącymi ziemniakami, cytryną, czosnkiem i rozmarynem.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Kalafior",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Małe ziemniaki",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Cytryna",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Czosnek",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Świeży rozmaryn",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Papryka wędzona",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Przekrojone na pół ziemniaki gotować w osolonej wodzie 10 minut, odcedzić i odstawić, aby odparowały.",
          "Kalafiora przekroić przez głąb na dwa grube steki. Natrzeć je odrobiną oliwy, papryką wędzoną, solą i pieprzem.",
          "Na dużej patelni rozgrzać jedną trzecią oliwy i smażyć steki po 5–6 minut z każdej strony, aż będą złociste i miękkie. Odłożyć na bok.",
          "Wlać resztę oliwy, dodać ziemniaki i smażyć 10 minut, obracając, aż będą chrupiące.",
          "Na ostatnią minutę dodać zgnieciony czosnek, rozmaryn i sok z cytryny, włożyć z powrotem kalafiora i podawać z cząstkami cytryny."
        ]
      },
      "pt": {
        "title": "Bifes de couve-flor com batatas ao limão e alho",
        "description": "Bifes grossos de couve-flor bem dourados, com batatas estaladiças, limão, alho e alecrim.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Couve-flor",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Batatinhas",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limão",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Alho",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Alecrim fresco",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Pimentão-doce fumado",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Coza as batatas cortadas ao meio em água temperada com sal durante 10 minutos, escorra-as e deixe evaporar a água.",
          "Corte a couve-flor ao comprido, através do talo, em dois bifes grossos. Esfregue-os com um pouco de azeite, o pimentão-doce fumado, sal e pimenta.",
          "Aqueça um terço do azeite numa frigideira grande e aloure os bifes durante 5–6 minutos de cada lado, até ficarem dourados e macios. Reserve.",
          "Junte o resto do azeite e as batatas e frite durante 10 minutos, virando-as, até ficarem estaladiças.",
          "No último minuto, junte o alho esmagado, o alecrim e o sumo de limão, volte a colocar a couve-flor na frigideira e sirva com gomos de limão."
        ]
      },
      "ro": {
        "title": "Felii groase de conopidă și cartofi cu lămâie și usturoi",
        "description": "Felii groase de conopidă, rumenite până devin aurii, cu cartofi crocanți, lămâie, usturoi și rozmarin.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Conopidă",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Cartofi noi",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lămâie",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Usturoi",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Rozmarin proaspăt",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Boia afumată",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Fierbe cartofii tăiați în jumătăți în apă cu sare 10 minute, scurge-i și lasă-i să se zvânte în aburul lor.",
          "Taie conopida prin cotor în două felii groase. Unge-le cu puțin ulei și presară-le cu boia afumată, sare și piper.",
          "Încălzește o treime din ulei într-o tigaie mare și rumenește feliile 5–6 minute pe fiecare parte, până devin aurii și fragede. Pune-le deoparte.",
          "Adaugă restul uleiului și cartofii și prăjește-i 10 minute, întorcându-i, până devin crocanți.",
          "În ultimul minut adaugă usturoiul strivit, rozmarinul și sucul de lămâie, pune conopida înapoi în tigaie și servește cu felii de lămâie."
        ]
      },
      "ru": {
        "title": "Стейки из цветной капусты с лимонно-чесночным картофелем",
        "description": "Толстые стейки из цветной капусты, обжаренные до золотистого цвета, с хрустящим картофелем, лимоном, чесноком и розмарином.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Цветная капуста",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Небольшие картофелины",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Чеснок",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Свежий розмарин",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Копчёная паприка",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Отварите разрезанный пополам картофель в подсоленной воде 10 минут, слейте воду и дайте ему обсохнуть.",
          "Разрежьте цветную капусту через кочерыжку на два толстых стейка. Натрите их небольшим количеством масла, копчёной паприкой, солью и перцем.",
          "Разогрейте треть масла в большой сковороде и обжарьте стейки по 5–6 минут с каждой стороны, пока они не станут золотистыми и мягкими. Отложите.",
          "Добавьте оставшееся масло и картофель и жарьте 10 минут, переворачивая, пока он не станет хрустящим.",
          "За минуту до конца добавьте раздавленный чеснок, розмарин и лимонный сок, верните капусту и подавайте с дольками лимона."
        ]
      },
      "es": {
        "title": "Filetes de coliflor con patatas al limón y ajo",
        "description": "Filetes gruesos de coliflor bien dorados, con patatas crujientes, limón, ajo y romero.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Coliflor",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Patatas pequeñas",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limón",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ajo",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Romero fresco",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Pimentón ahumado",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Cuece las patatas cortadas por la mitad en agua con sal durante 10 minutos, escúrrelas y deja que se sequen con su propio vapor.",
          "Corta la coliflor a lo largo, atravesando el tronco, en dos filetes gruesos. Úntalos con un poco de aceite, el pimentón ahumado, sal y pimienta.",
          "Calienta un tercio del aceite en una sartén grande y marca los filetes durante 5–6 minutos por cada lado, hasta que estén dorados y tiernos. Resérvalos.",
          "Añade el resto del aceite y las patatas y fríelas durante 10 minutos, dándoles la vuelta, hasta que estén crujientes.",
          "En el último minuto, añade el ajo machacado, el romero y el zumo de limón, vuelve a poner la coliflor en la sartén y sirve con gajos de limón."
        ]
      },
      "sv": {
        "title": "Blomkålsstekar med citron- och vitlökspotatis",
        "description": "Tjocka blomkålsstekar som stekts gyllene, med krispig potatis, citron, vitlök och rosmarin.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Blomkål",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Småpotatis",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Vitlök",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Färsk rosmarin",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Rökt paprikapulver",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Koka den halverade potatisen i saltat vatten i 10 minuter, häll av och låt den ånga av.",
          "Skär blomkålen genom stjälken till två tjocka skivor. Gnid in dem med lite olja, rökt paprikapulver, salt och peppar.",
          "Hetta upp en tredjedel av oljan i en stor stekpanna och bryn blomkålsstekarna i 5–6 minuter per sida, tills de är gyllene och mjuka. Lägg åt sidan.",
          "Häll i resten av oljan och potatisen och stek i 10 minuter, vänd då och då, tills potatisen är krispig.",
          "Tillsätt krossad vitlök, rosmarin och citronsaft den sista minuten, lägg tillbaka blomkålen och servera med citronklyftor."
        ]
      },
      "uk": {
        "title": "Стейки з цвітної капусти з лимонно-часниковою картоплею",
        "description": "Товсті стейки з цвітної капусти, обсмажені до золотистості, з хрусткою картоплею, лимоном, часником і розмарином.",
        "ingredients": [
          {
            "key": "cauliflower",
            "name": "Цвітна капуста",
            "quantity": 600,
            "unit": "g"
          },
          {
            "key": "babypotatoes",
            "name": "Молода картопля",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 100,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Часник",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "rosemary",
            "name": "Свіжий розмарин",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "paprika",
            "name": "Копчена паприка",
            "quantity": 3,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 40,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Відваріть розрізану навпіл картоплю в підсоленій воді 10 хвилин, злийте воду й дайте їй обсохнути.",
          "Розріжте цвітну капусту крізь качан на два товсті стейки. Натріть їх невеликою кількістю олії, копченою паприкою, сіллю й перцем.",
          "Розігрійте третину олії у великій сковороді й обсмажте стейки по 5–6 хвилин з кожного боку до золотистості й м'якості. Відкладіть.",
          "Додайте решту олії й картоплю та смажте 10 хвилин, перевертаючи, доки вона не стане хрусткою.",
          "За хвилину до кінця додайте розчавлений часник, розмарин і лимонний сік, поверніть капусту й подавайте з часточками лимона."
        ]
      }
    },
    "rank_sous_chef": {
      "en": {
        "title": "Mushroom Risotto with Parmesan",
        "description": "Creamy risotto built ladle by ladle, with golden mushrooms and parmesan.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arborio rice",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Mushrooms",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Onion",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Garlic",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Vegetable stock",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Dry white wine",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmesan",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Butter",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Fresh parsley",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Keep the stock hot in a small pan over low heat.",
          "Fry the sliced mushrooms in the olive oil over high heat until golden, season and set aside.",
          "In the same pan, soften the chopped onion in half the butter for 4 minutes, add the garlic and the rice and stir for 1 minute until the grains look glassy.",
          "Pour in the wine and stir until it is absorbed. Add the hot stock one ladle at a time, stirring, and wait until each ladle is almost absorbed before the next. This takes 18–20 minutes.",
          "When the rice is creamy but still has a little bite, stir in the mushrooms, the rest of the butter and the grated parmesan. Rest for 1 minute, then serve with parsley and black pepper."
        ]
      },
      "da": {
        "title": "Svamperisotto med parmesan",
        "description": "Cremet risotto, der bygges op en øse ad gangen, med gyldne svampe og parmesan.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottoris (arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignoner",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Løg",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Hvidløg",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Grøntsagsbouillon",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Tør hvidvin",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmesan",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Smør",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Frisk persille",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Hold bouillonen varm i en lille gryde ved lav varme.",
          "Steg de skivede svampe i olivenolien ved høj varme, til de er gyldne, krydr dem, og sæt dem til side.",
          "Svits det hakkede løg i halvdelen af smørret på samme pande i 4 minutter, til det er blødt. Tilsæt hvidløg og ris, og rør i 1 minut, til kornene ser glasagtige ud.",
          "Hæld vinen i, og rør, til den er suget op. Tilsæt den varme bouillon én øse ad gangen under omrøring, og vent, til hver øse næsten er suget op, før du tilsætter den næste. Det tager 18–20 minutter.",
          "Rør svampene, resten af smørret og den revne parmesan i, når risene er cremede, men stadig har lidt bid. Lad risottoen hvile i 1 minut, og server med persille og sort peber."
        ]
      },
      "nl": {
        "title": "Champignonrisotto met Parmezaanse kaas",
        "description": "Romige risotto, scheplepel voor scheplepel opgebouwd, met goudbruine champignons en Parmezaanse kaas.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottorijst (arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignons",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Ui",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoflook",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Groentebouillon",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Droge witte wijn",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmezaanse kaas",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Boter",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Verse peterselie",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Houd de bouillon heet in een steelpannetje op laag vuur.",
          "Bak de gesneden champignons op hoog vuur goudbruin in de olijfolie, breng ze op smaak en zet apart.",
          "Fruit in dezelfde pan de gesnipperde ui 4 minuten zacht in de helft van de boter, voeg de knoflook en de rijst toe en roer 1 minuut, tot de korrels glazig zijn.",
          "Schenk de wijn erbij en roer tot die is opgenomen. Voeg de hete bouillon al roerend scheplepel voor scheplepel toe en wacht telkens tot de vorige bijna is opgenomen voordat je de volgende toevoegt. Dit duurt 18–20 minuten.",
          "Als de rijst romig maar nog net beetgaar is, roer je de champignons, de rest van de boter en de geraspte Parmezaanse kaas erdoor. Laat 1 minuut rusten en serveer met peterselie en zwarte peper."
        ]
      },
      "fi": {
        "title": "Sienirisotto parmesaanin kera",
        "description": "Kermainen risotto, joka valmistuu kauhallinen kerrallaan, kullanruskeiden sienten ja parmesaanin kera.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottoriisi (arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Herkkusienet",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Sipuli",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Valkosipuli",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Kasvisliemi",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Kuiva valkoviini",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmesaani",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Voi",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Tuore persilja",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Pidä liemi kuumana pienessä kattilassa miedolla lämmöllä.",
          "Paista viipaloidut sienet oliiviöljyssä kovalla lämmöllä kullanruskeiksi, mausta ja nosta sivuun.",
          "Kuullota hienonnettua sipulia samalla pannulla puolessa voista 4 minuuttia. Lisää valkosipuli ja riisi ja sekoittele 1 minuutti, kunnes jyvät näyttävät lasimaisilta.",
          "Kaada joukkoon viini ja sekoita, kunnes se imeytyy. Lisää kuumaa lientä kauhallinen kerrallaan sekoittaen ja odota, että kukin kauhallinen on lähes imeytynyt, ennen kuin lisäät seuraavan. Tähän menee 18–20 minuuttia.",
          "Kun riisi on kermaista mutta vielä hieman napakkaa, sekoita joukkoon sienet, loput voista ja raastettu parmesaani. Anna levätä 1 minuutti ja tarjoa persiljan ja mustapippurin kera."
        ]
      },
      "fr": {
        "title": "Risotto aux champignons et au parmesan",
        "description": "Un risotto crémeux monté louche après louche, avec des champignons dorés et du parmesan.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Riz arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignons",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Oignon",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ail",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Bouillon de légumes",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Vin blanc sec",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmesan",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Beurre",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Persil frais",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Maintenez le bouillon chaud dans une petite casserole à feu doux.",
          "Dans une sauteuse, faites dorer les champignons émincés dans l’huile d’olive à feu vif, assaisonnez-les et réservez.",
          "Dans la même sauteuse, faites suer l’oignon haché dans la moitié du beurre 4 minutes, ajoutez l’ail et le riz et remuez 1 minute, jusqu’à ce que les grains deviennent nacrés.",
          "Versez le vin et remuez jusqu’à ce qu’il soit absorbé. Ajoutez le bouillon chaud louche par louche, en remuant, et attendez que chaque louche soit presque absorbée avant d’ajouter la suivante. Comptez 18–20 minutes.",
          "Lorsque le riz est crémeux mais encore légèrement al dente, incorporez les champignons, le reste du beurre et le parmesan râpé. Laissez reposer 1 minute, puis servez avec le persil et du poivre noir."
        ]
      },
      "de": {
        "title": "Pilzrisotto mit Parmesan",
        "description": "Cremiges Risotto, Kelle für Kelle gegart, mit goldbraunen Pilzen und Parmesan.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottoreis (Arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignons",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Zwiebel",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoblauch",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Gemüsebrühe",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Trockener Weißwein",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmesan",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Butter",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Frische Petersilie",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Halte die Brühe in einem kleinen Topf bei schwacher Hitze heiß.",
          "Brate die in Scheiben geschnittenen Pilze im Olivenöl bei starker Hitze goldbraun, würze sie und stelle sie beiseite.",
          "Dünste in derselben Pfanne die gehackte Zwiebel 4 Minuten in der Hälfte der Butter an, gib Knoblauch und Reis dazu und rühre 1 Minute, bis die Körner glasig sind.",
          "Gieße den Wein an und rühre, bis er aufgesogen ist. Gib die heiße Brühe kellenweise unter Rühren dazu und warte jeweils, bis sie fast aufgesogen ist, bevor du die nächste Kelle nachgießt. Das dauert 18–20 Minuten.",
          "Wenn der Reis cremig ist, aber noch etwas Biss hat, rühre die Pilze, die restliche Butter und den geriebenen Parmesan unter. Lass das Risotto 1 Minute ruhen und serviere es mit Petersilie und schwarzem Pfeffer."
        ]
      },
      "it": {
        "title": "Risotto ai funghi con parmigiano",
        "description": "Un risotto cremoso preparato un mestolo alla volta, con funghi dorati e parmigiano.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Riso Arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Funghi",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cipolla",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Aglio",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Brodo vegetale",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Vino bianco secco",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmigiano",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Burro",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Prezzemolo fresco",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Tieni il brodo caldo in un pentolino a fuoco basso.",
          "Rosola i funghi affettati nell’olio d’oliva a fuoco vivo finché non sono dorati, regola di sale e pepe e tienili da parte.",
          "Nella stessa padella fai appassire la cipolla tritata in metà del burro per 4 minuti, aggiungi l’aglio e il riso e tosta per 1 minuto, mescolando, finché i chicchi non diventano traslucidi.",
          "Sfuma con il vino e mescola finché non è assorbito. Aggiungi il brodo caldo un mestolo alla volta, mescolando, e aspetta che ogni mestolo sia quasi del tutto assorbito prima di versare il successivo. Ci vorranno 18–20 minuti.",
          "Quando il riso è cremoso ma ancora al dente, unisci i funghi e manteca con il resto del burro e il parmigiano grattugiato. Lascia riposare per 1 minuto, poi servi con prezzemolo e pepe nero."
        ]
      },
      "lt": {
        "title": "Grybų rizotas su parmezanu",
        "description": "Kreminis rizotas, virtas pilant sultinį samtis po samčio, su auksiniais grybais ir parmezanu.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arborio ryžiai",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Pievagrybiai",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Svogūnas",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Česnakas",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Daržovių sultinys",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Sausas baltasis vynas",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmezanas",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Sviestas",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Šviežios petražolės",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Sultinį laikyk karštą nedideliame puode ant silpnos ugnies.",
          "Supjaustytus grybus kepk alyvuogių aliejuje ant stiprios ugnies, kol taps auksiniai, pagardink ir atidėk.",
          "Toje pačioje keptuvėje ant pusės sviesto 4 minutes pakepink smulkintą svogūną, kol suminkštės, sudėk česnaką ir ryžius ir maišyk 1 minutę, kol grūdai taps stikliški.",
          "Įpilk vyno ir maišyk, kol susigers. Karštą sultinį pilk po vieną samtį, vis pamaišant, ir kiekvieną kartą palauk, kol beveik susigers, prieš įpilant kitą. Tai užtruks 18–20 minučių.",
          "Kai ryžiai taps kreminiai, bet dar šiek tiek tvirti, įmaišyk grybus, likusį sviestą ir tarkuotą parmezaną. Palik 1 minutę pastovėti, tada patiek su petražolėmis ir juodaisiais pipirais."
        ]
      },
      "pl": {
        "title": "Risotto z grzybami i parmezanem",
        "description": "Kremowe risotto gotowane chochla po chochli, ze złocistymi grzybami i parmezanem.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Ryż arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Pieczarki",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cebula",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Czosnek",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Bulion warzywny",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Wytrawne białe wino",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmezan",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Masło",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Świeża natka pietruszki",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Bulion utrzymywać w małym garnku na małym ogniu, aby był gorący.",
          "Pokrojone grzyby smażyć na oliwie na dużym ogniu, aż się zezłocą, doprawić i odłożyć na bok.",
          "Na tej samej patelni podsmażać posiekaną cebulę na połowie masła przez 4 minuty, aż zmięknie, dodać czosnek i ryż i mieszać przez 1 minutę, aż ziarna się zeszklą.",
          "Wlać wino i mieszać, aż się wchłonie. Dolewać gorący bulion po jednej chochli, mieszając, i czekać, aż każda porcja prawie się wchłonie, przed dodaniem kolejnej. Zajmie to 18–20 minut.",
          "Gdy ryż będzie kremowy, ale nadal lekko al dente, wmieszać grzyby, resztę masła i starty parmezan. Odstawić na 1 minutę, a następnie podawać z natką pietruszki i czarnym pieprzem."
        ]
      },
      "pt": {
        "title": "Risotto de cogumelos com parmesão",
        "description": "Um risotto cremoso feito concha a concha, com cogumelos dourados e parmesão.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arroz arbório",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Cogumelos",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cebola",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Alho",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Caldo de legumes",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Vinho branco seco",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Queijo parmesão",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Manteiga",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Salsa fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Mantenha o caldo quente num tacho pequeno em lume brando.",
          "Salteie os cogumelos laminados no azeite, num tacho largo em lume forte, até ficarem dourados, tempere e reserve.",
          "No mesmo tacho, deixe amolecer a cebola picada em metade da manteiga durante 4 minutos, junte o alho e o arroz e mexa durante 1 minuto, até os grãos ficarem translúcidos.",
          "Deite o vinho e mexa até ser absorvido. Junte o caldo quente uma concha de cada vez, mexendo, e espere que cada concha esteja quase absorvida antes de juntar a seguinte. Isto demora 18–20 minutos.",
          "Quando o arroz estiver cremoso mas ainda ligeiramente al dente, envolva os cogumelos, o resto da manteiga e o parmesão ralado. Deixe repousar 1 minuto e sirva com salsa e pimenta-preta."
        ]
      },
      "ro": {
        "title": "Risotto cu ciuperci și parmezan",
        "description": "Un risotto cremos făcut polonic cu polonic, cu ciuperci aurii și parmezan.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Orez arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Ciuperci",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Ceapă",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Usturoi",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Supă de legume",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Vin alb sec",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmezan",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Unt",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Pătrunjel proaspăt",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Ține supa fierbinte într-o crăticioară la foc mic.",
          "Prăjește ciupercile feliate în uleiul de măsline la foc mare până se rumenesc, condimentează-le și pune-le deoparte.",
          "În aceeași tigaie, călește ceapa tocată în jumătate din unt 4 minute, adaugă usturoiul și orezul și amestecă 1 minut, până când boabele devin sticloase.",
          "Toarnă vinul și amestecă până se absoarbe. Adaugă supa fierbinte câte un polonic, amestecând, și așteaptă până ce fiecare polonic e aproape absorbit înainte de următorul. Durează 18–20 de minute.",
          "Când orezul e cremos, dar încă puțin al dente, încorporează ciupercile, restul untului și parmezanul ras. Lasă-l să stea 1 minut, apoi servește cu pătrunjel și piper negru."
        ]
      },
      "ru": {
        "title": "Грибное ризотто с пармезаном",
        "description": "Кремовое ризотто, приготовленное половник за половником, с золотистыми грибами и пармезаном.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Рис арборио",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Шампиньоны",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Лук",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Чеснок",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Овощной бульон",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Сухое белое вино",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Пармезан",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Сливочное масло",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Свежая петрушка",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Держите бульон горячим в небольшой кастрюле на слабом огне.",
          "Обжарьте нарезанные грибы на оливковом масле на сильном огне до золотистого цвета, приправьте и отложите.",
          "В той же сковороде обжаривайте нарезанный лук на половине сливочного масла 4 минуты до мягкости, добавьте чеснок и рис и помешивайте 1 минуту, пока края зёрен не станут прозрачными.",
          "Влейте вино и помешивайте, пока оно не впитается. Добавляйте горячий бульон по одному половнику, помешивая, и ждите, пока каждая порция почти впитается, прежде чем добавить следующую. Это займёт 18–20 минут.",
          "Когда рис станет кремовым, но ещё немного упругим, вмешайте грибы, оставшееся сливочное масло и тёртый пармезан. Дайте постоять 1 минуту, затем подавайте с петрушкой и чёрным перцем."
        ]
      },
      "es": {
        "title": "Risotto de champiñones con parmesano",
        "description": "Un risotto cremoso hecho cucharón a cucharón, con champiñones dorados y parmesano.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arroz arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champiñones",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cebolla",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ajo",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Caldo de verduras",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Vino blanco seco",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Queso parmesano",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Mantequilla",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Perejil fresco",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Mantén el caldo caliente en un cazo pequeño a fuego bajo.",
          "Saltea los champiñones laminados en el aceite de oliva a fuego fuerte hasta que se doren, salpimiéntalos y resérvalos.",
          "En la misma sartén, pocha la cebolla picada en la mitad de la mantequilla durante 4 minutos, añade el ajo y el arroz y remueve durante 1 minuto, hasta que el grano esté nacarado.",
          "Vierte el vino y remueve hasta que se absorba. Añade el caldo caliente cucharón a cucharón, sin dejar de remover, y espera a que cada uno se haya absorbido casi por completo antes de añadir el siguiente. Tardará 18–20 minutos.",
          "Cuando el arroz esté cremoso pero aún al dente, incorpora los champiñones, el resto de la mantequilla y el parmesano rallado. Deja reposar 1 minuto y sirve con perejil y pimienta negra."
        ]
      },
      "sv": {
        "title": "Svamprisotto med parmesan",
        "description": "Krämig risotto som byggs upp slev för slev, med gyllene svamp och parmesan.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arborioris",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champinjoner",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Lök",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Vitlök",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Grönsaksbuljong",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Torrt vitt vin",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Parmesan",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Smör",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Färsk persilja",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Håll buljongen varm i en liten kastrull på låg värme.",
          "Stek den skivade svampen i olivoljan på hög värme tills den är gyllene, krydda och lägg åt sidan.",
          "Fräs den hackade löken i hälften av smöret i samma panna i 4 minuter tills den mjuknat. Tillsätt vitlöken och riset och rör i 1 minut tills riskornen ser glasartade ut.",
          "Häll i vinet och rör tills det har sugits upp. Tillsätt den varma buljongen en slev i taget under omrörning och vänta tills varje slev nästan har sugits upp innan du häller i nästa. Det tar 18–20 minuter.",
          "När riset är krämigt men fortfarande har lite tuggmotstånd, rör ner svampen, resten av smöret och den rivna parmesanen. Låt vila i 1 minut och servera med persilja och svartpeppar."
        ]
      },
      "uk": {
        "title": "Грибне різото з пармезаном",
        "description": "Кремове різото, зібране черпак за черпаком, із золотистими грибами й пармезаном.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Рис арборіо",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Гриби",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Цибуля",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Часник",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Овочевий бульйон",
            "quantity": 900,
            "unit": "ml"
          },
          {
            "key": "dry_white_wine",
            "name": "Сухе біле вино",
            "quantity": 100,
            "unit": "ml"
          },
          {
            "key": "parmesan",
            "name": "Пармезан",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Вершкове масло",
            "quantity": 25,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Свіжа петрушка",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Тримайте бульйон гарячим у невеликій каструлі на слабкому вогні.",
          "Обсмажте нарізані гриби на оливковій олії на сильному вогні до золотистості, посоліть і відкладіть.",
          "У тій самій сковороді розм'якшіть нарізану цибулю на половині масла 4 хвилини, додайте часник і рис та помішуйте 1 хвилину, доки зерна не стануть прозорими по краях.",
          "Влийте вино й помішуйте, доки воно не вбереться. Додавайте гарячий бульйон по одному черпаку, помішуючи, і чекайте, доки кожен майже вбереться, перш ніж додати наступний. Це займе 18–20 хвилин.",
          "Коли рис стане кремовим, але ще трохи пружним, вмішайте гриби, решту масла й тертий пармезан. Дайте постояти 1 хвилину й подавайте з петрушкою та чорним перцем."
        ]
      }
    },
    "rank_sous_chef_safe": {
      "en": {
        "title": "Creamy Mushroom Risotto with Lemon",
        "description": "A dairy-free risotto made creamy by patient stirring, with golden mushrooms, lemon and herbs.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arborio rice",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Mushrooms",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Onion",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Garlic",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Vegetable stock",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Nutritional yeast flakes",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lemon",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Fresh parsley",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Keep the stock hot in a small pan over low heat.",
          "Fry the sliced mushrooms in a third of the oil over high heat until golden, season and set aside.",
          "In the same pan, soften the chopped onion in another third of the oil for 4 minutes, add the garlic and the rice and stir for 1 minute until the grains look glassy.",
          "Add the hot stock one ladle at a time, stirring, and wait until each ladle is almost absorbed before the next. This takes 18–20 minutes.",
          "When the rice is creamy but still has a little bite, stir in the mushrooms, the nutritional yeast, the lemon zest and a squeeze of juice and the last of the oil. Rest for 1 minute, then serve with parsley."
        ]
      },
      "da": {
        "title": "Cremet svamperisotto med citron",
        "description": "En mælkefri risotto, der bliver cremet af tålmodig omrøring, med gyldne svampe, citron og krydderurter.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottoris (arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignoner",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Løg",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Hvidløg",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Grøntsagsbouillon",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Gærflager",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Frisk persille",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Hold bouillonen varm i en lille gryde ved lav varme.",
          "Steg de skivede svampe i en tredjedel af olien ved høj varme, til de er gyldne, krydr dem, og sæt dem til side.",
          "Svits det hakkede løg i endnu en tredjedel af olien på samme pande i 4 minutter, til det er blødt. Tilsæt hvidløg og ris, og rør i 1 minut, til kornene ser glasagtige ud.",
          "Tilsæt den varme bouillon én øse ad gangen under omrøring, og vent, til hver øse næsten er suget op, før du tilsætter den næste. Det tager 18–20 minutter.",
          "Rør svampene, gærflagerne, revet citronskal, et skvæt citronsaft og resten af olien i, når risene er cremede, men stadig har lidt bid. Lad risottoen hvile i 1 minut, og server med persille."
        ]
      },
      "nl": {
        "title": "Romige champignonrisotto met citroen",
        "description": "Een risotto zonder zuivel die romig wordt door geduldig roeren, met goudbruine champignons, citroen en kruiden.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottorijst (arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignons",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Ui",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoflook",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Groentebouillon",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Edelgistvlokken",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citroen",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Verse peterselie",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Houd de bouillon heet in een steelpannetje op laag vuur.",
          "Bak de gesneden champignons op hoog vuur goudbruin in een derde van de olie, breng ze op smaak en zet apart.",
          "Fruit in dezelfde pan de gesnipperde ui 4 minuten zacht in nog een derde van de olie, voeg de knoflook en de rijst toe en roer 1 minuut, tot de korrels glazig zijn.",
          "Voeg de hete bouillon al roerend scheplepel voor scheplepel toe en wacht telkens tot de vorige bijna is opgenomen voordat je de volgende toevoegt. Dit duurt 18–20 minuten.",
          "Als de rijst romig maar nog net beetgaar is, roer je de champignons, de edelgistvlokken, de citroenrasp, een scheutje citroensap en de laatste olie erdoor. Laat 1 minuut rusten en serveer met peterselie."
        ]
      },
      "fi": {
        "title": "Kermainen sienirisotto sitruunan kera",
        "description": "Maidoton risotto, joka saa kermaisuutensa kärsivällisestä sekoittamisesta, kullanruskeiden sienten, sitruunan ja yrttien kera.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottoriisi (arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Herkkusienet",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Sipuli",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Valkosipuli",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Kasvisliemi",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Ravintohiivahiutaleet",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Sitruuna",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Tuore persilja",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Pidä liemi kuumana pienessä kattilassa miedolla lämmöllä.",
          "Paista viipaloidut sienet kolmanneksessa öljystä kovalla lämmöllä kullanruskeiksi, mausta ja nosta sivuun.",
          "Kuullota hienonnettua sipulia samalla pannulla toisessa kolmanneksessa öljystä 4 minuuttia. Lisää valkosipuli ja riisi ja sekoittele 1 minuutti, kunnes jyvät näyttävät lasimaisilta.",
          "Lisää kuumaa lientä kauhallinen kerrallaan sekoittaen ja odota, että kukin kauhallinen on lähes imeytynyt, ennen kuin lisäät seuraavan. Tähän menee 18–20 minuuttia.",
          "Kun riisi on kermaista mutta vielä hieman napakkaa, sekoita joukkoon sienet, ravintohiivahiutaleet, sitruunankuoriraaste, tilkka sitruunamehua ja loput öljystä. Anna levätä 1 minuutti ja tarjoa persiljan kera."
        ]
      },
      "fr": {
        "title": "Risotto crémeux aux champignons et au citron",
        "description": "Un risotto sans produits laitiers, rendu crémeux en remuant patiemment, avec des champignons dorés, du citron et des herbes.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Riz arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignons",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Oignon",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ail",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Bouillon de légumes",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Levure nutritionnelle en paillettes",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Persil frais",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Maintenez le bouillon chaud dans une petite casserole à feu doux.",
          "Dans une sauteuse, faites dorer les champignons émincés dans un tiers de l’huile à feu vif, assaisonnez-les et réservez.",
          "Dans la même sauteuse, faites suer l’oignon haché dans un autre tiers de l’huile 4 minutes, ajoutez l’ail et le riz et remuez 1 minute, jusqu’à ce que les grains deviennent nacrés.",
          "Ajoutez le bouillon chaud louche par louche, en remuant, et attendez que chaque louche soit presque absorbée avant d’ajouter la suivante. Comptez 18–20 minutes.",
          "Lorsque le riz est crémeux mais encore légèrement al dente, incorporez les champignons, la levure nutritionnelle, le zeste de citron, un filet de jus et le reste de l’huile. Laissez reposer 1 minute, puis servez avec le persil."
        ]
      },
      "de": {
        "title": "Cremiges Pilzrisotto mit Zitrone",
        "description": "Ein Risotto ohne Milchprodukte, das durch geduldiges Rühren cremig wird, mit goldbraunen Pilzen, Zitrone und Kräutern.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Risottoreis (Arborio)",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champignons",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Zwiebel",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoblauch",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Gemüsebrühe",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Hefeflocken",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Zitrone",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Frische Petersilie",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Halte die Brühe in einem kleinen Topf bei schwacher Hitze heiß.",
          "Brate die in Scheiben geschnittenen Pilze in einem Drittel des Öls bei starker Hitze goldbraun, würze sie und stelle sie beiseite.",
          "Dünste in derselben Pfanne die gehackte Zwiebel 4 Minuten in einem weiteren Drittel des Öls an, gib Knoblauch und Reis dazu und rühre 1 Minute, bis die Körner glasig sind.",
          "Gib die heiße Brühe kellenweise unter Rühren dazu und warte jeweils, bis sie fast aufgesogen ist, bevor du die nächste Kelle nachgießt. Das dauert 18–20 Minuten.",
          "Wenn der Reis cremig ist, aber noch etwas Biss hat, rühre die Pilze, die Hefeflocken, den Zitronenabrieb, einen Spritzer Zitronensaft und das restliche Öl unter. Lass das Risotto 1 Minute ruhen und serviere es mit Petersilie."
        ]
      },
      "it": {
        "title": "Risotto cremoso ai funghi e limone",
        "description": "Un risotto senza latticini reso cremoso da una mescolatura paziente, con funghi dorati, limone ed erbe aromatiche.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Riso Arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Funghi",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cipolla",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Aglio",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Brodo vegetale",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Lievito alimentare in scaglie",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limone",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Prezzemolo fresco",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Tieni il brodo caldo in un pentolino a fuoco basso.",
          "Rosola i funghi affettati in un terzo dell’olio a fuoco vivo finché non sono dorati, regola di sale e pepe e tienili da parte.",
          "Nella stessa padella fai appassire la cipolla tritata in un altro terzo dell’olio per 4 minuti, aggiungi l’aglio e il riso e tosta per 1 minuto, mescolando, finché i chicchi non diventano traslucidi.",
          "Aggiungi il brodo caldo un mestolo alla volta, mescolando, e aspetta che ogni mestolo sia quasi del tutto assorbito prima di versare il successivo. Ci vorranno 18–20 minuti.",
          "Quando il riso è cremoso ma ancora al dente, unisci i funghi, il lievito alimentare, la scorza grattugiata del limone, una spruzzata di succo e l’olio rimasto. Lascia riposare per 1 minuto, poi servi con il prezzemolo."
        ]
      },
      "lt": {
        "title": "Kreminis grybų rizotas su citrina",
        "description": "Rizotas be pieno produktų, kreminis dėl kantraus maišymo, su auksiniais grybais, citrina ir žolelėmis.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arborio ryžiai",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Pievagrybiai",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Svogūnas",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Česnakas",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Daržovių sultinys",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Maistinių mielių dribsniai",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citrina",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Šviežios petražolės",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Sultinį laikyk karštą nedideliame puode ant silpnos ugnies.",
          "Supjaustytus grybus kepk trečdalyje aliejaus ant stiprios ugnies, kol taps auksiniai, pagardink ir atidėk.",
          "Toje pačioje keptuvėje dar trečdalyje aliejaus 4 minutes pakepink smulkintą svogūną, kol suminkštės, sudėk česnaką ir ryžius ir maišyk 1 minutę, kol grūdai taps stikliški.",
          "Karštą sultinį pilk po vieną samtį, vis pamaišant, ir kiekvieną kartą palauk, kol beveik susigers, prieš įpilant kitą. Tai užtruks 18–20 minučių.",
          "Kai ryžiai taps kreminiai, bet dar šiek tiek tvirti, įmaišyk grybus, maistines mieles, tarkuotą citrinos žievelę, šlakelį sulčių ir likusį aliejų. Palik 1 minutę pastovėti, tada patiek su petražolėmis."
        ]
      },
      "pl": {
        "title": "Kremowe risotto z grzybami i cytryną",
        "description": "Risotto bez nabiału, kremowe dzięki cierpliwemu mieszaniu, ze złocistymi grzybami, cytryną i ziołami.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Ryż arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Pieczarki",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cebula",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Czosnek",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Bulion warzywny",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Płatki drożdżowe nieaktywne",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Cytryna",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Świeża natka pietruszki",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Bulion utrzymywać w małym garnku na małym ogniu, aby był gorący.",
          "Pokrojone grzyby smażyć na jednej trzeciej oliwy na dużym ogniu, aż się zezłocą, doprawić i odłożyć na bok.",
          "Na tej samej patelni podsmażać posiekaną cebulę na kolejnej jednej trzeciej oliwy przez 4 minuty, aż zmięknie, dodać czosnek i ryż i mieszać przez 1 minutę, aż ziarna się zeszklą.",
          "Dolewać gorący bulion po jednej chochli, mieszając, i czekać, aż każda porcja prawie się wchłonie, przed dodaniem kolejnej. Zajmie to 18–20 minut.",
          "Gdy ryż będzie kremowy, ale nadal lekko al dente, wmieszać grzyby, płatki drożdżowe, otartą skórkę z cytryny, odrobinę soku i resztę oliwy. Odstawić na 1 minutę, a następnie podawać z natką pietruszki."
        ]
      },
      "pt": {
        "title": "Risotto cremoso de cogumelos com limão",
        "description": "Um risotto sem lacticínios que ganha cremosidade por ser mexido com paciência, com cogumelos dourados, limão e ervas.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arroz arbório",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Cogumelos",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cebola",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Alho",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Caldo de legumes",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Levedura nutricional em flocos",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limão",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Salsa fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Mantenha o caldo quente num tacho pequeno em lume brando.",
          "Salteie os cogumelos laminados num terço do azeite, num tacho largo em lume forte, até ficarem dourados, tempere e reserve.",
          "No mesmo tacho, deixe amolecer a cebola picada noutro terço do azeite durante 4 minutos, junte o alho e o arroz e mexa durante 1 minuto, até os grãos ficarem translúcidos.",
          "Junte o caldo quente uma concha de cada vez, mexendo, e espere que cada concha esteja quase absorvida antes de juntar a seguinte. Isto demora 18–20 minutos.",
          "Quando o arroz estiver cremoso mas ainda ligeiramente al dente, envolva os cogumelos, a levedura nutricional, a raspa de limão, um pouco de sumo e o resto do azeite. Deixe repousar 1 minuto e sirva com salsa."
        ]
      },
      "ro": {
        "title": "Risotto cremos cu ciuperci și lămâie",
        "description": "Un risotto fără lactate, cremos datorită amestecării răbdătoare, cu ciuperci aurii, lămâie și verdețuri.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Orez arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Ciuperci",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Ceapă",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Usturoi",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Supă de legume",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Fulgi de drojdie inactivă",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lămâie",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Pătrunjel proaspăt",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Ține supa fierbinte într-o crăticioară la foc mic.",
          "Prăjește ciupercile feliate într-o treime din ulei la foc mare până se rumenesc, condimentează-le și pune-le deoparte.",
          "În aceeași tigaie, călește ceapa tocată în încă o treime din ulei 4 minute, adaugă usturoiul și orezul și amestecă 1 minut, până când boabele devin sticloase.",
          "Adaugă supa fierbinte câte un polonic, amestecând, și așteaptă până ce fiecare polonic e aproape absorbit înainte de următorul. Durează 18–20 de minute.",
          "Când orezul e cremos, dar încă puțin al dente, încorporează ciupercile, fulgii de drojdie, coaja rasă de lămâie, câteva picături de suc și restul uleiului. Lasă-l să stea 1 minut, apoi servește cu pătrunjel."
        ]
      },
      "ru": {
        "title": "Кремовое грибное ризотто с лимоном",
        "description": "Ризотто без молочных продуктов, кремовое благодаря терпеливому помешиванию, с золотистыми грибами, лимоном и зеленью.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Рис арборио",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Шампиньоны",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Лук",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Чеснок",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Овощной бульон",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Пищевые дрожжи (хлопья)",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Свежая петрушка",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Держите бульон горячим в небольшой кастрюле на слабом огне.",
          "Обжарьте нарезанные грибы на трети масла на сильном огне до золотистого цвета, приправьте и отложите.",
          "В той же сковороде обжаривайте нарезанный лук на ещё одной трети масла 4 минуты до мягкости, добавьте чеснок и рис и помешивайте 1 минуту, пока края зёрен не станут прозрачными.",
          "Добавляйте горячий бульон по одному половнику, помешивая, и ждите, пока каждая порция почти впитается, прежде чем добавить следующую. Это займёт 18–20 минут.",
          "Когда рис станет кремовым, но ещё немного упругим, вмешайте грибы, пищевые дрожжи, лимонную цедру, немного лимонного сока и оставшееся масло. Дайте постоять 1 минуту, затем подавайте с петрушкой."
        ]
      },
      "es": {
        "title": "Risotto cremoso de champiñones al limón",
        "description": "Un risotto sin lácteos que se vuelve cremoso a fuerza de remover con paciencia, con champiñones dorados, limón y hierbas.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arroz arborio",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champiñones",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Cebolla",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ajo",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Caldo de verduras",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Levadura nutricional en copos",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limón",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Perejil fresco",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Mantén el caldo caliente en un cazo pequeño a fuego bajo.",
          "Saltea los champiñones laminados en un tercio del aceite a fuego fuerte hasta que se doren, salpimiéntalos y resérvalos.",
          "En la misma sartén, pocha la cebolla picada en otro tercio del aceite durante 4 minutos, añade el ajo y el arroz y remueve durante 1 minuto, hasta que el grano esté nacarado.",
          "Añade el caldo caliente cucharón a cucharón, sin dejar de remover, y espera a que cada uno se haya absorbido casi por completo antes de añadir el siguiente. Tardará 18–20 minutos.",
          "Cuando el arroz esté cremoso pero aún al dente, incorpora los champiñones, la levadura nutricional, la ralladura de limón, un chorrito de zumo y el aceite restante. Deja reposar 1 minuto y sirve con perejil."
        ]
      },
      "sv": {
        "title": "Krämig svamprisotto med citron",
        "description": "En mjölkfri risotto som blir krämig av tålmodig omrörning, med gyllene svamp, citron och örter.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Arborioris",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Champinjoner",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Lök",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Vitlök",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Grönsaksbuljong",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Näringsjästflingor",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Färsk persilja",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Håll buljongen varm i en liten kastrull på låg värme.",
          "Stek den skivade svampen i en tredjedel av oljan på hög värme tills den är gyllene, krydda och lägg åt sidan.",
          "Fräs den hackade löken i ytterligare en tredjedel av oljan i samma panna i 4 minuter tills den mjuknat. Tillsätt vitlöken och riset och rör i 1 minut tills riskornen ser glasartade ut.",
          "Tillsätt den varma buljongen en slev i taget under omrörning och vänta tills varje slev nästan har sugits upp innan du häller i nästa. Det tar 18–20 minuter.",
          "När riset är krämigt men fortfarande har lite tuggmotstånd, rör ner svampen, näringsjästen, det rivna citronskalet, en skvätt citronsaft och resten av oljan. Låt vila i 1 minut och servera med persilja."
        ]
      },
      "uk": {
        "title": "Кремове грибне різото з лимоном",
        "description": "Різото без молочних продуктів, кремове завдяки терплячому помішуванню, із золотистими грибами, лимоном і зеленню.",
        "ingredients": [
          {
            "key": "arborio_rice",
            "name": "Рис арборіо",
            "quantity": 160,
            "unit": "g"
          },
          {
            "key": "mushrooms",
            "name": "Гриби",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "onion",
            "name": "Цибуля",
            "quantity": 80,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Часник",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "vegetable_stock",
            "name": "Овочевий бульйон",
            "quantity": 1000,
            "unit": "ml"
          },
          {
            "key": "nutritional_yeast",
            "name": "Харчові дріжджі (пластівці)",
            "quantity": 15,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 35,
            "unit": "ml"
          },
          {
            "key": "parsley",
            "name": "Свіжа петрушка",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Тримайте бульйон гарячим у невеликій каструлі на слабкому вогні.",
          "Обсмажте нарізані гриби на третині олії на сильному вогні до золотистості, посоліть і відкладіть.",
          "У тій самій сковороді розм'якшіть нарізану цибулю на ще одній третині олії 4 хвилини, додайте часник і рис та помішуйте 1 хвилину, доки зерна не стануть прозорими по краях.",
          "Додавайте гарячий бульйон по одному черпаку, помішуючи, і чекайте, доки кожен майже вбереться, перш ніж додати наступний. Це займе 18–20 хвилин.",
          "Коли рис стане кремовим, але ще трохи пружним, вмішайте гриби, харчові дріжджі, лимонну цедру, трохи соку й решту олії. Дайте постояти 1 хвилину й подавайте з петрушкою."
        ]
      }
    },
    "rank_chef_de_cuisine": {
      "en": {
        "title": "Herb-Crusted Cod with Pea Purée",
        "description": "Flaky cod under a golden herb crust, on a bright pea and mint purée with nutty brown butter.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Cod fillet",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Breadcrumbs",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Fresh parsley",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lemon",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Garlic",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Butter",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Frozen peas",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Fresh mint",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heat the oven to 200 °C. Mix the breadcrumbs, chopped parsley, lemon zest, grated garlic and the olive oil with a pinch of salt.",
          "Season the cod, place it on a lined tray and press the crumb mix on top. Bake for 12–14 minutes, until the fish flakes and the crust is golden.",
          "Cook the peas in salted water for 3 minutes, drain, then blend with the mint, a squeeze of lemon and 2–3 spoons of the cooking water until smooth. Season.",
          "Melt the butter in a small pan and cook it for 2–3 minutes, swirling, until it smells nutty and turns light brown. Take it off the heat at once.",
          "Spread the purée on warm plates, set the cod on top and spoon the brown butter around it."
        ]
      },
      "da": {
        "title": "Torsk med urteskorpe og ærtepuré",
        "description": "Mør torsk under en gylden urteskorpe på en frisk puré af ærter og mynte med nøddeagtigt brunet smør.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Torskefilet",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Rasp",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Frisk persille",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Hvidløg",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Smør",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Frosne ærter",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Frisk mynte",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Varm ovnen op til 200 °C. Bland rasp, hakket persille, revet citronskal, revet hvidløg og olivenolie med en knivspids salt.",
          "Krydr torsken, læg den på en bageplade med bagepapir, og tryk raspblandingen fast ovenpå. Bag den i 12–14 minutter, til fisken falder fra hinanden i flager, og skorpen er gylden.",
          "Kog ærterne i saltet vand i 3 minutter. Gem lidt af kogevandet, og hæld resten fra. Blend ærterne glatte med mynte, et skvæt citronsaft og 2–3 skefulde af kogevandet. Smag til.",
          "Smelt smørret i en lille gryde, og lad det koge i 2–3 minutter, mens du svinger gryden, til det dufter nøddeagtigt og bliver lysebrunt. Tag det straks af varmen.",
          "Fordel puréen på varme tallerkener, læg torsken ovenpå, og øs det brunede smør rundt om."
        ]
      },
      "nl": {
        "title": "Kabeljauw met kruidenkorst en erwtenpuree",
        "description": "Malse kabeljauw onder een goudbruine kruidenkorst op een frisse puree van doperwten en munt, met nootachtige bruine boter.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Kabeljauwfilet",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Paneermeel",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Verse peterselie",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citroen",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoflook",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Boter",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Diepvriesdoperwten",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Verse munt",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Verwarm de oven voor op 200 °C. Meng het paneermeel, de gehakte peterselie, de citroenrasp, de geraspte knoflook en de olijfolie met een snufje zout.",
          "Breng de kabeljauw op smaak, leg hem op een bakplaat met bakpapier en druk het kruimelmengsel er bovenop aan. Bak hem 12–14 minuten, tot de vis makkelijk uit elkaar valt en de korst goudbruin is.",
          "Kook de doperwten 3 minuten in water met zout, giet ze af en pureer ze glad met de munt, een kneepje citroensap en 2–3 lepels kookvocht. Breng op smaak.",
          "Smelt de boter in een steelpannetje en verhit hem al zwenkend 2–3 minuten, tot hij nootachtig ruikt en lichtbruin kleurt. Haal hem meteen van het vuur.",
          "Verdeel de puree over warme borden, leg de kabeljauw erop en schep de bruine boter eromheen."
        ]
      },
      "fi": {
        "title": "Yrttikuorrutettu turska ja hernepyree",
        "description": "Mehevää turskaa kullanruskean yrttikuorrutuksen alla, raikkaan herne-minttupyreen ja pähkinäisen ruskistetun voin kera.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Turskafilee",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Korppujauhot",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Tuore persilja",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Sitruuna",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Valkosipuli",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Voi",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Pakasteherneet",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Tuore minttu",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kuumenna uuni 200 °C:seen. Sekoita korppujauhot, hienonnettu persilja, sitruunankuoriraaste, raastettu valkosipuli ja oliiviöljy sekä ripaus suolaa.",
          "Mausta turska, nosta se leivinpaperilla vuoratulle pellille ja painele korppujauhoseos sen päälle. Paista uunissa 12–14 minuuttia, kunnes kala irtoaa lohkoiksi ja kuorrutus on kullanruskea.",
          "Keitä herneitä suolatussa vedessä 3 minuuttia. Säästä hieman keitinvettä ja valuta herneet. Lisää herneisiin minttu, tilkka sitruunamehua ja 2–3 lusikallista keitinvettä ja soseuta sileäksi. Tarkista maku.",
          "Sulata voi pienessä kattilassa ja kuumenna sitä 2–3 minuuttia kattilaa pyöritellen, kunnes se tuoksuu pähkinäiseltä ja muuttuu vaaleanruskeaksi. Nosta kattila heti pois liedeltä.",
          "Levitä pyree lämpimille lautasille, nosta turska päälle ja lusikoi ruskistettu voi sen ympärille."
        ]
      },
      "fr": {
        "title": "Cabillaud en croûte d’herbes, purée de petits pois",
        "description": "Un cabillaud fondant sous une croûte d’herbes dorée, sur une purée éclatante de petits pois à la menthe, avec un beurre noisette.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Filet de cabillaud",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Chapelure",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Persil frais",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ail",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Beurre",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Petits pois surgelés",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Menthe fraîche",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Préchauffez le four à 200 °C. Mélangez la chapelure, le persil haché, le zeste de citron, l’ail râpé et l’huile d’olive avec une pincée de sel.",
          "Assaisonnez le cabillaud, posez-le sur une plaque recouverte de papier sulfurisé et pressez le mélange de chapelure sur le dessus. Enfournez 12–14 minutes, jusqu’à ce que la chair s’effeuille et que la croûte soit dorée.",
          "Faites cuire les petits pois 3 minutes dans de l’eau salée, égouttez-les, puis mixez-les avec la menthe, un filet de citron et 2–3 cuillerées d’eau de cuisson jusqu’à obtenir une purée lisse. Assaisonnez.",
          "Faites fondre le beurre dans une petite casserole et laissez-le cuire 2–3 minutes en faisant tourner la casserole, jusqu’à ce qu’il sente la noisette et prenne une légère couleur brune. Retirez-le aussitôt du feu.",
          "Étalez la purée sur des assiettes chaudes, posez le cabillaud dessus et versez le beurre noisette tout autour."
        ]
      },
      "de": {
        "title": "Kabeljau mit Kräuterkruste und Erbsenpüree",
        "description": "Zarter Kabeljau unter einer goldbraunen Kräuterkruste auf einem frischen Erbsen-Minz-Püree mit nussiger brauner Butter.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Kabeljaufilet",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Semmelbrösel",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Frische Petersilie",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Zitrone",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoblauch",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Butter",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Tiefgekühlte Erbsen",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Frische Minze",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heize den Ofen auf 200 °C vor. Vermische Semmelbrösel, gehackte Petersilie, Zitronenabrieb, geriebenen Knoblauch und Olivenöl mit einer Prise Salz.",
          "Würze den Kabeljau, lege ihn auf ein mit Backpapier ausgelegtes Blech und drücke die Bröselmischung obendrauf fest. Backe ihn 12–14 Minuten, bis sich der Fisch leicht zerpflücken lässt und die Kruste goldbraun ist.",
          "Gare die Erbsen 3 Minuten in Salzwasser, gieße sie ab und püriere sie mit der Minze, einem Spritzer Zitronensaft und 2–3 Löffeln Kochwasser glatt. Schmecke das Püree ab.",
          "Lass die Butter in einem kleinen Topf schmelzen und erhitze sie unter Schwenken 2–3 Minuten, bis sie nussig duftet und hellbraun wird. Nimm sie sofort vom Herd.",
          "Verteile das Püree auf vorgewärmte Teller, setze den Kabeljau darauf und träufle die braune Butter rundherum."
        ]
      },
      "it": {
        "title": "Merluzzo in crosta di erbe con purè di piselli",
        "description": "Merluzzo che si sfalda sotto una crosta dorata alle erbe, su un purè vivace di piselli e menta con burro nocciola.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Filetto di merluzzo",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Pangrattato",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Prezzemolo fresco",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limone",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Aglio",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Burro",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Piselli surgelati",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Menta fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Scalda il forno a 200 °C. Mescola il pangrattato, il prezzemolo tritato, la scorza di limone, l’aglio grattugiato e l’olio d’oliva con un pizzico di sale.",
          "Condisci il merluzzo, mettilo su una teglia foderata con carta da forno e premi sopra il composto di pangrattato. Cuoci in forno per 12–14 minuti, finché il pesce non si sfalda e la crosta non è dorata.",
          "Cuoci i piselli in acqua salata per 3 minuti, scolali e frullali con la menta, una spruzzata di limone e 2–3 cucchiai dell’acqua di cottura fino a ottenere un purè liscio. Regola di sale e pepe.",
          "Fai sciogliere il burro in un pentolino e cuocilo per 2–3 minuti, facendolo roteare, finché non profuma di nocciola e diventa leggermente bruno. Toglilo subito dal fuoco.",
          "Stendi il purè su piatti caldi, adagiaci sopra il merluzzo e versa il burro nocciola tutt’intorno."
        ]
      },
      "lt": {
        "title": "Menkė su žolelių plutele ir žirnelių tyre",
        "description": "Gležna menkė po auksine žolelių plutele ant ryškios žirnelių ir mėtų tyrės su riešutų aromato rudintu sviestu.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Menkės filė",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Džiūvėsėliai",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Šviežios petražolės",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citrina",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Česnakas",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Sviestas",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Šaldyti žirneliai",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Šviežios mėtos",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Įkaitink orkaitę iki 200 °C. Sumaišyk džiūvėsėlius, kapotas petražoles, citrinos žievelę, tarkuotą česnaką ir alyvuogių aliejų su žiupsneliu druskos.",
          "Menkę pagardink, dėk ant kepimo popieriumi išklotos skardos ir ant viršaus prispausk džiūvėsėlių mišinį. Kepk 12–14 minučių, kol žuvis ims skaidytis, o plutelė taps auksinė.",
          "Žirnelius virk pasūdytame vandenyje 3 minutes, nukošk ir sutrink trintuvu su mėtomis, šlakeliu citrinos sulčių ir 2–3 šaukštais virimo vandens, kol masė taps vientisa. Pagardink.",
          "Nedideliame puode ištirpink sviestą ir kaitink 2–3 minutes, vis pasukiojant puodą, kol pasklis riešutų kvapas ir sviestas taps šviesiai rudas. Iškart nukelk nuo ugnies.",
          "Tyrę paskleisk šiltose lėkštėse, ant viršaus dėk menkę ir aplink apšlakstyk rudintu sviestu."
        ]
      },
      "pl": {
        "title": "Dorsz pod ziołową kruszonką z puree z groszku",
        "description": "Delikatny dorsz pod złocistą ziołową kruszonką, na świeżym puree z groszku i mięty, ze zrumienionym masłem o orzechowym aromacie.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Filet z dorsza",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Bułka tarta",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Świeża natka pietruszki",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Cytryna",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Czosnek",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Masło",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Mrożony groszek",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Świeża mięta",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Rozgrzać piekarnik do 200 °C. Wymieszać bułkę tartą, posiekaną natkę pietruszki, otartą skórkę z cytryny, starty czosnek i oliwę ze szczyptą soli.",
          "Dorsza doprawić, ułożyć na blasze wyłożonej papierem do pieczenia i docisnąć na wierzchu kruszonkę. Piec 12–14 minut, aż ryba zacznie rozpadać się na płatki, a kruszonka się zezłoci.",
          "Groszek gotować w osolonej wodzie 3 minuty, odcedzić, a następnie zmiksować na gładko z miętą, odrobiną soku z cytryny i 2–3 łyżkami wody z gotowania. Doprawić.",
          "W małym rondelku roztopić masło i podgrzewać 2–3 minuty, poruszając rondelkiem, aż zacznie pachnieć orzechowo i nabierze jasnobrązowego koloru. Od razu zdjąć z ognia.",
          "Puree rozsmarować na ciepłych talerzach, na wierzchu ułożyć dorsza i polać dookoła zrumienionym masłem."
        ]
      },
      "pt": {
        "title": "Bacalhau fresco em crosta de ervas com puré de ervilhas",
        "description": "Bacalhau fresco que se desfaz em lascas sob uma crosta dourada de ervas, sobre um puré vivo de ervilhas e hortelã, com manteiga noisette.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Filete de bacalhau fresco",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Pão ralado",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Salsa fresca",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limão",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Alho",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Manteiga",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Ervilhas congeladas",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Hortelã fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Pré-aqueça o forno a 200 °C. Misture o pão ralado, a salsa picada, a raspa de limão, o alho ralado e o azeite com uma pitada de sal.",
          "Tempere o bacalhau, coloque-o num tabuleiro forrado com papel vegetal e pressione a mistura de pão ralado por cima. Leve ao forno durante 12–14 minutos, até o peixe se separar em lascas e a crosta ficar dourada.",
          "Coza as ervilhas em água com sal durante 3 minutos, escorra-as e triture-as com a hortelã, um pouco de sumo de limão e 2–3 colheres da água da cozedura até obter um puré liso. Tempere.",
          "Derreta a manteiga num tacho pequeno e deixe-a cozinhar durante 2–3 minutos, rodando o tacho, até cheirar a avelã e ganhar uma cor castanho-clara. Retire-a logo do lume.",
          "Espalhe o puré em pratos quentes, coloque o bacalhau por cima e regue à volta com a manteiga noisette."
        ]
      },
      "ro": {
        "title": "Cod în crustă de verdețuri cu piure de mazăre",
        "description": "Cod fraged, care se desface în fulgi sub o crustă aurie de verdețuri, pe un piure proaspăt de mazăre și mentă, cu unt rumenit cu aromă de alune.",
        "ingredients": [
          {
            "key": "cod",
            "name": "File de cod",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Pesmet",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Pătrunjel proaspăt",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lămâie",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Usturoi",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Unt",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Mazăre congelată",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Mentă proaspătă",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Încălzește cuptorul la 200 °C. Amestecă pesmetul, pătrunjelul tocat, coaja rasă de lămâie, usturoiul ras și uleiul de măsline cu un praf de sare.",
          "Condimentează codul, așază-l într-o tavă tapetată cu hârtie de copt și presează amestecul de pesmet deasupra. Coace-l 12–14 minute, până când peștele se desface ușor în fulgi și crusta devine aurie.",
          "Fierbe mazărea în apă cu sare 3 minute, scurge-o, apoi pasează-o cu blenderul împreună cu menta, câteva picături de lămâie și 2–3 linguri din apa în care a fiert, până devine fină. Condimentează după gust.",
          "Topește untul într-o crăticioară și gătește-l 2–3 minute, rotind vasul, până miroase a alune și capătă o culoare maro-deschis. Ia-l imediat de pe foc.",
          "Întinde piureul pe farfurii calde, așază codul deasupra și toarnă untul rumenit de jur împrejur."
        ]
      },
      "ru": {
        "title": "Треска под травяной корочкой с гороховым пюре",
        "description": "Нежная треска под золотистой травяной корочкой на ярком пюре из горошка с мятой и подрумяненным сливочным маслом с ореховым ароматом.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Филе трески",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Панировочные сухари",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Свежая петрушка",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Чеснок",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Сливочное масло",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Замороженный зелёный горошек",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Свежая мята",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Разогрейте духовку до 200 °C. Смешайте панировочные сухари, рубленую петрушку, лимонную цедру, тёртый чеснок и оливковое масло со щепоткой соли.",
          "Приправьте треску, выложите на противень, застеленный пергаментом, и прижмите сверху сухарную смесь. Запекайте 12–14 минут, пока рыба не начнёт расслаиваться, а корочка не станет золотистой.",
          "Отварите горошек в подсоленной воде 3 минуты, слейте воду и пюрируйте блендером с мятой, небольшим количеством лимонного сока и 2–3 ложками отвара до однородности. Приправьте.",
          "Растопите сливочное масло в небольшом сотейнике и готовьте 2–3 минуты, покачивая сотейник, пока оно не приобретёт ореховый аромат и светло-коричневый цвет. Сразу снимите с огня.",
          "Распределите пюре по тёплым тарелкам, сверху выложите треску и полейте вокруг подрумяненным сливочным маслом."
        ]
      },
      "es": {
        "title": "Bacalao con costra de hierbas y puré de guisantes",
        "description": "Bacalao jugoso que se separa en lascas bajo una costra dorada de hierbas, sobre un vivo puré de guisantes y menta con mantequilla tostada.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Filete de bacalao fresco",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Pan rallado",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Perejil fresco",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limón",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ajo",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Mantequilla",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Guisantes congelados",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Menta fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Precalienta el horno a 200 °C. Mezcla el pan rallado, el perejil picado, la ralladura de limón, el ajo rallado y el aceite de oliva con una pizca de sal.",
          "Salpimienta el bacalao, colócalo en una bandeja forrada con papel de horno y presiona la mezcla de pan rallado por encima. Hornéalo durante 12–14 minutos, hasta que el pescado se separe en lascas y la costra esté dorada.",
          "Cuece los guisantes en agua con sal durante 3 minutos, escúrrelos y tritúralos con la menta, unas gotas de limón y 2–3 cucharadas del agua de cocción hasta obtener un puré fino. Salpimienta.",
          "Derrite la mantequilla en un cazo pequeño y cocínala durante 2–3 minutos, moviendo el cazo en círculos, hasta que huela a avellana y tome un color tostado claro. Retírala del fuego enseguida.",
          "Extiende el puré en platos calientes, coloca el bacalao encima y vierte la mantequilla tostada alrededor."
        ]
      },
      "sv": {
        "title": "Torsk med örtskorpa och ärtpuré",
        "description": "Saftig torsk under en gyllene örtskorpa, på en klargrön puré av ärtor och mynta med nötigt brynt smör.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Torskfilé",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Ströbröd",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Färsk persilja",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Vitlök",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Smör",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Frysta gröna ärtor",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Färsk mynta",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Sätt ugnen på 200 °C. Blanda ströbröd, hackad persilja, rivet citronskal, riven vitlök och olivolja med en nypa salt.",
          "Krydda torsken, lägg den på en plåt med bakplåtspapper och tryck ut ströbrödsblandningen ovanpå. Ugnsbaka i 12–14 minuter tills fisken lätt delar sig i flagor och skorpan är gyllene.",
          "Koka ärtorna i saltat vatten i 3 minuter. Spara lite av kokvattnet och häll av resten. Mixa ärtorna släta med myntan, en skvätt citronsaft och 2–3 skedar av kokvattnet. Smaka av.",
          "Smält smöret i en liten kastrull och låt det fräsa i 2–3 minuter medan du vickar på kastrullen, tills det doftar nötigt och får en ljusbrun färg. Ta genast kastrullen från värmen.",
          "Bred ut purén på varma tallrikar, lägg torsken ovanpå och ringla det brynta smöret runt omkring."
        ]
      },
      "uk": {
        "title": "Тріска під трав'яною скоринкою з гороховим пюре",
        "description": "Ніжна тріска під золотистою трав'яною скоринкою на яскравому пюре з горошку й м'яти з горіховим топленим маслом.",
        "ingredients": [
          {
            "key": "cod",
            "name": "Філе тріски",
            "quantity": 320,
            "unit": "g"
          },
          {
            "key": "breadcrumbs",
            "name": "Панірувальні сухарі",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Свіжа петрушка",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Часник",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "butter",
            "name": "Вершкове масло",
            "quantity": 40,
            "unit": "g"
          },
          {
            "key": "peas",
            "name": "Заморожений зелений горошок",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Свіжа м'ята",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 15,
            "unit": "ml"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Розігрійте духовку до 200 °C. Змішайте панірувальні сухарі, нарізану петрушку, лимонну цедру, тертий часник і оливкову олію зі щіпкою солі.",
          "Посоліть тріску, викладіть на деко з пергаментом і притисніть зверху сухарну суміш. Запікайте 12–14 хвилин, доки риба не розшаровуватиметься, а скоринка не стане золотистою.",
          "Відваріть горошок у підсоленій воді 3 хвилини, злийте воду й збийте блендером із м'ятою, кількома краплями лимонного соку і 2–3 ложками відвару до однорідності. Посоліть.",
          "Розтопіть масло в невеликій каструлі й готуйте 2–3 хвилини, покручуючи, доки воно не набуде горіхового аромату й світло-коричневого кольору. Одразу зніміть з вогню.",
          "Розподіліть пюре на теплі тарілки, викладіть зверху тріску й полийте довкола топленим маслом."
        ]
      }
    },
    "rank_chef_de_cuisine_safe": {
      "en": {
        "title": "Herb-Crusted Aubergine with Pea Purée",
        "description": "Silky roasted aubergine under a crunchy seed and herb crust, on a bright pea and mint purée.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Aubergine",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pumpkin seeds",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Fresh parsley",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lemon",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Garlic",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olive oil",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Frozen peas",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Fresh mint",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (to taste)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Black pepper (to taste)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heat the oven to 200 °C. Halve the aubergines lengthwise, score the flesh in a criss-cross, brush with half the oil and season. Roast cut side up for 25 minutes.",
          "Chop the pumpkin seeds finely and mix with the chopped parsley, lemon zest, grated garlic and 1 spoon of oil.",
          "Press the seed mix onto the aubergines and roast for 8–10 minutes more, until the crust is golden and the flesh is soft.",
          "Cook the peas in salted water for 3 minutes, drain, then blend with the mint, a squeeze of lemon, the rest of the oil and 2–3 spoons of the cooking water until smooth. Season.",
          "Spread the purée on warm plates, set the aubergine on top and finish with a few drops of oil and fresh mint."
        ]
      },
      "da": {
        "title": "Aubergine med urteskorpe og ærtepuré",
        "description": "Silkeblød ovnbagt aubergine under en sprød skorpe af kerner og krydderurter på en frisk puré af ærter og mynte.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Aubergine",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Græskarkerner",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Frisk persille",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Hvidløg",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenolie",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Frosne ærter",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Frisk mynte",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smag)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Sort peber (efter smag)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Varm ovnen op til 200 °C. Halver auberginerne på langs, rids kødet i et krydsmønster, pensl dem med halvdelen af olien, og krydr dem. Bag dem med snitfladen opad i 25 minutter.",
          "Hak græskarkernerne fint, og bland dem med hakket persille, revet citronskal, revet hvidløg og 1 skefuld olie.",
          "Tryk kerneblandingen fast på auberginerne, og bag dem i yderligere 8–10 minutter, til skorpen er gylden og kødet blødt.",
          "Kog ærterne i saltet vand i 3 minutter. Gem lidt af kogevandet, og hæld resten fra. Blend ærterne glatte med mynte, et skvæt citronsaft, resten af olien og 2–3 skefulde af kogevandet. Smag til.",
          "Fordel puréen på varme tallerkener, læg auberginen ovenpå, og afslut med et par dråber olie og frisk mynte."
        ]
      },
      "nl": {
        "title": "Aubergine met kruidenkorst en erwtenpuree",
        "description": "Zijdezachte geroosterde aubergine onder een knapperige korst van pitten en kruiden, op een frisse puree van doperwten en munt.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Aubergine",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pompoenpitten",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Verse peterselie",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citroen",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoflook",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olijfolie",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Diepvriesdoperwten",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Verse munt",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Zout (naar smaak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Zwarte peper (naar smaak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Verwarm de oven voor op 200 °C. Halveer de aubergines in de lengte, kerf het vruchtvlees ruitvormig in, bestrijk het met de helft van de olie en breng op smaak. Rooster ze 25 minuten met de snijkant naar boven.",
          "Hak de pompoenpitten fijn en meng ze met de gehakte peterselie, de citroenrasp, de geraspte knoflook en 1 lepel olie.",
          "Druk het pittenmengsel op de aubergines en rooster ze nog 8–10 minuten, tot de korst goudbruin is en het vruchtvlees zacht.",
          "Kook de doperwten 3 minuten in water met zout, giet ze af en pureer ze glad met de munt, een kneepje citroensap, de rest van de olie en 2–3 lepels kookvocht. Breng op smaak.",
          "Verdeel de puree over warme borden, leg de aubergine erop en maak af met een paar druppels olie en verse munt."
        ]
      },
      "fi": {
        "title": "Yrttikuorrutettu munakoiso ja hernepyree",
        "description": "Samettisen pehmeää uunimunakoisoa rapean siemen-yrttikuorrutuksen alla raikkaan herne-minttupyreen päällä.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Munakoiso",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Kurpitsansiemenet",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Tuore persilja",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Sitruuna",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Valkosipuli",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliiviöljy",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Pakasteherneet",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Tuore minttu",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Suolaa (maun mukaan)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Mustapippuria (maun mukaan)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Kuumenna uuni 200 °C:seen. Halkaise munakoisot pitkittäin, viillä hedelmälihaan ristikkokuvio, sivele puolella öljystä ja mausta. Paahda leikkuupinta ylöspäin 25 minuuttia.",
          "Rouhi kurpitsansiemenet hienoksi ja sekoita joukkoon hienonnettu persilja, sitruunankuoriraaste, raastettu valkosipuli ja 1 lusikallinen öljyä.",
          "Painele siemenseos munakoisojen päälle ja paahda vielä 8–10 minuuttia, kunnes kuorrutus on kullanruskea ja hedelmäliha pehmeää.",
          "Keitä herneitä suolatussa vedessä 3 minuuttia. Säästä hieman keitinvettä ja valuta herneet. Lisää herneisiin minttu, tilkka sitruunamehua, loput öljystä ja 2–3 lusikallista keitinvettä ja soseuta sileäksi. Tarkista maku.",
          "Levitä pyree lämpimille lautasille, nosta munakoiso päälle ja viimeistele muutamalla tipalla öljyä ja tuoreella mintulla."
        ]
      },
      "fr": {
        "title": "Aubergine en croûte d’herbes, purée de petits pois",
        "description": "Une aubergine rôtie fondante sous une croûte croquante de graines et d’herbes, sur une purée éclatante de petits pois à la menthe.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Aubergine",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Graines de courge",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Persil frais",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ail",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Huile d’olive",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Petits pois surgelés",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Menthe fraîche",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sel (selon le goût)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Poivre noir (selon le goût)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Préchauffez le four à 200 °C. Coupez les aubergines en deux dans la longueur, quadrillez la chair au couteau, badigeonnez-la avec la moitié de l’huile et assaisonnez. Faites rôtir 25 minutes, face coupée vers le haut.",
          "Hachez finement les graines de courge et mélangez-les avec le persil haché, le zeste de citron, l’ail râpé et 1 cuillerée d’huile.",
          "Pressez le mélange de graines sur les aubergines et poursuivez la cuisson 8–10 minutes, jusqu’à ce que la croûte soit dorée et la chair fondante.",
          "Faites cuire les petits pois 3 minutes dans de l’eau salée, égouttez-les, puis mixez-les avec la menthe, un filet de citron, le reste de l’huile et 2–3 cuillerées d’eau de cuisson jusqu’à obtenir une purée lisse. Assaisonnez.",
          "Étalez la purée sur des assiettes chaudes, posez l’aubergine dessus et terminez par quelques gouttes d’huile et de la menthe fraîche."
        ]
      },
      "de": {
        "title": "Aubergine mit Kräuterkruste und Erbsenpüree",
        "description": "Zarte gebackene Aubergine unter einer knusprigen Kruste aus Kernen und Kräutern auf einem frischen Erbsen-Minz-Püree.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Aubergine",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Kürbiskerne",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Frische Petersilie",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Zitrone",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Knoblauch",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivenöl",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Tiefgekühlte Erbsen",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Frische Minze",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salz (nach Geschmack)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Schwarzer Pfeffer (nach Geschmack)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Heize den Ofen auf 200 °C vor. Halbiere die Auberginen längs, ritze das Fruchtfleisch rautenförmig ein, bestreiche es mit der Hälfte des Öls und würze es. Backe die Hälften mit der Schnittfläche nach oben 25 Minuten.",
          "Hacke die Kürbiskerne fein und vermische sie mit der gehackten Petersilie, dem Zitronenabrieb, dem geriebenen Knoblauch und 1 Löffel Öl.",
          "Drücke die Kernmischung auf die Auberginen und backe sie weitere 8–10 Minuten, bis die Kruste goldbraun und das Fruchtfleisch weich ist.",
          "Gare die Erbsen 3 Minuten in Salzwasser, gieße sie ab und püriere sie mit der Minze, einem Spritzer Zitronensaft, dem restlichen Öl und 2–3 Löffeln Kochwasser glatt. Schmecke das Püree ab.",
          "Verteile das Püree auf vorgewärmte Teller, setze die Aubergine darauf, beträufle sie mit ein paar Tropfen Öl und streue frische Minze darüber."
        ]
      },
      "it": {
        "title": "Melanzane in crosta di erbe con purè di piselli",
        "description": "Melanzane arrostite e vellutate sotto una crosta croccante di semi ed erbe, su un purè vivace di piselli e menta.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Melanzane",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Semi di zucca",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Prezzemolo fresco",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limone",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Aglio",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olio d’oliva",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Piselli surgelati",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Menta fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sale (a piacere)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pepe nero (a piacere)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Scalda il forno a 200 °C. Taglia le melanzane a metà per il lungo, incidi la polpa a griglia, spennellala con metà dell’olio e condisci. Cuoci in forno con il lato tagliato verso l’alto per 25 minuti.",
          "Trita finemente i semi di zucca e mescolali con il prezzemolo tritato, la scorza di limone, l’aglio grattugiato e 1 cucchiaio di olio.",
          "Premi il composto di semi sulle melanzane e cuoci in forno per altri 8–10 minuti, finché la crosta non è dorata e la polpa non è morbida.",
          "Cuoci i piselli in acqua salata per 3 minuti, scolali e frullali con la menta, una spruzzata di limone, il resto dell’olio e 2–3 cucchiai dell’acqua di cottura fino a ottenere un purè liscio. Regola di sale e pepe.",
          "Stendi il purè su piatti caldi, adagiaci sopra le melanzane e completa con qualche goccia d’olio e menta fresca."
        ]
      },
      "lt": {
        "title": "Baklažanas su žolelių plutele ir žirnelių tyre",
        "description": "Švelnus keptas baklažanas po traškia sėklų ir žolelių plutele ant ryškios žirnelių ir mėtų tyrės.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Baklažanas",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Moliūgų sėklos",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Šviežios petražolės",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citrina",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Česnakas",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Alyvuogių aliejus",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Šaldyti žirneliai",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Šviežios mėtos",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Druska (pagal skonį)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Juodieji pipirai (pagal skonį)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Įkaitink orkaitę iki 200 °C. Baklažanus perpjauk išilgai pusiau, minkštimą įpjauk tinkleliu, aptepk puse aliejaus ir pagardink. Kepk pjūviu į viršų 25 minutes.",
          "Moliūgų sėklas smulkiai sukapok ir sumaišyk su kapotomis petražolėmis, citrinos žievele, tarkuotu česnaku ir 1 šaukštu aliejaus.",
          "Sėklų mišinį prispausk prie baklažanų ir kepk dar 8–10 minučių, kol plutelė apskrus, o minkštimas visai suminkštės.",
          "Žirnelius virk pasūdytame vandenyje 3 minutes, nukošk ir sutrink trintuvu su mėtomis, šlakeliu citrinos sulčių, likusiu aliejumi ir 2–3 šaukštais virimo vandens, kol masė taps vientisa. Pagardink.",
          "Tyrę paskleisk šiltose lėkštėse, ant viršaus dėk baklažaną, apšlakstyk keliais lašais aliejaus ir pabarstyk šviežiomis mėtomis."
        ]
      },
      "pl": {
        "title": "Bakłażan pod ziołową kruszonką z puree z groszku",
        "description": "Aksamitny pieczony bakłażan pod chrupiącą kruszonką z pestek i ziół, na świeżym puree z groszku i mięty.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Bakłażan",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pestki dyni",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Świeża natka pietruszki",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Cytryna",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Czosnek",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Oliwa z oliwek",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Mrożony groszek",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Świeża mięta",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sól (do smaku)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Czarny pieprz (do smaku)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Rozgrzać piekarnik do 200 °C. Bakłażany przekroić wzdłuż na pół, miąższ naciąć w kratkę, posmarować połową oliwy i doprawić. Piec przekrojoną stroną do góry 25 minut.",
          "Pestki dyni drobno posiekać i wymieszać z posiekaną natką pietruszki, otartą skórką z cytryny, startym czosnkiem i 1 łyżką oliwy.",
          "Mieszankę z pestek docisnąć do bakłażanów i piec jeszcze 8–10 minut, aż kruszonka się zezłoci, a miąższ będzie miękki.",
          "Groszek gotować w osolonej wodzie 3 minuty, odcedzić, a następnie zmiksować na gładko z miętą, odrobiną soku z cytryny, resztą oliwy i 2–3 łyżkami wody z gotowania. Doprawić.",
          "Puree rozsmarować na ciepłych talerzach, na wierzchu ułożyć bakłażana i wykończyć kilkoma kroplami oliwy i świeżą miętą."
        ]
      },
      "pt": {
        "title": "Beringela em crosta de ervas com puré de ervilhas",
        "description": "Beringela assada e macia sob uma crosta estaladiça de sementes e ervas, sobre um puré vivo de ervilhas e hortelã.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Beringela",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Sementes de abóbora",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Salsa fresca",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limão",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Alho",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Azeite",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Ervilhas congeladas",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Hortelã fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (a gosto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimenta-preta (a gosto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Pré-aqueça o forno a 200 °C. Corte as beringelas ao meio no sentido do comprimento, faça cortes em xadrez na polpa, pincele com metade do azeite e tempere. Asse com o lado cortado para cima durante 25 minutos.",
          "Pique finamente as sementes de abóbora e misture-as com a salsa picada, a raspa de limão, o alho ralado e 1 colher de azeite.",
          "Pressione a mistura de sementes sobre as beringelas e asse mais 8–10 minutos, até a crosta ficar dourada e a polpa macia.",
          "Coza as ervilhas em água com sal durante 3 minutos, escorra-as e triture-as com a hortelã, um pouco de sumo de limão, o resto do azeite e 2–3 colheres da água da cozedura até obter um puré liso. Tempere.",
          "Espalhe o puré em pratos quentes, coloque a beringela por cima e finalize com umas gotas de azeite e hortelã fresca."
        ]
      },
      "ro": {
        "title": "Vinete în crustă de verdețuri cu piure de mazăre",
        "description": "Vinete coapte și catifelate sub o crustă crocantă de semințe și verdețuri, pe un piure proaspăt de mazăre și mentă.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Vinete",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Semințe de dovleac",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Pătrunjel proaspăt",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Lămâie",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Usturoi",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Ulei de măsline",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Mazăre congelată",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Mentă proaspătă",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sare (după gust)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Piper negru (după gust)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Încălzește cuptorul la 200 °C. Taie vinetele în jumătăți pe lungime, crestează miezul în romburi, unge-l cu jumătate din ulei și condimentează. Coace-le cu partea tăiată în sus 25 de minute.",
          "Toacă mărunt semințele de dovleac și amestecă-le cu pătrunjelul tocat, coaja rasă de lămâie, usturoiul ras și 1 lingură de ulei.",
          "Presează amestecul de semințe pe vinete și coace-le încă 8–10 minute, până când crusta devine aurie și miezul e moale.",
          "Fierbe mazărea în apă cu sare 3 minute, scurge-o, apoi pasează-o cu blenderul împreună cu menta, câteva picături de lămâie, restul uleiului și 2–3 linguri din apa în care a fiert, până devine fină. Condimentează după gust.",
          "Întinde piureul pe farfurii calde, așază vinetele deasupra și termină cu câteva picături de ulei și mentă proaspătă."
        ]
      },
      "ru": {
        "title": "Баклажан под травяной корочкой с гороховым пюре",
        "description": "Нежный запечённый баклажан под хрустящей корочкой из семечек и трав на ярком пюре из горошка с мятой.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Баклажан",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Тыквенные семечки",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Свежая петрушка",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Чеснок",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливковое масло",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Замороженный зелёный горошек",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Свежая мята",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Соль (по вкусу)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чёрный перец (по вкусу)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Разогрейте духовку до 200 °C. Разрежьте баклажаны вдоль пополам, надрежьте мякоть сеточкой, смажьте половиной масла и приправьте. Запекайте срезом вверх 25 минут.",
          "Мелко порубите тыквенные семечки и смешайте с рубленой петрушкой, лимонной цедрой, тёртым чесноком и 1 ложкой масла.",
          "Прижмите смесь из семечек к баклажанам и запекайте ещё 8–10 минут, пока корочка не станет золотистой, а мякоть мягкой.",
          "Отварите горошек в подсоленной воде 3 минуты, слейте воду и пюрируйте блендером с мятой, небольшим количеством лимонного сока, оставшимся маслом и 2–3 ложками отвара до однородности. Приправьте.",
          "Распределите пюре по тёплым тарелкам, сверху выложите баклажан и завершите несколькими каплями масла и свежей мятой."
        ]
      },
      "es": {
        "title": "Berenjena con costra de hierbas y puré de guisantes",
        "description": "Berenjena asada y melosa bajo una costra crujiente de semillas y hierbas, sobre un vivo puré de guisantes y menta.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Berenjena",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Semillas de calabaza",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Perejil fresco",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Limón",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Ajo",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Aceite de oliva",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Guisantes congelados",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Menta fresca",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Sal (al gusto)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Pimienta negra (al gusto)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Precalienta el horno a 200 °C. Corta las berenjenas por la mitad a lo largo, haz cortes en cuadrícula en la pulpa, píntalas con la mitad del aceite y salpimiéntalas. Ásalas con el corte hacia arriba durante 25 minutos.",
          "Pica finamente las semillas de calabaza y mézclalas con el perejil picado, la ralladura de limón, el ajo rallado y 1 cucharada de aceite.",
          "Presiona la mezcla de semillas sobre las berenjenas y ásalas 8–10 minutos más, hasta que la costra esté dorada y la pulpa tierna.",
          "Cuece los guisantes en agua con sal durante 3 minutos, escúrrelos y tritúralos con la menta, unas gotas de limón, el resto del aceite y 2–3 cucharadas del agua de cocción hasta obtener un puré fino. Salpimienta.",
          "Extiende el puré en platos calientes, coloca la berenjena encima y termina con unas gotas de aceite y menta fresca."
        ]
      },
      "sv": {
        "title": "Aubergine med örtskorpa och ärtpuré",
        "description": "Silkeslen ugnsrostad aubergine under en krispig skorpa av frön och örter, på en klargrön puré av ärtor och mynta.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Aubergine",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Pumpafrön",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Färsk persilja",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Citron",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Vitlök",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Olivolja",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Frysta gröna ärtor",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Färsk mynta",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Salt (efter smak)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Svartpeppar (efter smak)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Sätt ugnen på 200 °C. Halvera auberginerna på längden, skär ett rutmönster i fruktköttet, pensla med hälften av oljan och krydda. Rosta dem med snittytan uppåt i 25 minuter.",
          "Hacka pumpafröna fint och blanda med hackad persilja, rivet citronskal, riven vitlök och 1 sked olja.",
          "Tryck fast fröblandningen på auberginerna och rosta i ytterligare 8–10 minuter, tills skorpan är gyllene och fruktköttet mjukt.",
          "Koka ärtorna i saltat vatten i 3 minuter. Spara lite av kokvattnet och häll av resten. Mixa ärtorna släta med myntan, en skvätt citronsaft, resten av oljan och 2–3 skedar av kokvattnet. Smaka av.",
          "Bred ut purén på varma tallrikar, lägg auberginen ovanpå och avsluta med några droppar olja och färsk mynta."
        ]
      },
      "uk": {
        "title": "Баклажан під трав'яною скоринкою з гороховим пюре",
        "description": "Ніжний запечений баклажан під хрусткою скоринкою з насіння і трав на яскравому пюре з горошку й м'яти.",
        "ingredients": [
          {
            "key": "aubergine",
            "name": "Баклажан",
            "quantity": 500,
            "unit": "g"
          },
          {
            "key": "pumpkinseeds",
            "name": "Гарбузове насіння",
            "quantity": 30,
            "unit": "g"
          },
          {
            "key": "parsley",
            "name": "Свіжа петрушка",
            "quantity": 10,
            "unit": "g"
          },
          {
            "key": "lemon",
            "name": "Лимон",
            "quantity": 50,
            "unit": "g"
          },
          {
            "key": "garlic",
            "name": "Часник",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "oliveoil",
            "name": "Оливкова олія",
            "quantity": 45,
            "unit": "ml"
          },
          {
            "key": "peas",
            "name": "Заморожений зелений горошок",
            "quantity": 300,
            "unit": "g"
          },
          {
            "key": "mint",
            "name": "Свіжа м'ята",
            "quantity": 5,
            "unit": "g"
          },
          {
            "key": "salt",
            "name": "Сіль (до смаку)",
            "quantity": null,
            "unit": ""
          },
          {
            "key": "blackpepper",
            "name": "Чорний перець (до смаку)",
            "quantity": null,
            "unit": ""
          }
        ],
        "steps": [
          "Розігрійте духовку до 200 °C. Розріжте баклажани вздовж, зробіть на м'якоті надрізи сіточкою, змастіть половиною олії й посоліть. Запікайте зрізом догори 25 хвилин.",
          "Дрібно посічіть гарбузове насіння й змішайте з нарізаною петрушкою, лимонною цедрою, тертим часником і 1 ложкою олії.",
          "Притисніть суміш із насіння до баклажанів і запікайте ще 8–10 хвилин, доки скоринка не стане золотистою, а м'якоть — м'якою.",
          "Відваріть горошок у підсоленій воді 3 хвилини, злийте воду й збийте блендером із м'ятою, кількома краплями лимонного соку, рештою олії і 2–3 ложками відвару до однорідності. Посоліть.",
          "Розподіліть пюре на теплі тарілки, викладіть зверху баклажан і завершіть кількома краплями олії та свіжою м'ятою."
        ]
      }
    }
  }
};
