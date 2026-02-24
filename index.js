// Polyfills MUST be imported before anything else.
// @walletconnect/react-native-compat sets up crypto.getRandomValues, Buffer,
// and the URL polyfill that WalletConnect's Core requires at module init time.
import '@walletconnect/react-native-compat';

import 'expo-router/entry';
