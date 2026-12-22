/**
 * Seed Example Users Script
 * Creates example user accounts for the social feed
 * Run with: npx ts-node src/scripts/seedExampleUsers.ts
 */

import { supabase } from '../config/supabase.js';

const EXAMPLE_USERS = [
  {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'chefmaria@holofridge.example',
    password: 'ExampleUser123!',
    username: 'chefmaria',
    full_name: 'Maria Rodriguez',
    avatar_url: 'https://i.pravatar.cc/150?img=47',
    bio: 'Professional chef passionate about gourmet cooking and food organization. Sharing my perfectly organized fridge!',
    personality: 'inspired',
    fridge: {
      title: "Chef's Dream Kitchen",
      description: 'A perfectly organized fridge with fresh ingredients for gourmet cooking. Everything is labeled and arranged by category for easy access.',
      image_url: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?w=800&h=600&fit=crop',
      items: [
        { name: 'Organic Tomatoes', category: 'vegetables_fruits', location: 'fridge', quantity: 2, unit: 'kg', expiration_date: 5, price_per_unit: 3.50, use_first_score: 85 },
        { name: 'Fresh Basil', category: 'vegetables_fruits', location: 'fridge', quantity: 1, unit: 'bunch', expiration_date: 3, price_per_unit: 2.00, use_first_score: 90 },
        { name: 'Mozzarella Cheese', category: 'dairy_eggs', location: 'fridge', quantity: 500, unit: 'g', expiration_date: 7, price_per_unit: 4.50, use_first_score: 80 },
        { name: 'Extra Virgin Olive Oil', category: 'fats_oils', location: 'pantry', quantity: 1, unit: 'bottle', expiration_date: 365, price_per_unit: 12.00, use_first_score: 50 },
        { name: 'Fresh Salmon', category: 'meat_fish_protein', location: 'fridge', quantity: 400, unit: 'g', expiration_date: 2, price_per_unit: 15.00, use_first_score: 95 },
        { name: 'Asparagus', category: 'vegetables_fruits', location: 'fridge', quantity: 1, unit: 'bunch', expiration_date: 4, price_per_unit: 3.00, use_first_score: 88 },
        { name: 'Free Range Eggs', category: 'dairy_eggs', location: 'fridge', quantity: 12, unit: 'pieces', expiration_date: 14, price_per_unit: 4.00, use_first_score: 70 },
        { name: 'Artisan Bread', category: 'grains_bakery', location: 'pantry', quantity: 1, unit: 'loaf', expiration_date: 3, price_per_unit: 5.50, use_first_score: 75 },
        { name: 'Truffle Oil', category: 'fats_oils', location: 'pantry', quantity: 1, unit: 'bottle', expiration_date: 180, price_per_unit: 25.00, use_first_score: 60 },
        { name: 'Wild Mushrooms', category: 'vegetables_fruits', location: 'fridge', quantity: 300, unit: 'g', expiration_date: 2, price_per_unit: 8.00, use_first_score: 92 },
      ],
    },
  },
  {
    id: '00000000-0000-0000-0000-000000000002',
    email: 'healthylife@holofridge.example',
    password: 'ExampleUser123!',
    username: 'healthylife',
    full_name: 'Alex Chen',
    avatar_url: 'https://i.pravatar.cc/150?img=12',
    bio: 'Plant-based lifestyle enthusiast. Sharing my sustainable, zero-waste fridge setup!',
    personality: 'caring',
    fridge: {
      title: 'Healthy Living Fridge',
      description: 'Stocked with organic produce, plant-based alternatives, and meal prep containers. Sustainability-focused with minimal waste.',
      image_url: 'https://images.unsplash.com/photo-1584270354949-c26b0d5b4a0c?w=800&h=600&fit=crop',
      items: [
        { name: 'Organic Kale', category: 'vegetables_fruits', location: 'fridge', quantity: 2, unit: 'bunch', expiration_date: 5, price_per_unit: 3.00, use_first_score: 90 },
        { name: 'Plant-Based Milk', category: 'dairy_eggs', location: 'fridge', quantity: 1, unit: 'L', expiration_date: 7, price_per_unit: 3.50, use_first_score: 75 },
        { name: 'Tofu', category: 'meat_fish_protein', location: 'fridge', quantity: 400, unit: 'g', expiration_date: 5, price_per_unit: 2.50, use_first_score: 80 },
        { name: 'Quinoa', category: 'grains_pasta', location: 'pantry', quantity: 500, unit: 'g', expiration_date: 365, price_per_unit: 4.00, use_first_score: 65 },
        { name: 'Chia Seeds', category: 'grains_pasta', location: 'pantry', quantity: 250, unit: 'g', expiration_date: 365, price_per_unit: 5.00, use_first_score: 60 },
        { name: 'Avocado', category: 'vegetables_fruits', location: 'fridge', quantity: 4, unit: 'pieces', expiration_date: 3, price_per_unit: 2.00, use_first_score: 85 },
        { name: 'Spinach', category: 'vegetables_fruits', location: 'fridge', quantity: 1, unit: 'bag', expiration_date: 4, price_per_unit: 2.50, use_first_score: 88 },
        { name: 'Almond Butter', category: 'fats_oils', location: 'pantry', quantity: 1, unit: 'jar', expiration_date: 90, price_per_unit: 8.00, use_first_score: 70 },
        { name: 'Coconut Oil', category: 'fats_oils', location: 'pantry', quantity: 1, unit: 'jar', expiration_date: 180, price_per_unit: 6.00, use_first_score: 65 },
        { name: 'Organic Berries', category: 'vegetables_fruits', location: 'fridge', quantity: 300, unit: 'g', expiration_date: 3, price_per_unit: 5.00, use_first_score: 95 },
      ],
    },
  },
  {
    id: '00000000-0000-0000-0000-000000000003',
    email: 'momofthree@holofridge.example',
    password: 'ExampleUser123!',
    username: 'momofthree',
    full_name: 'Sarah Johnson',
    avatar_url: 'https://i.pravatar.cc/150?img=33',
    bio: 'Mom of three sharing meal prep tips and family-friendly fridge organization!',
    personality: 'happy',
    fridge: {
      title: 'Family Fridge Essentials',
      description: 'Well-stocked family fridge with kid-friendly snacks, meal prep for the week, and all the essentials for busy weekdays.',
      image_url: 'https://images.unsplash.com/photo-1574269909862-7e1d70bb8078?w=800&h=600&fit=crop',
      items: [
        { name: 'Whole Milk', category: 'dairy_eggs', location: 'fridge', quantity: 2, unit: 'L', expiration_date: 5, price_per_unit: 2.50, use_first_score: 85 },
        { name: 'Chicken Breast', category: 'meat_fish_protein', location: 'fridge', quantity: 1, unit: 'kg', expiration_date: 2, price_per_unit: 8.00, use_first_score: 90 },
        { name: 'Pasta', category: 'grains_pasta', location: 'pantry', quantity: 500, unit: 'g', expiration_date: 365, price_per_unit: 1.50, use_first_score: 70 },
        { name: 'Bananas', category: 'vegetables_fruits', location: 'fridge', quantity: 6, unit: 'pieces', expiration_date: 5, price_per_unit: 2.00, use_first_score: 80 },
        { name: 'Yogurt', category: 'dairy_eggs', location: 'fridge', quantity: 8, unit: 'containers', expiration_date: 7, price_per_unit: 0.75, use_first_score: 75 },
        { name: 'Carrots', category: 'vegetables_fruits', location: 'fridge', quantity: 1, unit: 'kg', expiration_date: 10, price_per_unit: 1.50, use_first_score: 72 },
        { name: 'Ground Beef', category: 'meat_fish_protein', location: 'fridge', quantity: 500, unit: 'g', expiration_date: 2, price_per_unit: 6.00, use_first_score: 88 },
        { name: 'Cheese Slices', category: 'dairy_eggs', location: 'fridge', quantity: 20, unit: 'slices', expiration_date: 10, price_per_unit: 3.50, use_first_score: 78 },
        { name: 'Bread', category: 'grains_bakery', location: 'pantry', quantity: 2, unit: 'loaves', expiration_date: 5, price_per_unit: 2.00, use_first_score: 82 },
        { name: 'Apples', category: 'vegetables_fruits', location: 'fridge', quantity: 8, unit: 'pieces', expiration_date: 7, price_per_unit: 3.00, use_first_score: 77 },
      ],
    },
  },
  {
    id: '00000000-0000-0000-0000-000000000004',
    email: 'minimalistmike@holofridge.example',
    password: 'ExampleUser123!',
    username: 'minimalistmike',
    full_name: 'Michael Park',
    avatar_url: 'https://i.pravatar.cc/150?img=15',
    bio: 'Minimalist lifestyle advocate. Less is more!',
    personality: 'serious',
    fridge: {
      title: 'Minimalist & Modern',
      description: 'Clean, minimal fridge setup with only the essentials. Perfect for small spaces and mindful consumption.',
      image_url: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=800&h=600&fit=crop',
      items: [
        { name: 'Eggs', category: 'dairy_eggs', location: 'fridge', quantity: 6, unit: 'pieces', expiration_date: 10, price_per_unit: 2.50, use_first_score: 80 },
        { name: 'Rice', category: 'grains_pasta', location: 'pantry', quantity: 1, unit: 'kg', expiration_date: 365, price_per_unit: 3.00, use_first_score: 60 },
        { name: 'Broccoli', category: 'vegetables_fruits', location: 'fridge', quantity: 1, unit: 'head', expiration_date: 4, price_per_unit: 2.00, use_first_score: 85 },
        { name: 'Olive Oil', category: 'fats_oils', location: 'pantry', quantity: 1, unit: 'bottle', expiration_date: 365, price_per_unit: 8.00, use_first_score: 50 },
        { name: 'Chicken Thighs', category: 'meat_fish_protein', location: 'fridge', quantity: 400, unit: 'g', expiration_date: 2, price_per_unit: 5.00, use_first_score: 88 },
        { name: 'Onions', category: 'vegetables_fruits', location: 'pantry', quantity: 3, unit: 'pieces', expiration_date: 14, price_per_unit: 1.00, use_first_score: 70 },
        { name: 'Garlic', category: 'vegetables_fruits', location: 'pantry', quantity: 1, unit: 'bulb', expiration_date: 30, price_per_unit: 1.50, use_first_score: 75 },
        { name: 'Lentils', category: 'legumes_beans', location: 'pantry', quantity: 500, unit: 'g', expiration_date: 365, price_per_unit: 2.00, use_first_score: 65 },
      ],
    },
  },
  {
    id: '00000000-0000-0000-0000-000000000005',
    email: 'worldchef@holofridge.example',
    password: 'ExampleUser123!',
    username: 'worldchef',
    full_name: 'Priya Sharma',
    avatar_url: 'https://i.pravatar.cc/150?img=20',
    bio: 'International cuisine enthusiast. Exploring flavors from around the world!',
    personality: 'inspired',
    fridge: {
      title: 'International Flavors',
      description: 'A diverse collection of ingredients from around the world. Perfect for exploring new cuisines and flavors.',
      image_url: 'https://images.unsplash.com/photo-1606787619248-f301830a5a57?w=800&h=600&fit=crop',
      items: [
        { name: 'Curry Powder', category: 'spices_seasonings', location: 'pantry', quantity: 100, unit: 'g', expiration_date: 365, price_per_unit: 3.50, use_first_score: 70 },
        { name: 'Coconut Milk', category: 'canned_goods_jars', location: 'pantry', quantity: 400, unit: 'mL', expiration_date: 365, price_per_unit: 2.00, use_first_score: 75 },
        { name: 'Basmati Rice', category: 'grains_pasta', location: 'pantry', quantity: 1, unit: 'kg', expiration_date: 365, price_per_unit: 4.00, use_first_score: 65 },
        { name: 'Ginger', category: 'vegetables_fruits', location: 'fridge', quantity: 100, unit: 'g', expiration_date: 7, price_per_unit: 1.50, use_first_score: 80 },
        { name: 'Chickpeas', category: 'legumes_beans', location: 'pantry', quantity: 400, unit: 'g', expiration_date: 365, price_per_unit: 1.50, use_first_score: 72 },
        { name: 'Turmeric', category: 'spices_seasonings', location: 'pantry', quantity: 50, unit: 'g', expiration_date: 365, price_per_unit: 2.50, use_first_score: 68 },
        { name: 'Cilantro', category: 'vegetables_fruits', location: 'fridge', quantity: 1, unit: 'bunch', expiration_date: 3, price_per_unit: 1.00, use_first_score: 85 },
        { name: 'Lentils', category: 'legumes_beans', location: 'pantry', quantity: 500, unit: 'g', expiration_date: 365, price_per_unit: 2.00, use_first_score: 70 },
        { name: 'Cardamom', category: 'spices_seasonings', location: 'pantry', quantity: 25, unit: 'g', expiration_date: 365, price_per_unit: 4.00, use_first_score: 60 },
        { name: 'Paneer', category: 'dairy_eggs', location: 'fridge', quantity: 250, unit: 'g', expiration_date: 5, price_per_unit: 3.50, use_first_score: 82 },
      ],
    },
  },
];

