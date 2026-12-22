/**
 * Store Directory for HOLO Fridge
 * 
 * Contains store information for the Language Selection Page.
 * Stores are grouped by language_group for display:
 * - UA (Ukrainian)
 * - EN (English - UK + USA)
 * - RO (Romanian)
 * - PL (Polish)
 * - DE (German)
 * - ES (Spanish)
 * - IT (Italian)
 * - FR (French)
 * - LT (Lithuanian)
 * - RU (Russian)
 * 
 * IMPORTANT: We do NOT scrape retailer websites.
 * We only store links to open in browser and build product bases using:
 * - Open Food Facts (primary source)
 * - Our own receipt learning (secondary source)
 */

export interface StoreEntry {
  store_id: string;
  name: string;
  country_code: string;
  language_group: string;
  website_url: string;
  catalog_url: string | null;
  catalog_type: 'online_grocery' | 'leaflet_offers' | 'catalog' | 'catalog_partial' | 'delivery_info' | 'leaflet_offers_or_online';
  notes: string | null;
}

/**
 * Store directory seed data
 * Used to populate the public.stores table
 */
export const STORE_DIRECTORY: StoreEntry[] = [
  // ============================================================
  // UKRAINE (UA)
  // ============================================================
  {
    store_id: 'silpo',
    name: 'Silpo',
    country_code: 'UA',
    language_group: 'UA',
    website_url: 'https://silpo.ua/',
    catalog_url: 'https://shop.silpo.ua/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'atb',
    name: 'ATB',
    country_code: 'UA',
    language_group: 'UA',
    website_url: 'https://atbmarket.com/',
    catalog_url: 'https://www.atbmarket.com/',
    catalog_type: 'leaflet_offers',
    notes: 'Catalog on site',
  },
  {
    store_id: 'novus',
    name: 'NOVUS',
    country_code: 'UA',
    language_group: 'UA',
    website_url: 'https://novus.online/',
    catalog_url: 'https://novus.online/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'varus',
    name: 'VARUS',
    country_code: 'UA',
    language_group: 'UA',
    website_url: 'https://varus.ua/',
    catalog_url: 'https://varus.ua/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'metro_ua',
    name: 'METRO Ukraine',
    country_code: 'UA',
    language_group: 'UA',
    website_url: 'https://metro.ua/',
    catalog_url: 'https://metro.ua/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'auchan_ua',
    name: 'Auchan Ukraine',
    country_code: 'UA',
    language_group: 'UA',
    website_url: 'https://auchan.ua/',
    catalog_url: 'https://auchan.zakaz.ua/',
    catalog_type: 'online_grocery',
    notes: null,
  },

  // ============================================================
  // UNITED KINGDOM (GB) - under EN language group
  // ============================================================
  {
    store_id: 'tesco',
    name: 'Tesco',
    country_code: 'GB',
    language_group: 'EN',
    website_url: 'https://www.tesco.com/',
    catalog_url: 'https://www.tesco.com/groceries/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'sainsburys',
    name: "Sainsbury's",
    country_code: 'GB',
    language_group: 'EN',
    website_url: 'https://www.sainsburys.co.uk/',
    catalog_url: 'https://www.sainsburys.co.uk/gol-ui/groceries',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'asda',
    name: 'ASDA',
    country_code: 'GB',
    language_group: 'EN',
    website_url: 'https://www.asda.com/',
    catalog_url: 'https://groceries.asda.com/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'morrisons',
    name: 'Morrisons',
    country_code: 'GB',
    language_group: 'EN',
    website_url: 'https://www.morrisons.com/',
    catalog_url: 'https://groceries.morrisons.com/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'waitrose',
    name: 'Waitrose',
    country_code: 'GB',
    language_group: 'EN',
    website_url: 'https://www.waitrose.com/',
    catalog_url: 'https://www.waitrose.com/ecom/shop/browse/groceries',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'aldi_uk',
    name: 'ALDI UK',
    country_code: 'GB',
    language_group: 'EN',
    website_url: 'https://www.aldi.co.uk/',
    catalog_url: 'https://groceries.aldi.co.uk/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'lidl_uk',
    name: 'Lidl UK',
    country_code: 'GB',
    language_group: 'EN',
    website_url: 'https://www.lidl.co.uk/',
    catalog_url: 'https://www.lidl.co.uk/c/online-leaflets/s10019405',
    catalog_type: 'leaflet_offers',
    notes: null,
  },

  // ============================================================
  // UNITED STATES (US) - under EN language group
  // ============================================================
  {
    store_id: 'walmart_us',
    name: 'Walmart',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.walmart.com/',
    catalog_url: 'https://www.walmart.com/c/kp/grocery-shopping-online',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'kroger_us',
    name: 'Kroger',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.kroger.com/',
    catalog_url: 'https://www.kroger.com/d/grocery',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'costco_us',
    name: 'Costco',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.costco.com/',
    catalog_url: 'https://www.costco.com/grocery-household.html',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'target_us',
    name: 'Target',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.target.com/',
    catalog_url: 'https://www.target.com/c/grocery/-/N-5xt1a',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'albertsons_us',
    name: 'Albertsons',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.albertsons.com/',
    catalog_url: 'https://www.albertsons.com/shop/aisles.html',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'safeway_us',
    name: 'Safeway',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.safeway.com/',
    catalog_url: 'https://www.safeway.com/shop/aisles.html',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'publix_us',
    name: 'Publix',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.publix.com/',
    catalog_url: 'https://www.publix.com/d/all-categories/c9074869-795e-4e35-84c1-550b104e8618',
    catalog_type: 'online_grocery',
    notes: 'Often via Instacart by area',
  },
  {
    store_id: 'heb_us',
    name: 'H-E-B',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.heb.com/',
    catalog_url: 'https://www.heb.com/browse/shop',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'wholefoods_us',
    name: 'Whole Foods Market',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.wholefoodsmarket.com/',
    catalog_url: 'https://www.wholefoodsmarket.com/products',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'traderjoes_us',
    name: "Trader Joe's",
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.traderjoes.com/',
    catalog_url: 'https://www.traderjoes.com/home/products/category.html',
    catalog_type: 'catalog_partial',
    notes: 'Not all products online',
  },
  {
    store_id: 'meijer_us',
    name: 'Meijer',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.meijer.com/',
    catalog_url: 'https://www.meijer.com/shopping/departments/grocery.html',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'aldi_us',
    name: 'ALDI US',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.aldi.us/',
    catalog_url: 'https://www.aldi.us/products',
    catalog_type: 'catalog',
    notes: null,
  },
  {
    store_id: 'lidl_us',
    name: 'Lidl US',
    country_code: 'US',
    language_group: 'EN',
    website_url: 'https://www.lidl.com/',
    catalog_url: 'https://www.lidl.com/products',
    catalog_type: 'catalog',
    notes: 'Weekly ad at https://www.lidl.com/flyer',
  },

  // ============================================================
  // ROMANIA (RO)
  // ============================================================
  {
    store_id: 'carrefour_ro',
    name: 'Carrefour Romania',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://carrefour.ro/',
    catalog_url: 'https://carrefour.ro/',
    catalog_type: 'online_grocery',
    notes: 'Supermarket on site',
  },
  {
    store_id: 'auchan_ro',
    name: 'Auchan Romania',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://www.auchan.ro/',
    catalog_url: 'https://www.auchan.ro/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'mega_image',
    name: 'Mega Image',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://www.mega-image.ro/',
    catalog_url: 'https://www.mega-image.ro/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'kaufland_ro',
    name: 'Kaufland Romania',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://www.kaufland.ro/',
    catalog_url: 'https://www.kaufland.ro/oferte.html',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'lidl_ro',
    name: 'Lidl Romania',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://www.lidl.ro/',
    catalog_url: 'https://www.lidl.ro/l/oferte/cataloage/c2413',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'profi_ro',
    name: 'Profi',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://www.profi.ro/',
    catalog_url: 'https://www.profi.ro/',
    catalog_type: 'leaflet_offers',
    notes: 'Catalog on site',
  },
  {
    store_id: 'penny_ro',
    name: 'PENNY',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://www.penny.ro/',
    catalog_url: 'https://www.penny.ro/reviste-si-oferte/',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'metro_ro',
    name: 'METRO Romania',
    country_code: 'RO',
    language_group: 'RO',
    website_url: 'https://www.metro.ro/',
    catalog_url: 'https://www.metro.ro/',
    catalog_type: 'online_grocery',
    notes: null,
  },

  // ============================================================
  // POLAND (PL)
  // ============================================================
  {
    store_id: 'biedronka',
    name: 'Biedronka',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.biedronka.pl/',
    catalog_url: 'https://www.biedronka.pl/pl/gazetki',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'lidl_pl',
    name: 'Lidl Poland',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.lidl.pl/',
    catalog_url: 'https://www.lidl.pl/c/gazetki/s10020219',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'carrefour_pl',
    name: 'Carrefour Poland',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.carrefour.pl/',
    catalog_url: 'https://www.carrefour.pl/supermarket',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'auchan_pl',
    name: 'Auchan Poland',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.auchan.pl/',
    catalog_url: 'https://www.auchan.pl/sklep',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'zabka',
    name: 'Żabka',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.zabka.pl/',
    catalog_url: 'https://www.zabka.pl/oferty',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'dino',
    name: 'Dino',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.dino.pl/',
    catalog_url: 'https://www.dino.pl/gazetki',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'kaufland_pl',
    name: 'Kaufland Poland',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.kaufland.pl/',
    catalog_url: 'https://www.kaufland.pl/gazetki.html',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'netto_pl',
    name: 'Netto Poland',
    country_code: 'PL',
    language_group: 'PL',
    website_url: 'https://www.netto.pl/',
    catalog_url: 'https://www.netto.pl/gazetka/',
    catalog_type: 'leaflet_offers',
    notes: null,
  },

  // ============================================================
  // GERMANY (DE)
  // ============================================================
  {
    store_id: 'rewe',
    name: 'REWE',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.rewe.de/',
    catalog_url: 'https://www.rewe.de/shop/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'edeka',
    name: 'EDEKA',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.edeka.de/',
    catalog_url: 'https://www.edeka.de/angebote.jsp',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'lidl_de',
    name: 'Lidl Deutschland',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.lidl.de/',
    catalog_url: 'https://www.lidl.de/c/online-prospekte/s10007031',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'kaufland_de',
    name: 'Kaufland',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.kaufland.de/',
    catalog_url: 'https://www.kaufland.de/angebote/prospekte.html',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'aldi_sued',
    name: 'ALDI SÜD',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.aldi-sued.de/',
    catalog_url: 'https://www.aldi-sued.de/de/angebote.html',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'aldi_nord',
    name: 'ALDI Nord',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.aldi-nord.de/',
    catalog_url: 'https://www.aldi-nord.de/angebote.html',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'penny_de',
    name: 'PENNY',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.penny.de/',
    catalog_url: 'https://www.penny.de/angebote',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'netto_de',
    name: 'Netto',
    country_code: 'DE',
    language_group: 'DE',
    website_url: 'https://www.netto-online.de/',
    catalog_url: 'https://www.netto-online.de/angebote',
    catalog_type: 'leaflet_offers',
    notes: null,
  },

  // ============================================================
  // SPAIN (ES)
  // ============================================================
  {
    store_id: 'mercadona',
    name: 'Mercadona',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.mercadona.es/',
    catalog_url: 'https://tienda.mercadona.es/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'carrefour_es',
    name: 'Carrefour España',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.carrefour.es/',
    catalog_url: 'https://www.carrefour.es/supermercado/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'dia_es',
    name: 'DIA',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.dia.es/',
    catalog_url: 'https://www.dia.es/compra-online/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'alcampo',
    name: 'Alcampo',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.alcampo.es/',
    catalog_url: 'https://www.alcampo.es/compra-online/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'lidl_es',
    name: 'Lidl España',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.lidl.es/',
    catalog_url: 'https://www.lidl.es/c/folletos/s10016626',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'eroski',
    name: 'Eroski',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.eroski.es/',
    catalog_url: 'https://www.eroski.es/es/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'consum',
    name: 'Consum',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.consum.es/',
    catalog_url: 'https://tienda.consum.es/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'aldi_es',
    name: 'ALDI España',
    country_code: 'ES',
    language_group: 'ES',
    website_url: 'https://www.aldi.es/',
    catalog_url: 'https://www.aldi.es/es/ofertas/folletos.html',
    catalog_type: 'leaflet_offers',
    notes: null,
  },

  // ============================================================
  // ITALY (IT)
  // ============================================================
  {
    store_id: 'esselunga',
    name: 'Esselunga',
    country_code: 'IT',
    language_group: 'IT',
    website_url: 'https://www.esselunga.it/',
    catalog_url: 'https://spesaonline.esselunga.it/commerce/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'coop_it',
    name: 'Coop',
    country_code: 'IT',
    language_group: 'IT',
    website_url: 'https://www.coop.it/',
    catalog_url: 'https://www.easycoop.com/',
    catalog_type: 'online_grocery',
    notes: 'Via EasyCoop in many areas',
  },
  {
    store_id: 'conad',
    name: 'Conad',
    country_code: 'IT',
    language_group: 'IT',
    website_url: 'https://www.conad.it/',
    catalog_url: 'https://www.conad.it/spesa-online',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'carrefour_it',
    name: 'Carrefour Italia',
    country_code: 'IT',
    language_group: 'IT',
    website_url: 'https://www.carrefour.it/',
    catalog_url: 'https://www.carrefour.it/spesa-online',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'eurospin',
    name: 'Eurospin',
    country_code: 'IT',
    language_group: 'IT',
    website_url: 'https://www.eurospin.it/',
    catalog_url: 'https://www.eurospin.it/volantino/',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'lidl_it',
    name: 'Lidl Italia',
    country_code: 'IT',
    language_group: 'IT',
    website_url: 'https://www.lidl.it/',
    catalog_url: 'https://www.lidl.it/c/volantino-digitale/s10007175',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'despar',
    name: 'Despar',
    country_code: 'IT',
    language_group: 'IT',
    website_url: 'https://www.despar.it/',
    catalog_url: 'https://www.despar.it/volantini',
    catalog_type: 'leaflet_offers_or_online',
    notes: 'Region dependent',
  },

  // ============================================================
  // FRANCE (FR)
  // ============================================================
  {
    store_id: 'carrefour_fr',
    name: 'Carrefour',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.carrefour.fr/',
    catalog_url: 'https://www.carrefour.fr/drive',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'leclerc',
    name: 'E.Leclerc Drive',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.leclercdrive.fr/',
    catalog_url: 'https://www.leclercdrive.fr/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'intermarche',
    name: 'Intermarché',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.intermarche.com/',
    catalog_url: 'https://www.intermarche.com/drive-catalogue',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'auchan_fr',
    name: 'Auchan',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.auchan.fr/',
    catalog_url: 'https://www.auchan.fr/courses-en-ligne',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'magasins_u',
    name: 'Courses U',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.coursesu.com/',
    catalog_url: 'https://www.coursesu.com/drive/home',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'monoprix',
    name: 'Monoprix',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.monoprix.fr/',
    catalog_url: 'https://courses.monoprix.fr/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'lidl_fr',
    name: 'Lidl France',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.lidl.fr/',
    catalog_url: 'https://www.lidl.fr/c/catalogues-en-ligne/s10017753',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'franprix',
    name: 'Franprix',
    country_code: 'FR',
    language_group: 'FR',
    website_url: 'https://www.franprix.fr/',
    catalog_url: 'https://www.franprix.fr/livraison',
    catalog_type: 'delivery_info',
    notes: null,
  },

  // ============================================================
  // LITHUANIA (LT)
  // ============================================================
  {
    store_id: 'maxima',
    name: 'Maxima',
    country_code: 'LT',
    language_group: 'LT',
    website_url: 'https://www.maxima.lt/',
    catalog_url: 'https://barbora.lt/',
    catalog_type: 'online_grocery',
    notes: 'Barbora',
  },
  {
    store_id: 'iki',
    name: 'IKI',
    country_code: 'LT',
    language_group: 'LT',
    website_url: 'https://iki.lt/',
    catalog_url: 'https://www.lastmile.lt/',
    catalog_type: 'online_grocery',
    notes: 'LastMile',
  },
  {
    store_id: 'rimi_lt',
    name: 'Rimi',
    country_code: 'LT',
    language_group: 'LT',
    website_url: 'https://www.rimi.lt/',
    catalog_url: 'https://www.rimi.lt/e-parduotuve',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'norfa',
    name: 'Norfa',
    country_code: 'LT',
    language_group: 'LT',
    website_url: 'https://www.norfa.lt/',
    catalog_url: 'https://www.norfa.lt/leidiniai/',
    catalog_type: 'leaflet_offers',
    notes: null,
  },
  {
    store_id: 'lidl_lt',
    name: 'Lidl Lithuania',
    country_code: 'LT',
    language_group: 'LT',
    website_url: 'https://www.lidl.lt/',
    catalog_url: 'https://www.lidl.lt/',
    catalog_type: 'leaflet_offers',
    notes: 'Offers on site',
  },

  // ============================================================
  // RUSSIA (RU)
  // ============================================================
  {
    store_id: 'pyaterochka',
    name: 'Пятёрочка',
    country_code: 'RU',
    language_group: 'RU',
    website_url: 'https://5ka.ru/',
    catalog_url: 'https://5ka.ru/catalog/',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'perekrestok',
    name: 'Перекрёсток',
    country_code: 'RU',
    language_group: 'RU',
    website_url: 'https://www.perekrestok.ru/',
    catalog_url: 'https://www.perekrestok.ru/delivery',
    catalog_type: 'online_grocery',
    notes: null,
  },
  {
    store_id: 'magnit',
    name: 'Магнит',
    country_code: 'RU',
    language_group: 'RU',
    website_url: 'https://magnit.ru/',
    catalog_url: 'https://magnit.ru/dostavka/',
    catalog_type: 'delivery_info',
    notes: null,
  },
  {
    store_id: 'lenta',
    name: 'Лента',
    country_code: 'RU',
    language_group: 'RU',
    website_url: 'https://lenta.com/',
    catalog_url: 'https://lenta.com/catalog/',
    catalog_type: 'online_grocery',
    notes: null,
  },
];

/**
 * Get stores by language group
 */
export function getStoresByLanguageGroup(languageGroup: string): StoreEntry[] {
  return STORE_DIRECTORY.filter(s => s.language_group === languageGroup);
}

/**
 * Get stores by country code
 */
export function getStoresByCountry(countryCode: string): StoreEntry[] {
  return STORE_DIRECTORY.filter(s => s.country_code === countryCode);
}

/**
 * Get store by ID
 */
export function getStoreById(storeId: string): StoreEntry | undefined {
  return STORE_DIRECTORY.find(s => s.store_id === storeId);
}

/**
 * Get all unique language groups
 */
export function getLanguageGroups(): string[] {
  return [...new Set(STORE_DIRECTORY.map(s => s.language_group))];
}

/**
 * Get all unique country codes
 */
export function getCountryCodes(): string[] {
  return [...new Set(STORE_DIRECTORY.map(s => s.country_code))];
}

