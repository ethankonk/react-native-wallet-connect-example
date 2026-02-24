import type { TurnkeyProviderConfig } from '@turnkey/react-native-wallet-kit';

export const TURNKEY_CONFIG: TurnkeyProviderConfig = {
  organizationId: process.env.EXPO_PUBLIC_ORGANIZATION_ID!,
  authProxyConfigId: process.env.EXPO_PUBLIC_AUTH_PROXY_CONFIG_ID,
  auth: {
    passkey: true,
    otp: { email: true },
    oauth: {
      // Must match the "scheme" field in app.json
      appScheme: 'reactnativewalletconnectexample',
    },
  },
};

export const WALLETCONNECT_PROJECT_ID =
  process.env.EXPO_PUBLIC_WALLETCONNECT_PROJECT_ID ?? '';
