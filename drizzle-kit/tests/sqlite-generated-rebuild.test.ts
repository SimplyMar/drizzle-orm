import { createClient } from '@libsql/client';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { expect, test } from 'vitest';
import {
	diffTestSchemasLibSQL,
	diffTestSchemasPushLibSQL,
	diffTestSchemasPushSqlite,
	diffTestSchemasSqlite,
} from './schemaDiffer';

const insertStatement = (sqlStatements: string[]) => {
	const statement = sqlStatements.find((it) => it.startsWith('INSERT INTO `__new_'));
	expect(statement).toBeDefined();
	return statement!;
};

const applySqliteStatements = (db: InstanceType<typeof Database>, statements: string[]) => {
	for (const statement of statements) {
		db.exec(statement);
	}
};

test('sqlite rebuild omits stored generated column from INSERT', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements: createSql } = await diffTestSchemasSqlite({}, from, []);
	const { sqlStatements } = await diffTestSchemasSqlite(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	const db = new Database(':memory:');
	applySqliteStatements(db, createSql);
	db.exec('INSERT INTO products(id, price, qty) VALUES (1, 10, 3);');
	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30 },
	]);
});

test('sqlite rebuild omits virtual generated column from INSERT', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};

	const { sqlStatements: createSql } = await diffTestSchemasSqlite({}, from, []);
	const { sqlStatements } = await diffTestSchemasSqlite(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	const db = new Database(':memory:');
	applySqliteStatements(db, createSql);
	db.exec('INSERT INTO products(id, price, qty) VALUES (1, 10, 3);');
	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30 },
	]);
});

test('sqlite rebuild omits both stored and virtual generated columns from INSERT', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			storedTotal: integer('stored_total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
			virtualTotal: integer('virtual_total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			storedTotal: integer('stored_total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
			virtualTotal: integer('virtual_total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};

	const { sqlStatements: createSql } = await diffTestSchemasSqlite({}, from, []);
	const { sqlStatements } = await diffTestSchemasSqlite(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	const db = new Database(':memory:');
	applySqliteStatements(db, createSql);
	db.exec('INSERT INTO products(id, price, qty) VALUES (1, 10, 3);');
	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, stored_total, virtual_total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, stored_total: 30, virtual_total: 30 },
	]);
});

test('sqlite rebuild with generated column and dropped column copies remaining writable columns', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			note: text('note'),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements: createSql } = await diffTestSchemasSqlite({}, from, []);
	const { sqlStatements } = await diffTestSchemasSqlite(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	const db = new Database(':memory:');
	applySqliteStatements(db, createSql);
	db.exec(`INSERT INTO products(id, price, qty, note) VALUES (1, 10, 3, 'keep');`);
	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30 },
	]);
});

test('sqlite rebuild with generated column and added generated column copies existing writable columns', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
			label: text('label').generatedAlwaysAs(sql`price || 'x'`, { mode: 'virtual' }),
		}),
	};

	const { sqlStatements: createSql } = await diffTestSchemasSqlite({}, from, []);
	const { sqlStatements } = await diffTestSchemasSqlite(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	const db = new Database(':memory:');
	applySqliteStatements(db, createSql);
	db.exec('INSERT INTO products(id, price, qty) VALUES (1, 10, 3);');
	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, total, label FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30, label: '10.0x' },
	]);
});

test('sqlite rebuild with renamed writable column and generated column copies renamed columns', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			quantity: integer('quantity').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * quantity`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements } = await diffTestSchemasSqlite(from, to, [
		'public.products.qty->public.products.quantity',
	]);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "quantity") SELECT "id", "price", "quantity" FROM `products`;',
	);
});

test('sqlite rebuild with renamed generated column omits generated column and preserves data', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			lineTotal: integer('line_total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements: createSql } = await diffTestSchemasSqlite({}, from, []);
	const { sqlStatements } = await diffTestSchemasSqlite(from, to, [
		'public.products.total->public.products.line_total',
	]);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	const db = new Database(':memory:');
	applySqliteStatements(db, createSql);
	db.exec('INSERT INTO products(id, price, qty) VALUES (1, 10, 3);');
	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, line_total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, line_total: 30 },
	]);
});

test('sqlite rebuild with generated column and added writable column omits generated column from INSERT', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			note: text('note'),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements } = await diffTestSchemasSqlite(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty", "note") SELECT "id", "price", "qty", "note" FROM `products`;',
	);
});

test('libsql rebuild omits stored generated column from INSERT', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey({ autoIncrement: true }),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey({ autoIncrement: false }),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements: createSql } = await diffTestSchemasLibSQL({}, from, []);
	const { sqlStatements } = await diffTestSchemasLibSQL(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	const db = new Database(':memory:');
	applySqliteStatements(db, createSql);
	db.exec('INSERT INTO products(id, price, qty) VALUES (1, 10, 3);');
	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30 },
	]);
});

test('libsql rebuild omits virtual generated column from INSERT', async () => {
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey({ autoIncrement: true }),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey({ autoIncrement: false }),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};

	const { sqlStatements } = await diffTestSchemasLibSQL(from, to, []);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);
});

test('sqlite push rebuild omits stored generated column from INSERT', async () => {
	const db = new Database(':memory:');
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements } = await diffTestSchemasPushSqlite(
		db,
		from,
		to,
		[],
		false,
		['INSERT INTO products(id, price, qty) VALUES (1, 10, 3);'],
	);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30 },
	]);
});

test('sqlite push rebuild omits virtual generated column from INSERT', async () => {
	const db = new Database(':memory:');
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey(),
			price: real('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'virtual' }),
		}),
	};

	const { sqlStatements } = await diffTestSchemasPushSqlite(
		db,
		from,
		to,
		[],
		false,
		['INSERT INTO products(id, price, qty) VALUES (1, 10, 3);'],
	);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	applySqliteStatements(db, sqlStatements);

	expect(db.prepare('SELECT id, price, qty, total FROM products').all()).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30 },
	]);
});

test('libsql push rebuild omits stored generated column from INSERT', async () => {
	const client = createClient({ url: ':memory:' });
	const from = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey({ autoIncrement: true }),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};
	const to = {
		products: sqliteTable('products', {
			id: integer('id').primaryKey({ autoIncrement: false }),
			price: integer('price').notNull(),
			qty: integer('qty').notNull(),
			total: integer('total').generatedAlwaysAs(sql`price * qty`, { mode: 'stored' }),
		}),
	};

	const { sqlStatements } = await diffTestSchemasPushLibSQL(
		client,
		from,
		to,
		[],
		false,
		['INSERT INTO products(id, price, qty) VALUES (1, 10, 3);'],
	);

	expect(insertStatement(sqlStatements)).toBe(
		'INSERT INTO `__new_products`("id", "price", "qty") SELECT "id", "price", "qty" FROM `products`;',
	);

	for (const statement of sqlStatements) {
		await client.execute(statement);
	}

	const rows = await client.execute('SELECT id, price, qty, total FROM products');
	expect(rows.rows).toStrictEqual([
		{ id: 1, price: 10, qty: 3, total: 30 },
	]);
});
