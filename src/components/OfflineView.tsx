import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
} from 'react-native';
import Svg, {
  Circle,
  Path,
  Rect,
  G,
  Defs,
  LinearGradient,
  Stop,
} from 'react-native-svg';
import { RefreshCw, Wifi, Plane } from 'lucide-react-native';
import { THEME } from '../constants/theme';

interface OfflineViewProps {
  onRetry: () => void;
  isRetrying?: boolean;
}

const OfflineIllustration: React.FC = () => (
  <Svg width={148} height={124} viewBox="0 0 148 124" fill="none">
    <Defs>
      <LinearGradient id="bgGlow" x1="0" y1="0" x2="148" y2="124" gradientUnits="userSpaceOnUse">
        <Stop offset="0%" stopColor="#1B5E3B" stopOpacity="0.12" />
        <Stop offset="100%" stopColor="#B8860B" stopOpacity="0.10" />
      </LinearGradient>
      <LinearGradient id="cloudGrad" x1="34" y1="30" x2="114" y2="92" gradientUnits="userSpaceOnUse">
        <Stop offset="0%" stopColor="#FFFFFF" />
        <Stop offset="100%" stopColor="#F3F6F4" />
      </LinearGradient>
    </Defs>

    {/* Soft background halo */}
    <Circle cx="74" cy="62" r="54" fill="url(#bgGlow)" />
    <Circle
      cx="74"
      cy="62"
      r="43"
      stroke="#1B5E3B"
      strokeOpacity="0.12"
      strokeWidth="1.5"
      strokeDasharray="5 5"
    />

    {/* Subtle decorative stars/dots */}
    <Circle cx="24" cy="34" r="3" fill="#B8860B" fillOpacity="0.45" />
    <Circle cx="126" cy="40" r="2.5" fill="#1B5E3B" fillOpacity="0.35" />
    <Circle cx="120" cy="96" r="3.5" fill="#B8860B" fillOpacity="0.35" />

    {/* Cloud shape */}
    <Path
      d="M46 86H104C113.941 86 122 77.9411 122 68C122 58.6852 114.922 51.0235 105.847 50.0972C102.771 37.9817 91.7975 29 78.75 29C63.4241 29 51 41.4241 51 56.75C51 57.5359 51.0326 58.3143 51.0965 59.0837C42.0631 60.2966 35 68.027 35 77.375C35 82.1385 39.9249 86 46 86Z"
      fill="url(#cloudGrad)"
      stroke="#1B5E3B"
      strokeOpacity="0.18"
      strokeWidth="2"
    />

    {/* Disconnected Wi-Fi arcs inside cloud */}
    <G opacity="0.9">
      <Path
        d="M59 57C67.2843 49.5 80.7157 49.5 89 57"
        stroke="#1B5E3B"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeOpacity="0.3"
      />
      <Path
        d="M65 64C70.0736 59.5 77.9264 59.5 83 64"
        stroke="#1B5E3B"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeOpacity="0.55"
      />
      <Circle cx="74" cy="71" r="2.5" fill="#1B5E3B" />
    </G>

    {/* Alert / Offline badge */}
    <Circle cx="105" cy="78" r="15" fill="#FFFFFF" />
    <Circle cx="105" cy="78" r="12.5" fill="#DC2626" />
    <Rect x="103.75" y="71.5" width="2.5" height="8" rx="1.25" fill="#FFFFFF" />
    <Circle cx="105" cy="83" r="1.5" fill="#FFFFFF" />
  </Svg>
);

export const OfflineView: React.FC<OfflineViewProps> = ({
  onRetry,
  isRetrying = false,
}) => {
  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={isRetrying}
          onRefresh={onRetry}
          colors={[THEME.colors.primary]}
          tintColor={THEME.colors.primary}
        />
      }
    >
      <View style={styles.card}>
        <View style={styles.statusPill}>
          <View style={styles.statusDot} />
          <Text style={styles.statusPillText}>OFFLINE</Text>
        </View>

        <View style={styles.illustrationWrapper}>
          <OfflineIllustration />
        </View>

        <Text style={styles.title}>No Internet Connection</Text>

        <Text style={styles.description}>
          Masjid Manager needs an active connection to sync mosque accounts,
          member records, and live updates.
        </Text>

        <View style={styles.hintContainer}>
          <View style={styles.hintRow}>
            <View style={styles.hintIconBox}>
              <Wifi size={14} color={THEME.colors.primary} strokeWidth={2.2} />
            </View>
            <Text style={styles.hintText}>
              Check your Wi-Fi or mobile data signal
            </Text>
          </View>

          <View style={styles.hintDivider} />

          <View style={styles.hintRow}>
            <View style={styles.hintIconBox}>
              <Plane size={14} color={THEME.colors.accent} strokeWidth={2.2} />
            </View>
            <Text style={styles.hintText}>
              Toggle Airplane mode off and on again
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.retryButton, isRetrying && styles.retryButtonDisabled]}
          onPress={onRetry}
          disabled={isRetrying}
          activeOpacity={0.85}
        >
          {isRetrying ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <RefreshCw size={18} color="#FFFFFF" strokeWidth={2.2} />
              <Text style={styles.retryButtonText}>Retry Connection</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: THEME.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: THEME.spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: THEME.colors.surface,
    borderRadius: 24,
    paddingHorizontal: THEME.spacing.xl,
    paddingVertical: 28,
    alignItems: 'center',
    shadowColor: '#1B5E3B',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 5,
    borderWidth: 1,
    borderColor: 'rgba(27, 94, 59, 0.1)',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.borderRadius.full,
    marginBottom: THEME.spacing.sm,
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: THEME.colors.error,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: THEME.colors.error,
    letterSpacing: 0.8,
  },
  illustrationWrapper: {
    marginBottom: THEME.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    color: THEME.colors.text,
    marginBottom: THEME.spacing.xs,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    marginBottom: THEME.spacing.lg,
  },
  hintContainer: {
    width: '100%',
    backgroundColor: 'rgba(27, 94, 59, 0.04)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: THEME.spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(27, 94, 59, 0.08)',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  hintIconBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(27, 94, 59, 0.1)',
  },
  hintDivider: {
    height: 1,
    backgroundColor: 'rgba(27, 94, 59, 0.08)',
    marginVertical: 4,
  },
  hintText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: THEME.colors.text,
    fontWeight: '500',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.sm,
    width: '100%',
    height: 50,
    backgroundColor: THEME.colors.primary,
    borderRadius: 14,
    shadowColor: THEME.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 3,
  },
  retryButtonDisabled: {
    opacity: 0.75,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
