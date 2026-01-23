# @openflare/d1

Portable D1 Database - run Cloudflare D1 anywhere. This package provides a D1-compatible SQLite database implementation using better-sqlite3.

## Installation

```bash
npm install @openflare/d1
```

## Basic Usage

```typescript
import { createD1Database } from '@openflare/d1';

// Create an in-memory database
const db = createD1Database();

// Or create a persistent database
const db = createD1Database('./data.db');

// Execute schema
await db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE
  )
`);

// Prepared statements with parameter binding
const stmt = db.prepare('INSERT INTO users (name, email) VALUES (?, ?)');
await stmt.bind('Alice', 'alice@example.com').run();

// Query data
const users = await db.prepare('SELECT * FROM users').all();
console.log(users.results);
// [{ id: 1, name: 'Alice', email: 'alice@example.com' }]
```

## API Overview

### D1Database

- `prepare(sql)` - Create a prepared statement
- `batch(statements)` - Execute multiple statements in a transaction
- `exec(sql)` - Execute raw SQL (multiple statements)
- `dump()` - Export database as ArrayBuffer

### D1PreparedStatement

- `bind(...values)` - Bind parameters to the statement
- `first(column?)` - Get the first row or specific column
- `run()` - Execute the statement and return metadata
- `all()` - Get all matching rows
- `raw()` - Get rows as arrays instead of objects

## Batch Operations

Execute multiple statements atomically in a single transaction:

```typescript
const results = await db.batch([
  db.prepare('INSERT INTO users (name) VALUES (?)').bind('Bob'),
  db.prepare('INSERT INTO users (name) VALUES (?)').bind('Charlie'),
  db.prepare('SELECT COUNT(*) as count FROM users'),
]);

console.log(results[2].results[0].count); // 3
```

## Query Results

All queries return a `D1Result` object:

```typescript
interface D1Result<T> {
  results: T[];        // Array of matching rows
  success: boolean;    // Whether the query succeeded
  meta: {
    duration: number;      // Query duration in ms
    rows_read: number;     // Number of rows read
    rows_written: number;  // Number of rows written
    changes: number;       // Number of rows changed
    last_row_id: number;   // Last inserted row ID
  };
}
```

## Prepared Statement Cache

The database automatically caches prepared statements for improved performance:

```typescript
// Create with custom cache size
const db = createD1Database(':memory:', { cacheSize: 200 });

// Get cache statistics
const stats = db.getCacheStats();
console.log(stats);
// { size: 5, maxSize: 200, entries: [...] }

// Clear the cache (useful after schema changes)
db.clearCache();
```

## Documentation

For full documentation, visit [openflare.dev/docs/d1](https://openflare.dev/docs/d1).

## License

MIT
