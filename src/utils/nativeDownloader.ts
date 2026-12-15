import {
  NativeModules,
  PermissionsAndroid,
  Platform,
  ToastAndroid,
} from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import AsyncStorage from "@react-native-async-storage/async-storage";

const DOWNLOADS_DIR_URI_KEY = "@mm_downloads_dir_uri";

export interface DownloadFilePayload {
  requestId: string;
  filename?: string;
  mimeType?: string;
  base64: string;
}

export interface DownloadFileResult {
  requestId: string;
  ok: boolean;
  savedTo?: "downloads" | "shared";
  filename: string;
  error?: string;
}

function sanitizeFilename(rawFilename?: string, fallback = "document.pdf"): string {
  const raw =
    typeof rawFilename === "string" && rawFilename.trim()
      ? rawFilename.trim()
      : fallback;
  return raw.replace(/[/\\?%*:|"<>]/g, "_") || fallback;
}

function inferMimeType(filename: string, providedMime?: string): string {
  const cleanProvided =
    typeof providedMime === "string"
      ? providedMime.split(";")[0].trim().toLowerCase()
      : "";
  if (cleanProvided && cleanProvided !== "application/octet-stream") {
    return cleanProvided;
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".txt")) return "text/plain";
  if (lower.endsWith(".doc")) return "application/msword";
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (lower.endsWith(".xls")) return "application/vnd.ms-excel";
  if (lower.endsWith(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (lower.endsWith(".zip")) return "application/zip";
  return cleanProvided || "application/octet-stream";
}

function stripBase64Prefix(base64: string): string {
  const trimmed = (base64 || "").trim();
  const commaIdx = trimmed.indexOf(",");
  if (trimmed.startsWith("data:") && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1);
  }
  return trimmed;
}

function stripFileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot > 0) {
    return filename.slice(0, lastDot);
  }
  return filename;
}

async function writeToCacheAndShare(
  safeFilename: string,
  mimeType: string,
  cleanBase64: string,
): Promise<boolean> {
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!baseDir) {
    throw new Error("No writable app cache directory available");
  }
  const cacheUri = `${baseDir}${safeFilename}`;
  await FileSystem.writeAsStringAsync(cacheUri, cleanBase64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    return false;
  }

  await Sharing.shareAsync(cacheUri, {
    mimeType,
    dialogTitle: safeFilename,
    UTI: mimeType === "application/pdf" ? "com.adobe.pdf" : undefined,
  });
  return true;
}

async function saveOnAndroidWithSaf(
  safeFilename: string,
  mimeType: string,
  cleanBase64: string,
): Promise<"downloads" | "shared"> {
  const { StorageAccessFramework } = FileSystem;
  let dirUri = await AsyncStorage.getItem(DOWNLOADS_DIR_URI_KEY);

  if (!dirUri) {
    let initialUri: string | undefined;
    try {
      initialUri = StorageAccessFramework.getUriForDirectoryInRoot("Download");
    } catch {
      initialUri = undefined;
    }

    const permissions = initialUri
      ? await StorageAccessFramework.requestDirectoryPermissionsAsync(initialUri)
      : await StorageAccessFramework.requestDirectoryPermissionsAsync();

    if (!permissions.granted || !permissions.directoryUri) {
      await writeToCacheAndShare(safeFilename, mimeType, cleanBase64);
      return "shared";
    }

    dirUri = permissions.directoryUri;
    await AsyncStorage.setItem(DOWNLOADS_DIR_URI_KEY, dirUri);
  }

  try {
    // SAF createFileAsync expects the file name without extension because Android appends it from mimeType
    const safBaseName = stripFileExtension(safeFilename);
    const fileUri = await StorageAccessFramework.createFileAsync(
      dirUri,
      safBaseName,
      mimeType,
    );
    await FileSystem.writeAsStringAsync(fileUri, cleanBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    ToastAndroid.show(`Saved to Downloads: ${safeFilename}`, ToastAndroid.LONG);
    return "downloads";
  } catch {
    // Persisted SAF URI may have been revoked or inaccessible; clear it and fall back to Share sheet
    await AsyncStorage.removeItem(DOWNLOADS_DIR_URI_KEY).catch(() => {});
    await writeToCacheAndShare(safeFilename, mimeType, cleanBase64);
    return "shared";
  }
}

async function requestAndroidNotificationPermissionIfNeeded(): Promise<void> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) return;
  try {
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!permission) return;
    const alreadyGranted = await PermissionsAndroid.check(permission);
    if (!alreadyGranted) {
      await PermissionsAndroid.request(permission);
    }
  } catch {
    // Notifications are optional; never block saving the file
  }
}

async function ensureLegacyStoragePermission(): Promise<boolean> {
  if (Platform.OS !== "android" || Number(Platform.Version) > 28) return true;
  try {
    const permission = PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE;
    if (!permission) return false;
    const alreadyGranted = await PermissionsAndroid.check(permission);
    if (alreadyGranted) return true;
    const status = await PermissionsAndroid.request(permission);
    return status === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

async function trySaveDirectlyOnAndroid(
  safeFilename: string,
  mimeType: string,
  cleanBase64: string,
): Promise<{ filename: string } | null> {
  const directDownload = NativeModules.DirectDownload as
    | {
        saveToDownloads: (
          filename: string,
          mimeType: string,
          base64Data: string,
        ) => Promise<{ uri: string; filename?: string; savedTo?: string }>;
      }
    | undefined;

  if (!directDownload?.saveToDownloads) {
    return null;
  }

  await requestAndroidNotificationPermissionIfNeeded();

  if (Number(Platform.Version) <= 28) {
    const granted = await ensureLegacyStoragePermission();
    if (!granted) {
      return null;
    }
  }

  const res = await directDownload.saveToDownloads(
    safeFilename,
    mimeType,
    cleanBase64,
  );
  const finalFilename = res?.filename || safeFilename;
  ToastAndroid.show(`Saved to Downloads: ${finalFilename}`, ToastAndroid.LONG);
  return { filename: finalFilename };
}

/**
 * Saves a base64-encoded file received from the WebView into device Downloads (Android MediaStore / SAF)
 * or opens the native Share / Save to Files sheet (iOS & Android fallback).
 */
export async function saveBase64FileToDevice(
  payload: DownloadFilePayload,
): Promise<DownloadFileResult> {
  const safeFilename = sanitizeFilename(payload?.filename, "document.pdf");
  const requestId = payload?.requestId || "";

  try {
    const cleanBase64 = stripBase64Prefix(payload?.base64 || "");
    if (!cleanBase64) {
      return {
        requestId,
        ok: false,
        filename: safeFilename,
        error: "Empty file payload",
      };
    }

    const mimeType = inferMimeType(safeFilename, payload?.mimeType);

    if (Platform.OS === "android") {
      try {
        const directResult = await trySaveDirectlyOnAndroid(
          safeFilename,
          mimeType,
          cleanBase64,
        );
        if (directResult) {
          return {
            requestId,
            ok: true,
            savedTo: "downloads",
            filename: directResult.filename,
          };
        }
      } catch {
        // Fall through to SAF / Share fallback
      }

      const savedTo = await saveOnAndroidWithSaf(
        safeFilename,
        mimeType,
        cleanBase64,
      );
      return {
        requestId,
        ok: true,
        savedTo,
        filename: safeFilename,
      };
    }

    await writeToCacheAndShare(safeFilename, mimeType, cleanBase64);
    return {
      requestId,
      ok: true,
      savedTo: "shared",
      filename: safeFilename,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save file on device";
    return {
      requestId,
      ok: false,
      filename: safeFilename,
      error: message,
    };
  }
}
