import { Platform, ToastAndroid } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DOWNLOADS_DIR_URI_KEY = '@mm_downloads_dir_uri';

export interface NativeDownloadPayload {
  requestId?: string;
  filename?: string;
  mimeType?: string;
  base64?: string;
}

export interface NativeDownloadResult {
  requestId?: string;
  ok: boolean;
  savedTo: 'downloads' | 'shared';
  filename: string;
  error?: string;
}

function sanitizeFilename(raw?: string): string {
  const trimmed = typeof raw === 'string' && raw.trim() ? raw.trim() : 'document.pdf';
  return trimmed.replace(/[/\\?%*:|"<>]/g, '_').slice(0, 180) || 'document.pdf';
}

function stripExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  return dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
}

async function shareFromCache(
  safeFilename: string,
  cleanBase64: string,
  mimeType: string,
): Promise<void> {
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!baseDir) {
    throw new Error('No writable cache directory available');
  }
  const cacheUri = `${baseDir}${safeFilename}`;
  await FileSystem.writeAsStringAsync(cacheUri, cleanBase64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device');
  }

  await Sharing.shareAsync(cacheUri, {
    mimeType,
    dialogTitle: safeFilename,
  });
}

async function saveToAndroidDownloadsSAF(
  dirUri: string,
  safeFilename: string,
  cleanBase64: string,
  mimeType: string,
): Promise<void> {
  const baseName = stripExtension(safeFilename);
  const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
    dirUri,
    baseName,
    mimeType,
  );
  await FileSystem.writeAsStringAsync(fileUri, cleanBase64, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

export async function saveBase64FileToDevice(
  payload: NativeDownloadPayload,
): Promise<NativeDownloadResult> {
  const requestId = payload?.requestId;
  const safeFilename = sanitizeFilename(payload?.filename);
  const mimeType =
    typeof payload?.mimeType === 'string' && payload.mimeType.trim()
      ? payload.mimeType.split(';')[0].trim()
      : 'application/pdf';

  const rawBase64 = typeof payload?.base64 === 'string' ? payload.base64.trim() : '';
  const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;

  if (!cleanBase64) {
    return {
      requestId,
      ok: false,
      savedTo: 'downloads',
      filename: safeFilename,
      error: 'Empty file payload received',
    };
  }

  // Android: Save directly into the user's Downloads folder via SAF (persisted URI)
  if (Platform.OS === 'android') {
    try {
      let dirUri = await AsyncStorage.getItem(DOWNLOADS_DIR_URI_KEY);

      if (dirUri) {
        try {
          await saveToAndroidDownloadsSAF(dirUri, safeFilename, cleanBase64, mimeType);
          ToastAndroid.show(`Saved to Downloads: ${safeFilename}`, ToastAndroid.LONG);
          return { requestId, ok: true, savedTo: 'downloads', filename: safeFilename };
        } catch {
          // Stored permission may have been revoked; clear and re-request once
          await AsyncStorage.removeItem(DOWNLOADS_DIR_URI_KEY);
          dirUri = null;
        }
      }

      if (!dirUri) {
        let initialUri: string | undefined;
        try {
          initialUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download');
        } catch {
          initialUri = undefined;
        }

        const permissions =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(initialUri);

        if (permissions.granted && permissions.directoryUri) {
          await AsyncStorage.setItem(DOWNLOADS_DIR_URI_KEY, permissions.directoryUri);
          await saveToAndroidDownloadsSAF(
            permissions.directoryUri,
            safeFilename,
            cleanBase64,
            mimeType,
          );
          ToastAndroid.show(`Saved to Downloads: ${safeFilename}`, ToastAndroid.LONG);
          return { requestId, ok: true, savedTo: 'downloads', filename: safeFilename };
        }
      }
    } catch (err) {
      console.warn('[NativeDownloader] SAF save failed, falling back to share:', err);
    }

    // Fallback on Android if user cancelled folder picker or SAF failed
    try {
      await shareFromCache(safeFilename, cleanBase64, mimeType);
      return { requestId, ok: true, savedTo: 'shared', filename: safeFilename };
    } catch (err: any) {
      return {
        requestId,
        ok: false,
        savedTo: 'shared',
        filename: safeFilename,
        error: err?.message || 'Failed to save file on device',
      };
    }
  }

  // iOS: Write to cache and open native Share / "Save to Files" sheet
  try {
    await shareFromCache(safeFilename, cleanBase64, mimeType);
    return { requestId, ok: true, savedTo: 'shared', filename: safeFilename };
  } catch (err: any) {
    return {
      requestId,
      ok: false,
      savedTo: 'shared',
      filename: safeFilename,
      error: err?.message || 'Failed to save file on iOS',
    };
  }
}
