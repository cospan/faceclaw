/**
 * Hand a piece of text to another Android app through its share intent, as a
 * notification the user taps. Android blocks an app with no visible screen
 * from opening another app (and a locked phone cannot show one anyway), but
 * it lets the tap on a notification do it.
 */
import { Utils } from "@nativescript/core";

declare const android: any;
declare const global: any;

const TEXT_MIME_TYPE = "text/plain";
const CHANNEL_ID = "faceclaw-share";
const CHANNEL_NAME = "Notes to send";
const NOTIFICATION_ID = 7301;
const REQUEST_CODE = 7301;
const NOTIFICATION_TITLE = "Note ready to send";
const NOTIFICATION_PREVIEW_CHARS = 80;

/**
 * How it went: the notification is up, notifications are switched off for the
 * app, or it could not be posted. "Posted" is all it can know: the share
 * happens only when the user taps.
 */
export type ShareResult = "posted" | "disabled" | "failed";

function isInstalled(context: any, packageName: string): boolean {
  try {
    return context.getPackageManager().getLaunchIntentForPackage(packageName) !== null;
  } catch {
    return false;
  }
}

/** Post a notification that shares the text to one app by package name (else the phone's app chooser) when tapped. */
export function queueShare(text: string, title: string, preferredPackage: string, appLabel: string): ShareResult {
  if (!global.isAndroid) return "failed";
  try {
    const context = Utils.android.getApplicationContext();
    if (!context) return "failed";
    const manager = context.getSystemService(android.content.Context.NOTIFICATION_SERVICE);
    if (!manager.areNotificationsEnabled()) return "disabled";
    manager.createNotificationChannel(
      new android.app.NotificationChannel(CHANNEL_ID, CHANNEL_NAME, android.app.NotificationManager.IMPORTANCE_DEFAULT),
    );

    const send = new android.content.Intent(android.content.Intent.ACTION_SEND);
    send.setType(TEXT_MIME_TYPE);
    send.putExtra(android.content.Intent.EXTRA_TEXT, text);
    if (title) send.putExtra(android.content.Intent.EXTRA_SUBJECT, title);
    let target = send;
    if (isInstalled(context, preferredPackage)) send.setPackage(preferredPackage);
    else target = android.content.Intent.createChooser(send, null);
    const flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE;
    const tap = android.app.PendingIntent.getActivity(context, REQUEST_CODE, target, flags);

    const preview = text.trim().replace(/\s+/g, " ").slice(0, NOTIFICATION_PREVIEW_CHARS);
    const notification = new android.app.Notification.Builder(context, CHANNEL_ID)
      .setSmallIcon(context.getApplicationInfo().icon)
      .setContentTitle(`${NOTIFICATION_TITLE}: tap to send to ${appLabel}`)
      .setContentText(preview)
      .setContentIntent(tap)
      .setAutoCancel(true)
      .build();
    manager.notify(NOTIFICATION_ID, notification);
    return "posted";
  } catch (error) {
    console.warn(`share-text: could not post: ${error}`);
    return "failed";
  }
}
