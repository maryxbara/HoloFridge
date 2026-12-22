/**
 * Check Database Schema
 * Diagnostic script to verify which columns exist in the users table
 */

import { supabase } from '../config/supabase.js';

async function checkSchema() {
  try {
    // Check Supabase connection
    const { data: healthCheck, error: healthError } = await supabase
      .from('users')
      .select('id')
      .limit(1);

    if (healthError) {
      console.error('❌ Cannot connect to Supabase:', healthError);
      return;
    }

    // Try to query a user with all expected columns
    const { data: userWithAllColumns, error: allColumnsError } = await supabase
      .from('users')
      .select('id, email, username, full_name, avatar_url, bio, is_public, personality, is_example_user')
      .limit(1);

    if (allColumnsError) {
      console.log('\n⚠️  Some columns are missing:');
      console.log('Error:', allColumnsError.message);
      console.log('Code:', (allColumnsError as any)?.code);
    }

    // Try with minimal columns (from initial migration)
    const { data: userMinimal, error: minimalError } = await supabase
      .from('users')
      .select('id, email, full_name, avatar_url')
      .limit(1);

    if (!minimalError) {
      console.log('✅ Basic users table exists with initial migration columns');
    }

    // Try each optional column separately
    const columnsToCheck = ['username', 'bio', 'is_public', 'personality', 'is_example_user'];
    const existingColumns = ['id', 'email', 'full_name', 'avatar_url', 'created_at', 'updated_at'];
    
    for (const col of columnsToCheck) {
      const { data, error } = await supabase
        .from('users')
        .select(`id, ${col}`)
        .limit(1);

      if (!error) {
        existingColumns.push(col);
        console.log(`✅ Column '${col}' exists`);
      } else {
        console.log(`❌ Column '${col}' missing`);
      }
    }

    console.log('\n📊 Summary:');
    console.log('Existing columns:', existingColumns.join(', '));
    console.log('Missing columns:', columnsToCheck.filter(col => !existingColumns.includes(col)).join(', '));
    
    console.log('\n💡 Next steps:');
    if (columnsToCheck.some(col => !existingColumns.includes(col))) {
      console.log('   Migrations need to be applied. Run migrations in Supabase dashboard or via CLI.');
      console.log('   Missing migrations:');
      if (!existingColumns.includes('username') || !existingColumns.includes('bio') || !existingColumns.includes('is_public')) {
        console.log('   - 003_privacy_and_social.sql');
      }
      if (!existingColumns.includes('personality') || !existingColumns.includes('is_example_user')) {
        console.log('   - 006_user_messaging.sql');
      }
    }

  } catch (error: any) {
    console.error('❌ Schema check failed:', error);
  }
}

checkSchema()
  .then(() => {
    console.log('✅ Schema check completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('💥 Schema check error:', error);
    process.exit(1);
  });

