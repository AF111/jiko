import type { MenuItem } from '../types'

export const CATEGORIES = [
  'All',
  'Breakfast & Shaah',
  'Grills & Suqaar',
  'Seafood',
  'Fresh Juices',
  'Desserts',
] as const

export const USD_TO_SOS = 575

export const items: MenuItem[] = [
  {
    id: 1,
    category: 'Breakfast & Shaah',
    name: 'Somali Shaah Cadees',
    desc: 'Traditional spiced tea brewed with cardamom, cloves, cinnamon, and fresh ginger — served with whole milk',
    price: 1.5,
    image: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=400&h=280&fit=crop&auto=format',
    badge: 'Popular',
    modifiers: [
      {
        id: 'sweetness',
        label: 'Sweetness',
        type: 'radio',
        options: [
          { id: 'less', label: 'Less Sweet', price: 0 },
          { id: 'normal', label: 'Normal', price: 0 },
          { id: 'extra', label: 'Extra Sweet', price: 0 },
        ],
      },
    ],
  },
  {
    id: 2,
    category: 'Breakfast & Shaah',
    name: 'Canjeero na Maraq',
    desc: 'Spongy Somali injera-style flatbread with slow-simmered bone broth and herb butter',
    price: 4.5,
    image: 'https://images.unsplash.com/photo-1574894709920-11b28e7367e3?w=400&h=280&fit=crop&auto=format',
    badge: null,
    modifiers: [
      {
        id: 'broth',
        label: 'Broth Choice',
        type: 'radio',
        options: [
          { id: 'beef', label: 'Beef Maraq', price: 0 },
          { id: 'goat', label: 'Goat Maraq', price: 1.0 },
        ],
      },
    ],
  },
  {
    id: 3,
    category: 'Breakfast & Shaah',
    name: 'Muufo na Suqaar',
    desc: 'Stone-ground cornmeal flatbread with seasoned lamb stir-fry, fresh tomato, and fried onion',
    price: 6.0,
    image: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=400&h=280&fit=crop&auto=format',
    badge: 'Chef Special',
  },
  {
    id: 4,
    category: 'Grills & Suqaar',
    name: 'Camel Suqaar',
    desc: 'Tender camel meat cubes stir-fried with sweet onions, ripe tomatoes, and aromatic East African spices',
    price: 14.0,
    image: 'https://images.unsplash.com/photo-1544025162-d76538925058?w=400&h=280&fit=crop&auto=format',
    badge: 'Chef Special',
    modifiers: [
      {
        id: 'spice',
        label: 'Spice Level',
        type: 'radio',
        options: [
          { id: 'mild', label: 'Mild', price: 0 },
          { id: 'medium', label: 'Medium', price: 0 },
          { id: 'hot', label: 'Hot 🌶', price: 0 },
        ],
      },
      {
        id: 'extras',
        label: 'Add a Side',
        type: 'checkbox',
        options: [
          { id: 'rice', label: 'Steamed Rice', price: 2.0 },
          { id: 'canjeero', label: 'Canjeero', price: 1.5 },
        ],
      },
    ],
  },
  {
    id: 5,
    category: 'Grills & Suqaar',
    name: 'Bariis Isku Karis',
    desc: 'Fragrant Somali rice slow-cooked with spiced meat, golden raisins, and served alongside sweet banana',
    price: 12.0,
    image: 'https://images.unsplash.com/photo-1563379926898-05f4575a45d8?w=400&h=280&fit=crop&auto=format',
    badge: 'Popular',
    modifiers: [
      {
        id: 'protein',
        label: 'Choice of Meat',
        type: 'radio',
        options: [
          { id: 'goat', label: 'Goat', price: 0 },
          { id: 'chicken', label: 'Chicken', price: 0 },
          { id: 'camel', label: 'Camel', price: 3.0 },
        ],
      },
    ],
  },
  {
    id: 6,
    category: 'Grills & Suqaar',
    name: 'Hilib Ari Grilled',
    desc: 'Charcoal-grilled goat chops marinated in cumin, coriander, and chili — served with tamarind sauce',
    price: 16.0,
    image: 'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?w=400&h=280&fit=crop&auto=format',
    badge: 'Spicy',
    modifiers: [
      {
        id: 'spice',
        label: 'Spice Level',
        type: 'radio',
        options: [
          { id: 'mild', label: 'Mild', price: 0 },
          { id: 'medium', label: 'Medium', price: 0 },
          { id: 'hot', label: 'Hot 🌶', price: 0 },
        ],
      },
    ],
  },
  {
    id: 7,
    category: 'Seafood',
    name: 'Fresh Lido Lobster',
    desc: 'Whole Indian Ocean lobster caught daily at Lido Beach — grilled with garlic butter and fresh lime',
    price: 32.0,
    image: 'https://images.unsplash.com/photo-1559827260-dc66d52bef19?w=400&h=280&fit=crop&auto=format',
    badge: 'Chef Special',
    modifiers: [
      {
        id: 'cook',
        label: 'Cooking Style',
        type: 'radio',
        options: [
          { id: 'grilled', label: 'Grilled', price: 0 },
          { id: 'steamed', label: 'Steamed', price: 0 },
          { id: 'thermidor', label: 'Thermidor Style', price: 4.0 },
        ],
      },
      {
        id: 'extras',
        label: 'Extras',
        type: 'checkbox',
        options: [
          { id: 'butter', label: 'Extra Garlic Butter', price: 1.0 },
          { id: 'saffron', label: 'Saffron Rice', price: 2.5 },
        ],
      },
    ],
  },
  {
    id: 8,
    category: 'Seafood',
    name: 'Grilled Red Snapper',
    desc: 'Whole Somali red snapper rubbed with chermoula spice paste, grilled over charcoal with lemon',
    price: 22.0,
    image: 'https://images.unsplash.com/photo-1580476262798-bddd9f4b7369?w=400&h=280&fit=crop&auto=format',
    badge: 'Popular',
    modifiers: [
      {
        id: 'size',
        label: 'Fish Size',
        type: 'radio',
        options: [
          { id: 'small', label: 'Small (~300g)', price: 0 },
          { id: 'large', label: 'Large (~600g)', price: 8.0 },
        ],
      },
    ],
  },
  {
    id: 9,
    category: 'Seafood',
    name: 'Tiger Prawn Suqaar',
    desc: 'Jumbo tiger prawns stir-fried with vegetables in a spiced tomato-coconut sauce',
    price: 18.0,
    image: 'https://images.unsplash.com/photo-1633504581786-316c8002b1b9?w=400&h=280&fit=crop&auto=format',
    badge: 'Spicy',
    modifiers: [
      {
        id: 'spice',
        label: 'Spice Level',
        type: 'radio',
        options: [
          { id: 'mild', label: 'Mild', price: 0 },
          { id: 'hot', label: 'Hot 🌶', price: 0 },
        ],
      },
    ],
  },
  {
    id: 10,
    category: 'Fresh Juices',
    name: 'Afgooye Mango Juice',
    desc: 'Fresh Afgooye mangoes — the sweetest in the Horn of Africa — blended with lime and sea salt',
    price: 3.0,
    image: 'https://images.unsplash.com/photo-1546171753-97d7676e4602?w=400&h=280&fit=crop&auto=format',
    badge: 'Popular',
  },
  {
    id: 11,
    category: 'Fresh Juices',
    name: 'Passion Fruit & Ginger',
    desc: 'Tangy East African passion fruit blended with fresh ginger, local honey, and chilled water',
    price: 3.5,
    image: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=400&h=280&fit=crop&auto=format',
    badge: null,
  },
  {
    id: 12,
    category: 'Fresh Juices',
    name: 'Creamy Avocado Smoothie',
    desc: 'Rich East African avocado blended silky smooth with chilled milk, cane sugar, and vanilla',
    price: 4.0,
    image: 'https://images.unsplash.com/photo-1585238342024-78d387f4a707?w=400&h=280&fit=crop&auto=format',
    badge: 'Chef Special',
  },
  {
    id: 13,
    category: 'Desserts',
    name: 'Halwa Somali',
    desc: 'Traditional sweet confection crafted with ghee, cane sugar, cardamom, and fragrant rose water',
    price: 5.0,
    image: 'https://images.unsplash.com/photo-1621303837174-89787a7d4729?w=400&h=280&fit=crop&auto=format',
    badge: 'Popular',
  },
  {
    id: 14,
    category: 'Desserts',
    name: 'Sabaayad & Honey',
    desc: 'Flaky Somali flatbread cooked with ghee, drizzled with wildflower honey and toasted sesame',
    price: 4.0,
    image: 'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?w=400&h=280&fit=crop&auto=format',
    badge: null,
  },
  {
    id: 15,
    category: 'Desserts',
    name: 'Date & Cardamom Ice Cream',
    desc: 'House-made ice cream infused with Somali dates, green cardamom, and warm caramel drizzle',
    price: 6.0,
    image: 'https://images.unsplash.com/photo-1501443762994-82bd5dace89a?w=400&h=280&fit=crop&auto=format',
    badge: 'Chef Special',
  },
]
