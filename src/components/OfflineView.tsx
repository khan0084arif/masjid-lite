import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Image,
} from 'react-native';
import { WifiOff, RefreshCw } from 'lucide-react-native';
import { THEME } from '../constants/theme';

interface OfflineViewProps {
  onRetry: () => void;
  isRetrying?: boolean;
}

export const OfflineView: React.FC<OfflineViewProps> = ({ onRetry, isRetrying = false }) => {
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <WifiOff size={42} color={THEME.colors.primary} strokeWidth={2.2} />
        </View>

        <Text style={styles.title}>No Internet Connection</Text>

        <Text style={styles.description}>
          Masjid Manager requires an internet connection to sync mosque accounts, members, and prayer records.
        </Text>

        <View style={styles.hintContainer}>
          <Text style={styles.hintText}>
            • Check Wi-Fi or mobile data{'\n'}
            • Turn airplane mode off and on
          </Text>
        </View>

        <TouchableOpacity
          style={styles.retryButton}
          onPress={onRetry}
          disabled={isRetrying}
          activeOpacity={0.8}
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
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: THEME.spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.lg,
    padding: THEME.spacing.xl,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    borderWidth: 1,
    borderColor: 'rgba(27, 94, 59, 0.08)',
  },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(27, 94, 59, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: THEME.spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(184, 134, 11, 0.25)',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: THEME.colors.text,
    marginBottom: THEME.spacing.sm,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    marginBottom: THEME.spacing.md,
  },
  hintContainer: {
    width: '100%',
    backgroundColor: 'rgba(27, 94, 59, 0.04)',
    borderRadius: THEME.borderRadius.md,
    padding: THEME.spacing.md,
    marginBottom: THEME.spacing.lg,
  },
  hintText: {
    fontSize: 12,
    lineHeight: 18,
    color: THEME.colors.textMuted,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.sm,
    width: '100%',
    height: 50, // Minimum 48px touch target
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.borderRadius.md,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
