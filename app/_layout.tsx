import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "@react-navigation/native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import "react-native-reanimated";

import { TURNKEY_CONFIG } from "@/constants/turnkey";
import { WalletConnectProvider } from "@/context/wallet-connect";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { TurnkeyProvider } from "@turnkey/react-native-wallet-kit";

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    // TurnkeyProvider must be outermost so WalletConnectProvider can call useTurnkey() inside it
    <TurnkeyProvider config={TURNKEY_CONFIG}>
      <WalletConnectProvider>
        <ThemeProvider
          value={colorScheme === "dark" ? DarkTheme : DefaultTheme}
        >
          <Stack>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="modal"
              options={{ presentation: "modal", title: "Modal" }}
            />
          </Stack>
          <StatusBar style="auto" />
        </ThemeProvider>
      </WalletConnectProvider>
    </TurnkeyProvider>
  );
}
