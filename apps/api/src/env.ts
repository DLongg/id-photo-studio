import type { StaffRole } from "@id-photo/shared";

export interface Env {
  DB: D1Database;
  PHOTOS_BUCKET: R2Bucket;
  JWT_SECRET: string;
  MEDIA_SIGN_SECRET: string;
  CORS_ORIGIN?: string;
  WEBHOOK_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}

export interface StaffSession {
  id: string;
  username: string;
  displayName: string;
  role: StaffRole;
}

export interface AppVariables {
  staff: StaffSession;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
