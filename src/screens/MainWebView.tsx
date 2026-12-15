import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  StyleSheet,
  View,
  BackHandler,
  ToastAndroid,
  Platform,
  Linking,
  Image,
  Animated,
} from "react-native";
import { WebView, type WebViewNavigation } from "react-native-webview";
import { useNetInfo } from "@react-native-community/netinfo";
import { THEME } from "../constants/theme";
import { APP_CONFIG } from "../config/appConfig";
import { ProgressBar } from "../components/ProgressBar";
import { OfflineView } from "../components/OfflineView";
import { saveBase64FileToDevice } from "../utils/nativeDownloader";

// React 19 JSX compatibility cast for third-party native components
const SafeWebView = WebView as unknown as React.ComponentType<any>;

interface MainWebViewProps {
  onThemeChange?: (isDark: boolean) => void;
}

const INJECTED_PRELOAD_DOWNLOAD_BRIDGE_SCRIPT = `
(function() {
  window.__MM_NATIVE_DOWNLOAD__ = true;

  if (window.__MM_BLOB_INTERCEPTOR__) return;
  window.__MM_BLOB_INTERCEPTOR__ = true;

  function postNativeDownload(filename, mimeType, base64) {
    if (!window.ReactNativeWebView || !window.ReactNativeWebView.postMessage) {
      return false;
    }
    var requestId = 'wv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'DOWNLOAD_FILE',
      requestId: requestId,
      filename: filename,
      mimeType: mimeType,
      base64: base64
    }));
    return true;
  }

  function inferMimeFromName(filename, fallback) {
    var lower = (filename || '').toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.csv')) return 'text/csv';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.json')) return 'application/json';
    return fallback || 'application/octet-stream';
  }

  function handleInterceptedAnchor(anchor) {
    try {
      if (!anchor || anchor.__mmBypassIntercept) return false;
      var href = anchor.getAttribute('href') || anchor.href || '';
      if (!href) return false;

      var isBlob = href.indexOf('blob:') === 0;
      var isData = href.indexOf('data:') === 0;
      if (!isBlob && !isData) return false;

      var hasDownloadAttr = anchor.hasAttribute('download') || Boolean(anchor.download);
      var isPdfData = href.indexOf('data:application/pdf') === 0;
      if (!hasDownloadAttr && !isPdfData) return false;

      var filename = anchor.download || anchor.getAttribute('download') || (isPdfData ? 'document.pdf' : 'download');

      if (isData && href.indexOf(';base64,') !== -1) {
        var commaIdx = href.indexOf(',');
        var header = href.slice(5, commaIdx);
        var semiIdx = header.indexOf(';');
        var mimeType = semiIdx !== -1 ? header.slice(0, semiIdx) : inferMimeFromName(filename);
        var base64 = href.slice(commaIdx + 1);
        return postNativeDownload(filename, mimeType, base64);
      }

      fetch(href)
        .then(function(res) { return res.blob(); })
        .then(function(blob) {
          var reader = new FileReader();
          reader.onloadend = function() {
            var resStr = typeof reader.result === 'string' ? reader.result : '';
            var b64 = resStr.indexOf(',') !== -1 ? resStr.split(',').pop() : resStr;
            if (b64) {
              var mime = blob.type || inferMimeFromName(filename);
              postNativeDownload(filename, mime, b64);
            }
          };
          reader.readAsDataURL(blob);
        })
        .catch(function() {});

      return true;
    } catch (e) {
      return false;
    }
  }

  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function() {
    if (handleInterceptedAnchor(this)) {
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  var origDispatchEvent = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function(event) {
    if (
      typeof HTMLAnchorElement !== 'undefined' &&
      this instanceof HTMLAnchorElement &&
      event &&
      event.type === 'click'
    ) {
      if (handleInterceptedAnchor(this)) {
        return false;
      }
    }
    return origDispatchEvent.apply(this, arguments);
  };
})();
true;
`;

const INJECTED_THEME_AND_LAYOUT_SCRIPT = `
(function() {
  window.__MM_NATIVE_DOWNLOAD__ = true;

  function checkAndNotifyTheme() {
    var isDark = document.documentElement.classList.contains('dark') ||
                 document.body.classList.contains('dark') ||
                 document.documentElement.getAttribute('data-theme') === 'dark';
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'THEME_CHANGE', isDark: isDark }));
    }
  }

  function ensureBottomNavSpacing() {
    try {
      if (document.getElementById('mm-rn-bottom-spacing')) return;
      var style = document.createElement('style');
      style.id = 'mm-rn-bottom-spacing';
      style.textContent = '@media (max-width: 767px) { .app-shell > main > div { padding-bottom: calc(112px + env(safe-area-inset-bottom, 0px)) !important; } }';
      (document.head || document.documentElement).appendChild(style);
    } catch (e) {}
  }

  // Initial check
  checkAndNotifyTheme();
  ensureBottomNavSpacing();

  // Observe theme class changes on <html> and <body>
  try {
    var observer = new MutationObserver(checkAndNotifyTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    if (document.body) {
      observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    }
  } catch (e) {}
})();
true;
`;

