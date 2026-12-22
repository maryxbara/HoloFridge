/**
 * Price Range Slider Component
 * Custom range slider with two handles for filtering by price range
 */

import React, { useRef, useCallback, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PanResponder,
  Animated,
  LayoutChangeEvent,
} from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';

interface PriceRangeSliderProps {
  min: number;
  max: number;
  minValue: number;
  maxValue: number;
  onValueChange: (min: number, max: number) => void;
  step?: number;
}

const HANDLE_SIZE = 24;
const TRACK_HEIGHT = 4;

export const PriceRangeSlider: React.FC<PriceRangeSliderProps> = ({
  min,
  max,
  minValue,
  maxValue,
  onValueChange,
  step = 1,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  
  const [sliderWidth, setSliderWidth] = useState(300);
  const range = max - min || 1; // Prevent division by zero
  const minPosition = useRef(new Animated.Value((minValue - min) / range)).current;
  const maxPosition = useRef(new Animated.Value((maxValue - min) / range)).current;
  const [minLabel, setMinLabel] = useState(minValue);
  const [maxLabel, setMaxLabel] = useState(maxValue);

  const updateValues = useCallback((minPos: number, maxPos: number) => {
    const range = max - min || 1;
    const newMin = Math.round((min + range * minPos) / step) * step;
    const newMax = Math.round((min + range * maxPos) / step) * step;
    const finalMin = Math.max(min, Math.min(newMin, newMax - step));
    const finalMax = Math.min(max, Math.max(newMin + step, newMax));
    setMinLabel(finalMin);
    setMaxLabel(finalMax);
    onValueChange(finalMin, finalMax);
  }, [min, max, step, onValueChange]);

  const panResponderMin = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        minPosition.setOffset((minPosition as any)._value);
        minPosition.setValue(0);
      },
      onPanResponderMove: (_, gestureState) => {
        const newPosition = Math.max(0, Math.min(1, (minPosition as any)._offset + gestureState.dx / sliderWidth));
        const maxPos = (maxPosition as any)._value + (maxPosition as any)._offset;
        
        if (newPosition < maxPos) {
          minPosition.setValue(newPosition - (minPosition as any)._offset);
          const range = max - min || 1;
          const currentValue = min + range * newPosition;
          setMinLabel(Math.round(currentValue));
        }
      },
      onPanResponderRelease: () => {
        minPosition.flattenOffset();
        const minPos = (minPosition as any)._value + (minPosition as any)._offset;
        const maxPos = (maxPosition as any)._value + (maxPosition as any)._offset;
        updateValues(minPos, maxPos);
      },
    })
  ).current;

  const panResponderMax = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        maxPosition.setOffset((maxPosition as any)._value);
        maxPosition.setValue(0);
      },
      onPanResponderMove: (_, gestureState) => {
        const newPosition = Math.max(0, Math.min(1, (maxPosition as any)._offset + gestureState.dx / sliderWidth));
        const minPos = (minPosition as any)._value + (minPosition as any)._offset;
        
        if (newPosition > minPos) {
          maxPosition.setValue(newPosition - (maxPosition as any)._offset);
          const range = max - min || 1;
          const currentValue = min + range * newPosition;
          setMaxLabel(Math.round(currentValue));
        }
      },
      onPanResponderRelease: () => {
        maxPosition.flattenOffset();
        const minPos = (minPosition as any)._value + (minPosition as any)._offset;
        const maxPos = (maxPosition as any)._value + (maxPosition as any)._offset;
        updateValues(minPos, maxPos);
      },
    })
  ).current;

  // Update positions when values change externally
  useEffect(() => {
    const range = max - min || 1;
    minPosition.setValue((minValue - min) / range);
    setMinLabel(minValue);
  }, [minValue, min, max, minPosition]);

  useEffect(() => {
    const range = max - min || 1;
    maxPosition.setValue((maxValue - min) / range);
    setMaxLabel(maxValue);
  }, [maxValue, min, max, maxPosition]);

  const handleLayout = (event: LayoutChangeEvent) => {
    setSliderWidth(event.nativeEvent.layout.width);
  };

  const activeColor = colors.deepTurquoise;
  const inactiveColor = isLight ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.15)';

  return (
    <View style={styles.container}>
      <View style={styles.trackContainer} onLayout={handleLayout}>
        {/* Inactive track (left) */}
        <Animated.View
          style={[
            styles.track,
            styles.inactiveTrack,
            {
              backgroundColor: inactiveColor,
              width: minPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [0, sliderWidth],
              }),
            },
          ]}
        />
        
        {/* Active track (middle) */}
        <Animated.View
          style={[
            styles.track,
            styles.activeTrack,
            {
              backgroundColor: activeColor,
              left: minPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [0, sliderWidth],
              }),
              width: Animated.subtract(
                maxPosition.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, sliderWidth],
                }),
                minPosition.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, sliderWidth],
                })
              ),
            },
          ]}
        />
        
        {/* Inactive track (right) */}
        <Animated.View
          style={[
            styles.track,
            styles.inactiveTrack,
            {
              backgroundColor: inactiveColor,
              left: maxPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [0, sliderWidth],
              }),
              width: maxPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [sliderWidth, 0],
              }),
            },
          ]}
        />

        {/* Min Handle */}
        <Animated.View
          style={[
            styles.handle,
            {
              left: minPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [-HANDLE_SIZE / 2, sliderWidth - HANDLE_SIZE / 2],
              }),
            },
          ]}
          {...panResponderMin.panHandlers}
        >
          <View style={[styles.handleCircle, { backgroundColor: '#FFFFFF', borderColor: activeColor }]} />
        </Animated.View>

        {/* Max Handle */}
        <Animated.View
          style={[
            styles.handle,
            {
              left: maxPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [-HANDLE_SIZE / 2, sliderWidth - HANDLE_SIZE / 2],
              }),
            },
          ]}
          {...panResponderMax.panHandlers}
        >
          <View style={[styles.handleCircle, { backgroundColor: '#FFFFFF', borderColor: activeColor }]} />
        </Animated.View>
      </View>

      {/* Labels */}
      <View style={styles.labelsContainer}>
        <Animated.View
          style={[
            styles.labelContainer,
            {
              left: minPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [0, sliderWidth - 80],
              }),
            },
          ]}
        >
          <View style={[styles.label, { backgroundColor: activeColor }]}>
            <Text style={styles.labelText} numberOfLines={1}>
              {minLabel}
            </Text>
          </View>
        </Animated.View>

        <Animated.View
          style={[
            styles.labelContainer,
            {
              left: maxPosition.interpolate({
                inputRange: [0, 1],
                outputRange: [0, sliderWidth - 80],
              }),
            },
          ]}
        >
          <View style={[styles.label, { backgroundColor: activeColor }]}>
            <Text style={styles.labelText} numberOfLines={1}>
              {maxLabel}
            </Text>
          </View>
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.xs / 2,
    paddingBottom: 0,
    paddingHorizontal: 0,
    overflow: 'visible',
  },
  trackContainer: {
    height: HANDLE_SIZE,
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
    marginLeft: 0,
  },
  track: {
    position: 'absolute',
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
  },
  inactiveTrack: {
    // Styled via inline styles
  },
  activeTrack: {
    // Styled via inline styles
  },
  handle: {
    position: 'absolute',
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  handleCircle: {
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    borderRadius: HANDLE_SIZE / 2,
    borderWidth: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  labelsContainer: {
    position: 'relative',
    height: 40,
    marginTop: spacing.sm,
    overflow: 'visible',
  },
  labelContainer: {
    position: 'absolute',
    width: 80,
    alignItems: 'flex-start',
  },
  label: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs / 2,
    borderRadius: 8,
    minWidth: 70,
    maxWidth: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});

