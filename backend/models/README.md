# Database Models (Supabase Schema)

Since we're using Supabase, database schema is managed through Supabase SQL migrations.

You can document your table structures here or create helper files for type definitions.

## Recommended Tables:

### users
- id (uuid, primary key)
- email (text, unique)
- name (text)
- created_at (timestamp)
- updated_at (timestamp)

### transactions
- id (uuid, primary key)
- user_id (uuid, foreign key to users)
- amount (decimal)
- type (enum: 'income' or 'expense')
- category_id (uuid, foreign key to categories)
- description (text, nullable)
- date (date)
- created_at (timestamp)
- updated_at (timestamp)

### categories
- id (uuid, primary key)
- user_id (uuid, foreign key to users, nullable for default categories)
- name (text)
- type (enum: 'income' or 'expense')
- icon (text, nullable)
- color (text, nullable)
- is_default (boolean)
- created_at (timestamp)
- updated_at (timestamp)

### budgets (optional, for future)
- id (uuid, primary key)
- user_id (uuid, foreign key to users)
- category_id (uuid, foreign key to categories)
- amount (decimal)
- period (enum: 'monthly', 'yearly')
- start_date (date)
- end_date (date, nullable)
- created_at (timestamp)
- updated_at (timestamp)

You can create these tables in Supabase dashboard or through SQL migrations.