async function seedExampleUsers() {
  console.log('🌱 Starting to seed example users...');

  for (const userData of EXAMPLE_USERS) {
    try {
      // Check if user already exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('id', userData.id)
        .single();

      if (existingUser) {
        console.log(`⏭️  User ${userData.username} already exists, skipping...`);
        continue;
      }

      // Create auth user using admin API
      // Note: Requires service role key for admin access
      try {
        const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
          id: userData.id,
          email: userData.email,
          password: userData.password,
          email_confirm: true,
        });

        if (authError) {
          // Check if user already exists (common error messages)
          const errorMsg = authError.message?.toLowerCase() || '';
          if (
            errorMsg.includes('already') ||
            errorMsg.includes('duplicate') ||
            errorMsg.includes('exists') ||
            errorMsg.includes('registered')
          ) {
            console.log(`ℹ️  Auth user ${userData.username} already exists, continuing...`);
          } else {
            console.error(`❌ Failed to create auth user ${userData.username}:`, authError);
            // Continue anyway - might be able to create profile
          }
        } else {
          console.log(`✅ Created auth user: ${userData.email}`);
        }
      } catch (error: any) {
        // Handle potential API differences or errors
        const errorMsg = error?.message?.toLowerCase() || '';
        if (
          errorMsg.includes('already') ||
          errorMsg.includes('duplicate') ||
          errorMsg.includes('exists')
        ) {
          console.log(`ℹ️  Auth user ${userData.username} already exists, continuing...`);
        } else {
          console.error(`❌ Error creating auth user ${userData.username}:`, error);
          console.log(`⚠️  Continuing to create profile - user may need to be created manually in Supabase dashboard`);
        }
      }

      // Create public user profile
      // Use ONLY columns from initial migration (001_initial_schema.sql)
      // These are the only columns guaranteed to exist:
      // id, email, full_name, avatar_url, created_at, updated_at
      const userProfileMinimal: any = {
        id: userData.id,
        email: userData.email,
        full_name: userData.full_name,
        avatar_url: userData.avatar_url,
      };

      const { error: userError } = await supabase.from('users').upsert(userProfileMinimal);

      if (userError) {
        console.error(`❌ Failed to create user profile ${userData.username}:`, userError);
        console.error(`   This means even the base schema (migration 001) is not applied correctly.`);
        console.error(`   Please check your Supabase connection and ensure the database is initialized.`);
        continue;
      }

      console.log(`✅ Created user profile: ${userData.full_name}`);

      // Create inventory items
      const expirationDate = new Date();
      const items = userData.fridge.items.map((item) => ({
        user_id: userData.id,
        name: item.name,
        category: item.category,
        location: item.location,
        quantity: item.quantity,
        unit: item.unit,
        expiration_date: new Date(expirationDate.getTime() + item.expiration_date * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        price_per_unit: item.price_per_unit,
        use_first_score: item.use_first_score,
      }));

      const { error: itemsError } = await supabase.from('inventory_items').insert(items);

      if (itemsError) {
        console.error(`❌ Failed to create inventory items for ${userData.username}:`, itemsError);
      }

      // Count categories
      const categories = new Set(items.map((item) => item.category));
      const categoriesCount = categories.size;

      // Try to create fridge share (will fail if migration 004 not applied)
      const { error: fridgeError } = await supabase.from('fridge_shares').upsert({
        user_id: userData.id,
        title: userData.fridge.title,
        description: userData.fridge.description,
        image_url: userData.fridge.image_url,
        items_count: items.length,
        categories_count: categoriesCount,
        shared_at: new Date(Date.now() - Math.random() * 5 * 24 * 60 * 60 * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      });

      if (fridgeError) {
        console.log(`⚠️  Fridge share table doesn't exist for ${userData.username} (migration 004 not applied)`);
        console.log(`   User and inventory created successfully, but feed won't work without fridge_shares table.`);
      } else {
        console.log(`✅ Created fridge share for: ${userData.full_name}`);
      }
      
      console.log(`✅ Completed example user: ${userData.full_name}`);
    } catch (error) {
      console.error(`❌ Error processing user ${userData.username}:`, error);
    }
  }

  console.log('✨ Finished seeding example users!');
}

// Run the seed script
seedExampleUsers()
  .then(() => {
    console.log('🎉 Seed script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('💥 Seed script failed:', error);
    process.exit(1);
  });

