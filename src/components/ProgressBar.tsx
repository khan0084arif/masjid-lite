import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Animated } from 'react-native';
import { THEME } from '../constants/theme';

interface ProgressBarProps {
  progress: number; // 0 to 1
  visible: boolean;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ progress, visible }) => {
  const animatedWidth = useRef(new Animated.Value(0)).current;
  const animatedOpacity = useRef(new Animated.Value(1)).current;
  const [rendered, setRendered] = useState(visible);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      animatedOpacity.setValue(1);
      Animated.timing(animatedWidth, {
        toValue: progress,
        duration: 150,
        useNativeDriver: false,
      }).start();
    } else {
      Animated.timing(animatedOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: false,
      }).start(() => {
        setRendered(false);
        animatedWidth.setValue(0);
      });
    }
  }, [progress, visible, animatedWidth, animatedOpacity]);

  if (!rendered) {
    return null;
  }

  const widthInterpolation = animatedWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View style={[styles.container, { opacity: animatedOpacity }]}>
      <Animated.View style={[styles.bar, { width: widthInterpolation }]} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 3,
    width: '100%',
    backgroundColor: 'rgba(27, 94, 59, 0.15)',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 999,
  },
  bar: {
    height: '100%',
    backgroundColor: THEME.colors.accent,
  },
});
