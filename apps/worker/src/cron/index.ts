// Các job định kỳ. Hiện chỉ là khung; logic thật thêm ở giai đoạn 6 (sinh bài) và 9 (thông báo).

export const CRON_GENERATE_DAILY = "0 17 * * *"; // 00:00 VN
export const CRON_EVENING_REMINDER = "0 13 * * *"; // 20:00 VN
export const CRON_REFRESH_ZALO_TOKEN = "0 */12 * * *";

export async function runScheduled(cron: string, _env: Env): Promise<void> {
  switch (cron) {
    case CRON_GENERATE_DAILY:
      console.log("[cron] generate-daily: chưa triển khai");
      return;
    case CRON_EVENING_REMINDER:
      console.log("[cron] evening-reminder: chưa triển khai");
      return;
    case CRON_REFRESH_ZALO_TOKEN:
      console.log("[cron] refresh-zalo-token: chưa triển khai");
      return;
    default:
      console.warn(`[cron] không nhận ra lịch: ${cron}`);
  }
}
