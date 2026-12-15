import React, { useState, useEffect } from "react";
import {
  StyleSheet,
  View,
  useColorScheme,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  SafeAreaProvider,
  initialWindowMetrics,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { MainWebView } from "./src/screens/MainWebView";
import { THEME } from "./src/constants/theme";
import * as SplashScreen from "expo-splash-screen";

// Prevent native splash screen from hiding prematurely before React mounts
SplashScreen.preventAutoHideAsync().catch(() => {});

function AppContent() {
  const insets = useSafeAreaInsets();
  const systemColorScheme = useColorScheme();
  const [webThemeDark, setWebThemeDark] = useState<boolean | null>(null);

  // Sync with web app's active theme if available, otherwise system preference
  const isDark =
    webThemeDark !== null ? webThemeDark : systemColorScheme === "dark";

  useEffect(() => {
    // Dismiss native OS splash screen once React mounts
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  // Dynamic theme colors matching the web app's layout
  const topBarBg = isDark ? "#101010" : THEME.colors.background; // Warm Ivory #FAF8F3

  return (
    <View style={[styles.root, { backgroundColor: topBarBg }]}>
      <StatusBar style={isDark ? "light" : "dark"} />

      {/* Top Safe Area Spacer for Status Bar */}
      <View style={{ height: insets.top, backgroundColor: topBarBg }} />

      {/* Main WebView Content Area */}
      <View style={[styles.webContainer, { backgroundColor: topBarBg }]}>
        <MainWebView onThemeChange={setWebThemeDark} />
      </View>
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
