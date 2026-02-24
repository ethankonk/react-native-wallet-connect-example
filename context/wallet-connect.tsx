import { WALLETCONNECT_PROJECT_ID } from "@/constants/turnkey";
import SignClient from "@walletconnect/sign-client";
import type { SessionTypes } from "@walletconnect/types";
import { getSdkError } from "@walletconnect/utils";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

// Convert a UTF-8 string to 0x-prefixed hex (required by personal_sign)
function toHex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  return (
    "0x" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

type SignClientInstance = Awaited<ReturnType<typeof SignClient.init>>;

interface WalletConnectContextType {
  // null while initializing
  signClient: SignClientInstance | null;
  sessions: SessionTypes.Struct[];
  // Opens a wallet app with a fresh WC pairing URI, waits for approval
  connectWallet: (universalLink: string) => Promise<void>;
  disconnectSession: (topic: string) => Promise<void>;
  // Sends a personal_sign request to the connected wallet, returns hex signature
  signWithSession: (
    topic: string,
    address: string,
    message: string,
  ) => Promise<string>;
}

const WalletConnectContext = createContext<
  WalletConnectContextType | undefined
>(undefined);

export function WalletConnectProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const signClientRef = useRef<SignClientInstance | null>(null);
  const [signClient, setSignClient] = useState<SignClientInstance | null>(null);
  const [sessions, setSessions] = useState<SessionTypes.Struct[]>([]);

  const refreshSessions = useCallback((client: SignClientInstance) => {
    setSessions(client.session.getAll());
  }, []);

  // Initialize SignClient once on mount
  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        const client = await SignClient.init({
          projectId: WALLETCONNECT_PROJECT_ID,
          metadata: {
            name: "Turnkey WalletConnect Demo",
            description: "Demo app connecting Turnkey with external wallets",
            url: "https://turnkey.com",
            icons: ["https://turnkey.com/favicon.ico"],
          },
        });

        if (!mounted) return;

        client.on("session_delete", () => refreshSessions(client));
        client.on("session_update", () => refreshSessions(client));

        signClientRef.current = client;
        setSignClient(client);
        refreshSessions(client);
      } catch (err) {
        console.error("[SignClient] init failed:", err);
      }
    }

    init();
    return () => {
      mounted = false;
    };
  }, []); // intentionally empty — initialize once

  // Create a new WC pairing, deep-link to the wallet app, wait for approval
  const connectWallet = useCallback(
    async (universalLink: string) => {
      if (!signClientRef.current) throw new Error("SignClient not initialized");

      const { uri, approval } = await signClientRef.current.connect({
        requiredNamespaces: {
          eip155: {
            methods: [
              "personal_sign",
              "eth_sign",
              "eth_signTypedData",
              "eth_signTypedData_v4",
              "eth_sendTransaction",
            ],
            chains: ["eip155:1"],
            events: ["accountsChanged", "chainChanged"],
          },
        },
      });

      if (!uri) throw new Error("Failed to generate WC pairing URI");

      // Open the wallet app; it will display an approval prompt for the session
      const { openURL } = await import("expo-linking");
      await openURL(universalLink + encodeURIComponent(uri));

      // Resolves when the wallet approves, rejects if the wallet rejects
      await approval();
      refreshSessions(signClientRef.current);
    },
    [refreshSessions],
  );

  const disconnectSession = useCallback(
    async (topic: string) => {
      if (!signClientRef.current) return;
      try {
        await signClientRef.current.disconnect({
          topic,
          reason: getSdkError("USER_DISCONNECTED"),
        });
      } catch (err) {
        console.warn("[SignClient] disconnect error:", err);
      }
      if (signClientRef.current) refreshSessions(signClientRef.current);
    },
    [refreshSessions],
  );

  // Send a personal_sign request to the connected external wallet
  const signWithSession = useCallback(
    async (
      topic: string,
      address: string,
      message: string,
    ): Promise<string> => {
      if (!signClientRef.current) throw new Error("SignClient not initialized");
      const hexMessage = toHex(message);
      const result = await signClientRef.current.request<string>({
        topic,
        chainId: "eip155:1",
        request: {
          method: "personal_sign",
          params: [hexMessage, address],
        },
      });
      return result;
    },
    [],
  );

  return (
    <WalletConnectContext.Provider
      value={{
        signClient,
        sessions,
        connectWallet,
        disconnectSession,
        signWithSession,
      }}
    >
      {children}
    </WalletConnectContext.Provider>
  );
}

export function useWalletConnect(): WalletConnectContextType {
  const ctx = useContext(WalletConnectContext);
  if (!ctx)
    throw new Error(
      "useWalletConnect must be used within WalletConnectProvider",
    );
  return ctx;
}
