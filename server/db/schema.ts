import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const projects = sqliteTable('projects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  architecture: text('architecture').notNull().default('rp2350-arm-s'),
  sysClockMhz: integer('sys_clock_mhz').notNull().default(150),
  presetId: text('preset_id'),
  nodeCount: integer('node_count').notNull().default(0),
  edgeCount: integer('edge_count').notNull().default(0),
  lastBuildStatus: text('last_build_status').notNull().default('never'),
  lastBuildAt: text('last_build_at'),
  uf2Path: text('uf2_path'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const presets = sqliteTable('presets', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  architecture: text('architecture').notNull().default('rp2350-arm-s'),
  graphJson: text('graph_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const pinRules = sqliteTable('pin_rules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gpio: integer('gpio').notNull(),
  peripheral: text('peripheral').notNull(),
  funcLabel: text('func_label').notNull(),
  exclusiveGroup: text('exclusive_group'),
  notes: text('notes').notNull().default(''),
});

export const buildHistory = sqliteTable('build_history', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  projectSlug: text('project_slug').notNull(),
  platform: text('platform').notNull(),
  status: text('status').notNull(),
  durationMs: integer('duration_ms').notNull().default(0),
  uf2Bytes: integer('uf2_bytes').notNull().default(0),
  logExcerpt: text('log_excerpt').notNull().default(''),
  createdAt: text('created_at').notNull(),
});
