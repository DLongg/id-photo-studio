import type { Env } from "../env.js";

export type NotificationEventType =
  | "ORDER_CREATED"
  | "PHOTO_RESUBMITTED"
  | "PAYMENT_REPORTED";

export interface NotificationEvent {
  type: NotificationEventType;
  orderCode: string;
  versionNumber?: number;
}

export interface NotificationProvider {
  send(event: NotificationEvent): Promise<void>;
}

function formatNotificationText(event: NotificationEvent): string {
  switch (event.type) {
    case "ORDER_CREATED":
      return `[ID Photo Studio] Đơn mới ${event.orderCode} đang chờ kiểm duyệt ảnh.`;
    case "PHOTO_RESUBMITTED":
      return `[ID Photo Studio] Đơn ${event.orderCode} vừa gửi bản ảnh sửa v${event.versionNumber ?? "?"} chờ duyệt.`;
    case "PAYMENT_REPORTED":
      return `[ID Photo Studio] Khách báo đã chuyển khoản cho đơn ${event.orderCode}. Vui lòng đối soát trước khi in.`;
  }
}

export class ConsoleNotificationProvider implements NotificationProvider {
  async send(event: NotificationEvent): Promise<void> {
    console.log(`[notify] ${formatNotificationText(event)}`);
  }
}

export class TelegramNotificationProvider implements NotificationProvider {
  private readonly botToken: string;
  private readonly chatId: string;

  constructor(botToken: string, chatId: string) {
    this.botToken = botToken;
    this.chatId = chatId;
  }

  async send(event: NotificationEvent): Promise<void> {
    const url = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: this.chatId,
        text: formatNotificationText(event),
      }),
    });
    if (!res.ok) {
      console.error(`[notify:telegram] Failed with status ${res.status} for ${event.orderCode}`);
    }
  }
}

export function createNotificationProvider(env: Env): NotificationProvider {
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    return new TelegramNotificationProvider(
      env.TELEGRAM_BOT_TOKEN,
      env.TELEGRAM_CHAT_ID
    );
  }
  return new ConsoleNotificationProvider();
}

export interface WaitUntilContext {
  waitUntil(promise: Promise<unknown>): void;
}

export function dispatchNotification(
  executionCtx: WaitUntilContext | undefined,
  env: Env,
  event: NotificationEvent
): void {
  const provider = createNotificationProvider(env);
  const task = provider.send(event).catch((err) => {
    console.error(`[notify] Error sending ${event.type} for ${event.orderCode}:`, err);
  });

  if (executionCtx && typeof executionCtx.waitUntil === "function") {
    executionCtx.waitUntil(task);
  }
}
