import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Platform,
  Dimensions,
  ScaledSize,
  useColorScheme,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  SafeAreaProvider,
  initialWindowMetrics,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { MainWebView } from './src/screens/MainWebView';
import { THEME } from './src/constants/theme';
import * as SplashScreen from 'expo-splash-screen';

// Prevent native splash screen from hiding prematurely before React mounts
SplashScreen.preventAutoHideAsync().catch(() => {});

function AppContent() {
  const insets = useSafeAreaInsets();
  const systemColorScheme = useColorScheme();
  const [webThemeDark, setWebThemeDark] = useState<boolean | null>(null);

  // Sync with web app's active theme if available, otherwise system preference
  const isDark = webThemeDark !== null ? webThemeDark : systemColorScheme === 'dark';

  const [dimensions, setDimensions] = useState(() => ({
    window: Dimensions.get('window'),
    screen: Dimensions.get('screen'),
  }));

  useEffect(() => {
    // Dismiss native OS splash screen once React mounts
    SplashScreen.hideAsync().catch(() => {});

    const subscription = Dimensions.addEventListener(
      'change',
      ({ window, screen }: { window: ScaledSize; screen: ScaledSize }) => {
        setDimensions({ window, screen });
      }
    );
    return () => subscription?.remove();
  }, []);

  /**
   * Determine exact bottom clearance needed across all mobile devices:
   * 1. If insets.bottom > 0 (iOS home indicator: 34dp, Android gesture bar: 16-24dp, or Android 3-button nav: 44-48dp):
   *    Use the system reported inset.
   * 2. On Android: If insets.bottom === 0 due to edge-to-edge OEM bug (common on MIUI/HyperOS, ColorOS, etc. with 3-button navigation):
   *    If window spans full physical screen height (diff between screen and window < 32dp),
   *    the 3-button navigation bar is overlaying the content.
   *    Apply 48dp fallback clearance so tab bar icons and labels are NEVER cut off.
   * 3. On older devices or non-edge-to-edge mode (diff >= 32dp):
   *    The OS already sized the window above the navigation bar, so 0 extra inset is needed.
   */
  const effectiveBottomInset = useMemo(() => {
    if (insets.bottom > 0) {
      return insets.bottom;
    }

    if (Platform.OS === 'android') {
      const windowHeight = dimensions.window.height;
      const screenHeight = dimensions.screen.height;
      const diff = Math.abs(screenHeight - windowHeight);

      // Edge-to-edge mode active, but insets.bottom reported 0:
      // Provide clearance for 3-button navigation bar (48dp)
      if (diff < 32) {
        return 48;
      }
    }

    return 0;
  }, [insets.bottom, dimensions]);

  // Dynamic theme colors matching the web app's layout
  const topBarBg = isDark ? '#101010' : THEME.colors.background; // Warm Ivory #FAF8F3
  const bottomBarBg = isDark ? '#121212' : '#FFFFFF';

  return (
    <View style={[styles.root, { backgroundColor: topBarBg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Top Safe Area Spacer for Status Bar */}
      <View style={{ height: insets.top, backgroundColor: topBarBg }} />

      {/* Main WebView Content Area */}
      <View style={styles.webContainer}>
        <MainWebView onThemeChange={setWebThemeDark} />
      </View>

      {/* Bottom Safe Area Spacer for 3-Button Navigation / Gestures */}
      <View
        style={{
          height: effectiveBottomInset,
          backgroundColor: bottomBarBg,
        }}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  webContainer: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
});
