/**
 * Error Boundary Component
 * Catches React errors and displays fallback UI
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { captureException } from '../config/sentry';
import { clearStuckLoadingStates } from '../utils/clearStuckLoadingStates';
import i18n from '../i18n';

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** The screen it guards, sent to Sentry with the error. */
  name?: string;
  /** Replaces the default fallback; `retry` clears the error and renders the children again. */
  renderFallback?: (retry: () => void) => React.ReactNode;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
    // Send to Sentry
    captureException(error, {
      componentStack: errorInfo.componentStack,
      errorBoundary: true,
      ...(this.props.name ? { screen: this.props.name } : {}),
    });
  }

  handleReset = () => {
    // The error was thrown mid-operation, so a loading flag is probably still
    // set. Clear those first or the recovered screen comes back inert.
    clearStuckLoadingStates();
    this.setState({ hasError: false, error: undefined });
  };

  render() {
    if (this.state.hasError && this.props.renderFallback) return this.props.renderFallback(this.handleReset);
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.emoji}>⚠️</Text>
          {/* Defaulted: if i18n.init threw, it re-inits with empty resources
              and a bare t() would render the key itself on a crashed screen. */}
          <Text style={styles.title}>{i18n.t('errors.generic', 'Something went wrong')}</Text>
          <Text style={styles.message}>
            {this.state.error?.message || i18n.t('errors.unexpected', 'An unexpected error occurred')}
          </Text>
          <TouchableOpacity style={styles.button} onPress={this.handleReset}>
            <Text style={styles.buttonText}>{i18n.t('errors.tryAgain', 'Try Again')}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#F5F7FA',
  },
  emoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: '#262626',
    marginBottom: 8,
  },
  message: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  button: {
    backgroundColor: '#32C0B5',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 16,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});

