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

const INJECTED_BEFORE_LOAD_SCRIPT = `
window.__MM_NATIVE_DOWNLOAD__ = true;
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

  // Initial check
  checkAndNotifyTheme();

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

  // 5. Handle messages from webview (e.g. theme sync & native file downloads)
  const handleMessage = async (event: any) => {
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
        const result = await saveBase64FileToDevice(payload);
        if (webViewRef.current) {
          webViewRef.current.injectJavaScript(`
            (function() {
              try {
                window.dispatchEvent(new CustomEvent('mm-native-download-result', { detail: ${JSON.stringify(result)} }));
              } catch (e) {}
            })();
            true;
          `);
        }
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
        injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_LOAD_SCRIPT}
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
