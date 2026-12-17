// src/components/StatusBanner.tsx
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Colors, Radius, Spacing } from '../theme/colors';
import { StatusState } from '../types/post';

interface StatusBannerProps {
  status: StatusState;
}

export function StatusBanner({ status }: StatusBannerProps) {
  if (status.kind === 'idle' && !status.message) {
    return null;
  }

  const isError = status.kind === 'error';
  const isWarning = status.kind === 'warning';
  const isLoading = status.kind === 'loading';

  const containerStyle = [
    styles.container,
    isError && styles.containerError,
    isWarning && styles.containerWarning,
  ];

  const textColor = isError
    ? Colors.textBannerError
    : isWarning
      ? '#FDE68A'
      : Colors.textBannerSuccess;

  return (
    <View style={containerStyle} accessibilityRole="alert">
      {isLoading ? (
        <ActivityIndicator
          size="small"
          color={Colors.success}
          style={styles.icon}
        />
      ) : (
        <Ionicons
          name={
            isError
              ? 'alert-circle-outline'
              : isWarning
                ? 'warning-outline'
                : 'checkmark'
          }
          size={16}
          color={
            isError
              ? '#F87171'
              : isWarning
                ? Colors.warning
                : Colors.success
          }
          style={styles.icon}
        />
      )}
      <Text style={[styles.text, { color: textColor }]} numberOfLines={2}>
        {status.message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgBannerSuccess,
    borderWidth: 1,
    borderColor: Colors.borderBannerSuccess,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    marginBottom: Spacing.md,
  },
  containerError: {
    backgroundColor: Colors.bgBannerError,
    borderColor: Colors.borderBannerError,
  },
  containerWarning: {
    backgroundColor: '#2B2212',
    borderColor: '#6E4F1D',
  },
  icon: {
    marginRight: Spacing.sm,
  },
  text: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
});
