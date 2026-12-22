/**
 * Daily Posts Scheduler
 * Creates daily posts from example users to keep the feed active
 * Run this as a cron job or scheduled task
 */

import { supabase } from '../config/supabase.js';

const EXAMPLE_USER_IDS = [
  '00000000-0000-0000-0000-000000000001', // chefmaria
  '00000000-0000-0000-0000-000000000002', // healthylife
  '00000000-0000-0000-0000-000000000003', // momofthree
  '00000000-0000-0000-0000-000000000004', // minimalistmike
  '00000000-0000-0000-0000-000000000005', // worldchef
];

const POST_TEMPLATES = {
  '00000000-0000-0000-0000-000000000001': [
    {
      title: "Today's Gourmet Inspiration",
      description: "Just restocked with fresh ingredients for tonight's dinner! Excited to try a new recipe with the seasonal produce.",
    },
    {
      title: "Chef's Weekly Prep",
      description: "Meal prep Sunday complete! Everything organized and ready for the week ahead. Fresh herbs make all the difference!",
    },
    {
      title: "Farmers Market Haul",
      description: "Picked up some amazing local ingredients today. Supporting local farmers while keeping my fridge stocked with quality produce!",
    },
    {
      title: "Recipe Testing Day",
      description: "Experimenting with new flavor combinations. The key is fresh, quality ingredients and proper organization!",
    },
  ],
  '00000000-0000-0000-0000-000000000002': [
    {
      title: "Plant-Based Power",
      description: "Stocked up on all my favorite plant-based essentials! Meal prep containers ready for the week. Zero waste goals! 🌱",
    },
    {
      title: "Sustainable Shopping",
      description: "Another week of mindful shopping complete. Everything organic, everything organized, zero waste achieved!",
    },
    {
      title: "Healthy Meal Prep",
      description: "Prepped all my meals for the week! Plant-based nutrition doesn't have to be complicated. Everything fresh and ready!",
    },
    {
      title: "Eco-Friendly Fridge",
      description: "Keeping it green! All my produce is fresh, organized, and ready for healthy meals. Sustainability starts at home!",
    },
  ],
  '00000000-0000-0000-0000-000000000003': [
    {
      title: "Family Fridge Update",
      description: "Stocked up for the week! Kids' snacks organized, meal prep done, and all the essentials ready for busy weekdays.",
    },
    {
      title: "Weekend Grocery Run",
      description: "Big shopping trip complete! Everything organized by category. Meal prep containers ready for the week ahead.",
    },
    {
      title: "Kids' Favorite Foods",
      description: "Fridge organized with all the family favorites! Healthy snacks, meal prep containers, and everything labeled for easy access.",
    },
    {
      title: "Meal Prep Sunday",
      description: "Sunday prep complete! Prepped meals for the whole week. Organization is key when feeding a family!",
    },
  ],
  '00000000-0000-0000-0000-000000000004': [
    {
      title: "Minimalist Essentials",
      description: "Keeping it simple! Only the essentials, perfectly organized. Less is more when it comes to mindful consumption.",
    },
    {
      title: "Weekly Essentials",
      description: "Simple, clean, organized. Just what I need for the week. Minimalism in the kitchen!",
    },
    {
      title: "Essential Items Only",
      description: "Quality over quantity! Only the essentials, perfectly organized. This is how I keep my kitchen minimal and efficient.",
    },
    {
      title: "Simple & Clean",
      description: "Minimalist fridge update! Everything essential, nothing extra. Clean organization for a clear mind.",
    },
  ],
  '00000000-0000-0000-0000-000000000005': [
    {
      title: "International Flavors",
      description: "Exploring new cuisines this week! Stocked up on spices and ingredients from around the world. Ready to experiment!",
    },
    {
      title: "Global Kitchen",
      description: "My international pantry is ready! Spices, ingredients, and flavors from different cuisines. Time to cook something amazing!",
    },
    {
      title: "Culinary Adventure",
      description: "Ready for a culinary journey! Stocked with ingredients for exploring new flavors and cuisines from around the world.",
    },
    {
      title: "World Cuisine Prep",
      description: "International ingredients organized and ready! Excited to try new recipes from different cultures. Food brings us together!",
    },
  ],
};

const FRIDGE_IMAGES = [
  'https://images.unsplash.com/photo-1556910103-1c02745aae4d?w=800&h=600&fit=crop',
  'https://images.unsplash.com/photo-1584270354949-c26b0d5b4a0c?w=800&h=600&fit=crop',
  'https://images.unsplash.com/photo-1574269909862-7e1d70bb8078?w=800&h=600&fit=crop',
  'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=800&h=600&fit=crop',
  'https://images.unsplash.com/photo-1606787619248-f301830a5a57?w=800&h=600&fit=crop',
];

async function createDailyPosts() {
  console.log('📅 Creating daily posts for example users...');

  for (const userId of EXAMPLE_USER_IDS) {
    try {
      // Get user's current inventory to calculate stats
      const { data: items, error: itemsError } = await supabase
        .from('inventory_items')
        .select('category')
        .eq('user_id', userId);

      if (itemsError) {
        console.error(`Error fetching items for user ${userId}:`, itemsError);
        continue;
      }

      const itemsCount = items?.length || 0;
      const categories = new Set(items?.map(item => item.category) || []);
      const categoriesCount = categories.size;

      // Get random post template for this user
      const templates = POST_TEMPLATES[userId as keyof typeof POST_TEMPLATES] || [];
      const template = templates[Math.floor(Math.random() * templates.length)] || {
        title: "My Fridge Update",
        description: "Keeping things organized and fresh!",
      };

      // Get random image
      const imageUrl = FRIDGE_IMAGES[Math.floor(Math.random() * FRIDGE_IMAGES.length)];

      // Update or create fridge share
      const { error: updateError } = await supabase
        .from('fridge_shares')
        .upsert({
          user_id: userId,
          title: template.title,
          description: template.description,
          image_url: imageUrl,
          items_count: itemsCount,
          categories_count: categoriesCount,
          shared_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, {
          onConflict: 'user_id',
        });

      if (updateError) {
        console.error(`Error updating fridge share for user ${userId}:`, updateError);
      } else {
        console.log(`✅ Created daily post for user ${userId}`);
      }
    } catch (error) {
      console.error(`Error processing user ${userId}:`, error);
    }
  }

  console.log('✨ Daily posts creation completed!');
}

// Run if called directly (ESM equivalent)
if (import.meta.url === `file://${process.argv[1]}`) {
  createDailyPosts()
    .then(() => {
      console.log('🎉 Daily posts scheduler completed!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('💥 Daily posts scheduler failed:', error);
      process.exit(1);
    });
}

export { createDailyPosts };

