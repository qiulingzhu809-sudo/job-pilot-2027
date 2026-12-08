import { env } from 'cloudflare:workers';

// Idempotent initialization for a fresh clone; never replace existing records.
const statements = [
  "CREATE TABLE IF NOT EXISTS `application_progress` (\n\t`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`user_id` text NOT NULL,\n\t`job_key` text NOT NULL,\n\t`status` text DEFAULT '关注' NOT NULL,\n\t`note` text DEFAULT '' NOT NULL,\n\t`updated_at` integer NOT NULL\n)",
  "CREATE UNIQUE INDEX IF NOT EXISTS `progress_user_job_idx` ON `application_progress` (`user_id`,`job_key`)",
  "CREATE TABLE IF NOT EXISTS `search_requests` (\n\t`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`user_id` text NOT NULL,\n\t`brief` text NOT NULL,\n\t`status` text DEFAULT '待处理' NOT NULL,\n\t`created_at` integer NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS `jobs` (\n\t`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`user_id` text NOT NULL,\n\t`company` text NOT NULL,\n\t`role` text NOT NULL,\n\t`company_type` text NOT NULL,\n\t`industry` text NOT NULL,\n\t`base_json` text NOT NULL,\n\t`track` text NOT NULL,\n\t`tags_json` text NOT NULL,\n\t`batch` text NOT NULL,\n\t`graduation_year` integer NOT NULL,\n\t`official_url` text NOT NULL,\n\t`apply_status` text NOT NULL,\n\t`remote_interview` text NOT NULL,\n\t`verified_at` text NOT NULL,\n\t`duplicate_check` text NOT NULL,\n\t`score_tenths` integer NOT NULL,\n\t`score_reason` text NOT NULL,\n\t`notes` text DEFAULT '' NOT NULL,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL\n)",
  "DROP INDEX IF EXISTS jobs_user_official_url_idx",
  "CREATE UNIQUE INDEX IF NOT EXISTS jobs_user_company_role_url_idx ON jobs (user_id, company, role, official_url)",
  "CREATE TABLE IF NOT EXISTS feed_sync_status (user_id TEXT PRIMARY KEY, payload TEXT NOT NULL)"
];
let pending: Promise<unknown> | undefined;
export async function ensureDatabase() {
  if (!pending) pending=env.DB.batch(statements.map(sql=>env.DB.prepare(sql))).catch(error=>{pending=undefined;throw error;});
  await pending;
}