export const MainWebView: React.FC<MainWebViewProps> = ({ onThemeChange }) => {
  const webViewRef = useRef<any>(null);
  const netInfo = useNetInfo();

  const [canGoBack, setCanGoBack] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [hasNetworkError, setHasNetworkError] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  const splashFade = useRef(new Animated.Value(1)).current;
  const lastBackPressTime = useRef<number>(0);

  const dismissInitialSplash = useCallback(() => {
    Animated.timing(splashFade, {
      toValue: 0,
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      setInitialLoading(false);
    });
  }, [splashFade]);

  // Safety fallback: dismiss splash after 2.5s even if slow network
  useEffect(() => {
    const timer = setTimeout(() => {
      dismissInitialSplash();
    }, 2500);
    return () => clearTimeout(timer);
  }, [dismissInitialSplash]);

  // 1. Android Hardware Back Button Handling
  useEffect(() => {
    if (Platform.OS !== "android") return;

    const onBackPress = () => {
      if (canGoBack && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }

      // Root level double-tap to exit
      const now = Date.now();
      if (now - lastBackPressTime.current < APP_CONFIG.exitToastThresholdMs) {
        BackHandler.exitApp();
        return true;
      }

      lastBackPressTime.current = now;
      ToastAndroid.show(APP_CONFIG.exitToastMessage, ToastAndroid.SHORT);
      return true;
    };

    const backHandlerSubscription = BackHandler.addEventListener(
      "hardwareBackPress",
      onBackPress,
    );

    return () => backHandlerSubscription.remove();
  }, [canGoBack]);

  // 2. Network connectivity check
  const isOffline =
    netInfo.isConnected === false ||
    (netInfo.isInternetReachable === false && hasNetworkError);

  const handleRetry = useCallback(() => {
    setIsRetrying(true);
    setHasNetworkError(false);

    setTimeout(() => {
      if (webViewRef.current) {
        webViewRef.current.reload();
      }
      setIsRetrying(false);
    }, 800);
  }, []);

  // 3. Intercept external links (tel, mailto, whatsapp, maps)
  const handleShouldStartLoad = (request: { url: string }) => {
    const { url } = request;

    // Handle deep link schemes
    const isExternalScheme = APP_CONFIG.externalSchemes.some((scheme) =>
      url.startsWith(scheme),
    );

    if (isExternalScheme) {
      Linking.canOpenURL(url).then((supported) => {
        if (supported) {
          Linking.openURL(url);
        }
      });
      return false; // Prevent WebView from trying to navigate to external protocol
    }

    return true;
  };

  // 4. Navigation state update
  const handleNavigationStateChange = (navState: WebViewNavigation) => {
    setCanGoBack(navState.canGoBack);
    setIsLoading(navState.loading);
  };

  // 5. Handle messages from webview (e.g. theme sync, native file downloads)
  const handleMessage = (event: any) => {
    try {
      const payload = JSON.parse(event.nativeEvent?.data);
      if (
        payload?.type === "THEME_CHANGE" &&
        typeof payload.isDark === "boolean"
      ) {
        onThemeChange?.(payload.isDark);
        return;
      }

      if (payload?.type === "DOWNLOAD_FILE") {
        void saveBase64FileToDevice(payload).then((result) => {
          const resultJson = JSON.stringify(result);
          webViewRef.current?.injectJavaScript(`
            (function() {
              try {
                window.dispatchEvent(new CustomEvent('mm-native-download-result', { detail: ${resultJson} }));
              } catch (e) {}
            })();
            true;
          `);
        });
      }
    } catch {
      // Ignore non-JSON messages
    }
  };

  if (isOffline) {
    return <OfflineView onRetry={handleRetry} isRetrying={isRetrying} />;
  }

  return (
    <View style={styles.container}>
      <ProgressBar progress={loadProgress} visible={isLoading} />

      <SafeWebView
        ref={webViewRef}
        source={{ uri: APP_CONFIG.defaultUrl }}
        style={styles.webView}
        // User agent & identity
        applicationNameForUserAgent="MasjidManager/1.0.0"
        // Storage & Session Persistence
        domStorageEnabled={true}
        javaScriptEnabled={true}
        sharedCookiesEnabled={true}
        thirdPartyCookiesEnabled={true}
        cacheEnabled={true}
        cacheMode="LOAD_DEFAULT"
        // Security & file access
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        mixedContentMode="never"
        // UX & Pull-to-refresh
        pullToRefreshEnabled={true}
        bounces={true}
        scalesPageToFit={true}
        // Event callbacks
        onNavigationStateChange={handleNavigationStateChange}
        onLoadProgress={({
          nativeEvent,
        }: {
          nativeEvent: { progress: number };
        }) => {
          setLoadProgress(nativeEvent.progress);
          if (nativeEvent.progress >= 0.7) {
            dismissInitialSplash();
          }
        }}
        onLoadStart={() => {
          setIsLoading(true);
          setHasNetworkError(false);
        }}
        onLoadEnd={() => {
          setIsLoading(false);
          dismissInitialSplash();
        }}
        onError={() => {
          setHasNetworkError(true);
          setIsLoading(false);
          dismissInitialSplash();
        }}
        onHttpError={(syntheticEvent: {
          nativeEvent: { statusCode: number };
        }) => {
          const { statusCode } = syntheticEvent.nativeEvent;
          if (statusCode >= 500) {
            setHasNetworkError(true);
            dismissInitialSplash();
          }
        }}
        onShouldStartLoadWithRequest={handleShouldStartLoad}
        setSupportMultipleWindows={false}
        injectedJavaScriptBeforeContentLoaded={INJECTED_PRELOAD_DOWNLOAD_BRIDGE_SCRIPT}
        injectedJavaScript={INJECTED_THEME_AND_LAYOUT_SCRIPT}
        onMessage={handleMessage}
      />

      {/* Seamless Logo Splash Overlay (White bg, Centered Logo, No text) */}
      {initialLoading && (
        <Animated.View
          style={[styles.splashOverlay, { opacity: splashFade }]}
          pointerEvents="none"
        >
          <Image
            source={require("../../assets/masjid-logo.jpeg")}
            style={styles.splashLogo}
            resizeMode="contain"
          />
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  webView: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999,
  },
  splashLogo: {
    width: 250,
    height: 250,
  },
});
