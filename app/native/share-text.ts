/**
 * Hand a piece of text to another Android app through its share intent.
 * Uses the application context with NEW_TASK so it works without an
 * Activity in hand; Android may still refuse to open an app over a locked
 * screen. Returns false when no app takes it or on a non-Android platform.
 */
import { Utils } from "@nativescript/core";

declare const android: any;
declare const global: any;

const TEXT_MIME_TYPE = "text/plain";

/** Share to one app by package name when it is installed, else let the phone offer its apps. */
export function shareText(text: string, preferredPackage?: string): boolean {
  if (!global.isAndroid) return false;
  try {
    const context = Utils.android.getApplicationContext();
    if (!context) return false;
    const intent = new android.content.Intent(android.content.Intent.ACTION_SEND);
    intent.setType(TEXT_MIME_TYPE);
    intent.putExtra(android.content.Intent.EXTRA_TEXT, text);
    intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
    if (preferredPackage) {
      intent.setPackage(preferredPackage);
      try {
        context.startActivity(intent);
        return true;
      } catch {
        intent.setPackage(null);
      }
    }
    const chooser = android.content.Intent.createChooser(intent, null);
    chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
    context.startActivity(chooser);
    return true;
  } catch (error) {
    console.warn(`share-text: could not share: ${error}`);
    return false;
  }
}
