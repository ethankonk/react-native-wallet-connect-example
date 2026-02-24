import {
  AuthState,
  OtpType,
  useTurnkey,
} from "@turnkey/react-native-wallet-kit";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useWalletConnect } from "@/context/wallet-connect";

// Wallet config used when creating a new sub-org on first email sign-up
const DEFAULT_WALLET = {
  walletName: "Default Wallet",
  walletAccounts: [
    {
      curve: "CURVE_SECP256K1" as const,
      pathFormat: "PATH_FORMAT_BIP32" as const,
      path: "m/44'/60'/0'/0/0",
      addressFormat: "ADDRESS_FORMAT_ETHEREUM" as const,
    },
  ],
};

// External wallets that support WalletConnect v2 mobile linking.
// universalLink: append encodeURIComponent(wcUri) to connect.
const WALLETS = [
  {
    name: "MetaMask",
    emoji: "🦊",
    desc: "Most popular EVM wallet",
    universalLink: "https://metamask.app.link/wc?uri=",
  },
  {
    name: "Rainbow",
    emoji: "🌈",
    desc: "Beautiful Ethereum wallet",
    universalLink: "https://rnbwapp.com/wc?uri=",
  },
  {
    name: "Coinbase Wallet",
    emoji: "🔵",
    desc: "Coinbase self-custody wallet",
    universalLink: "https://go.cb-wallet.com/wc?uri=",
  },
  {
    name: "Trust Wallet",
    emoji: "🛡️",
    desc: "Multi-chain wallet",
    universalLink: "https://link.trustwallet.com/wc?uri=",
  },
] as const;

type AuthStep = "email" | "otp";

type AccountEntry =
  | { type: "embedded"; address: string; walletAccount: any }
  | {
      type: "walletconnect";
      address: string;
      sessionTopic: string;
      walletName: string;
    };

export default function WalletScreen() {
  const {
    wallets,
    authState,
    signMessage,
    user,
    logout,
    initOtp,
    completeOtp,
    loginWithPasskey,
    signUpWithPasskey,
  } = useTurnkey();

  const { signClient, sessions, connectWallet, disconnectSession, signWithSession } =
    useWalletConnect();

  // --- Auth state ---
  const [authStep, setAuthStep] = useState<AuthStep>("email");
  const [email, setEmail] = useState("");
  const [otpId, setOtpId] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // --- Account selection ---
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);

  // --- Wallet connection ---
  const [connectingWallet, setConnectingWallet] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);

  // --- Signing state ---
  const [message, setMessage] = useState("Hello from Turnkey!");
  const [signature, setSignature] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);

  const isAuthenticated = authState === AuthState.Authenticated;

  // Build unified account list: Turnkey embedded + WC-connected external wallets
  const allAccounts = useMemo<AccountEntry[]>(() => {
    const embedded: AccountEntry[] = wallets.flatMap((wallet) =>
      wallet.accounts.map((account) => ({
        type: "embedded" as const,
        address: account.address,
        walletAccount: account,
      }))
    );

    const wc: AccountEntry[] = sessions.flatMap((session) => {
      const eip155Accounts = session.namespaces.eip155?.accounts ?? [];
      const seen = new Set<string>();
      return eip155Accounts.flatMap((acct) => {
        const address = acct.split(":")[2] ?? "";
        if (!address || seen.has(address)) return [];
        seen.add(address);
        return [
          {
            type: "walletconnect" as const,
            address,
            sessionTopic: session.topic,
            walletName: session.peer.metadata.name,
          },
        ];
      });
    });

    return [...embedded, ...wc];
  }, [wallets, sessions]);

  // Auto-select first account when accounts become available
  useEffect(() => {
    if (!selectedAddress && allAccounts.length > 0) {
      setSelectedAddress(allAccounts[0].address);
    }
  }, [allAccounts, selectedAddress]);

  // ── Auth handlers ────────────────────────────────────────────────────────

  const handleSendOtp = async () => {
    if (!email.trim()) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const id = await initOtp({ otpType: OtpType.Email, contact: email.trim() });
      if (!id) throw new Error("Failed to send code — no OTP ID returned");
      setOtpId(id);
      setAuthStep("otp");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to send code");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otpCode.length !== 6) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await completeOtp({
        otpId,
        otpCode,
        contact: email,
        otpType: OtpType.Email,
        createSubOrgParams: { customWallet: DEFAULT_WALLET },
      });
      setAuthStep("email");
      setEmail("");
      setOtpCode("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Invalid code");
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await loginWithPasskey();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Passkey login failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasskeySignUp = async () => {
    if (!email.trim()) {
      Alert.alert("Email required", "Enter your email before signing up with a passkey.");
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signUpWithPasskey({
        passkeyDisplayName: "Default Passkey",
        createSubOrgParams: { customWallet: DEFAULT_WALLET },
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Passkey sign-up failed");
    } finally {
      setAuthLoading(false);
    }
  };

  // ── Wallet connection handler ─────────────────────────────────────────────

  const handleConnectWallet = async (wallet: (typeof WALLETS)[number]) => {
    setConnectingWallet(wallet.name);
    setConnectError(null);
    try {
      await connectWallet(wallet.universalLink);
      // Sessions refresh automatically inside connectWallet after approval
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setConnectingWallet(null);
    }
  };

  // ── Signing handler ──────────────────────────────────────────────────────

  const handleSignMessage = async () => {
    const account = allAccounts.find((a) => a.address === selectedAddress);
    if (!account) {
      setSignError("No account selected");
      return;
    }
    setSigning(true);
    setSignError(null);
    setSignature(null);
    try {
      let sig: string;
      if (account.type === "embedded") {
        // Turnkey signs directly — key never leaves HSM
        const result = await signMessage({
          walletAccount: account.walletAccount,
          message,
          addEthereumPrefix: true,
        });
        sig = `0x${result.r}${result.s}${result.v}`;
      } else {
        // Send personal_sign request to the connected external wallet via WC
        sig = await signWithSession(account.sessionTopic, account.address, message);
      }
      setSignature(sig);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : "Signing failed");
    } finally {
      setSigning(false);
    }
  };

  // Dynamic label for the sign button based on selected account type
  const signButtonLabel = useMemo(() => {
    const account = allAccounts.find((a) => a.address === selectedAddress);
    if (!account) return "Sign";
    return account.type === "embedded"
      ? "Sign with Turnkey"
      : `Sign with ${account.walletName}`;
  }, [allAccounts, selectedAddress]);

  // ── Render ───────────────────────────────────────────────────────────────

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.flex}
        >
          <ScrollView
            contentContainerStyle={styles.authScroll}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.authTitle}>Turnkey</Text>
            <Text style={styles.authSubtitle}>Log in or sign up</Text>

            {authStep === "email" ? (
              <>
                <TextInput
                  style={styles.authInput}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="Email address"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholderTextColor="#999"
                  onSubmitEditing={handleSendOtp}
                />

                <TouchableOpacity
                  style={[styles.authButton, (!email.trim() || authLoading) && styles.buttonDisabled]}
                  onPress={handleSendOtp}
                  disabled={!email.trim() || authLoading}
                >
                  {authLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.authButtonText}>Continue with email</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.authButton, styles.passkeyButton, authLoading && styles.buttonDisabled]}
                  onPress={handlePasskeyLogin}
                  disabled={authLoading}
                >
                  <Text style={styles.authButtonText}>Login with passkey</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.authButtonOutline, authLoading && styles.buttonDisabled]}
                  onPress={handlePasskeySignUp}
                  disabled={authLoading}
                >
                  <Text style={styles.authButtonOutlineText}>Sign up with passkey</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.otpPrompt}>
                  Enter the 6-digit code sent to{"\n"}
                  <Text style={styles.otpEmail}>{email}</Text>
                </Text>

                <TextInput
                  style={[styles.authInput, styles.otpInput]}
                  value={otpCode}
                  onChangeText={setOtpCode}
                  placeholder="000000"
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholderTextColor="#999"
                  onSubmitEditing={handleVerifyOtp}
                />

                <TouchableOpacity
                  style={[styles.authButton, (otpCode.length < 6 || authLoading) && styles.buttonDisabled]}
                  onPress={handleVerifyOtp}
                  disabled={otpCode.length < 6 || authLoading}
                >
                  {authLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.authButtonText}>Verify</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.backLink}
                  onPress={() => { setAuthStep("email"); setOtpCode(""); setAuthError(null); }}
                >
                  <Text style={styles.backLinkText}>← Back</Text>
                </TouchableOpacity>
              </>
            )}

            {authError ? <Text style={styles.authError}>{authError}</Text> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ThemedText type="title" style={styles.heading}>Wallet</ThemedText>
        {user?.userEmail ? (
          <ThemedText style={styles.emailLabel}>{user.userEmail}</ThemedText>
        ) : null}

        {/* ── Accounts ── */}
        <ThemedText type="subtitle" style={styles.sectionTitle}>Accounts</ThemedText>

        {allAccounts.length === 0 ? (
          <ThemedView style={styles.card}>
            <ThemedText>No accounts yet. A wallet is created automatically on first sign-up.</ThemedText>
          </ThemedView>
        ) : (
          allAccounts.map((account) => {
            const isSelected = account.address === selectedAddress;
            const label =
              account.type === "embedded" ? "Embedded" : account.walletName;
            return (
              <TouchableOpacity
                key={`${account.type}-${account.address}`}
                onPress={() => setSelectedAddress(account.address)}
                activeOpacity={0.7}
              >
                <ThemedView style={[styles.card, isSelected && styles.cardSelected]}>
                  <View style={styles.accountRow}>
                    <View style={styles.accountInfo}>
                      <View style={styles.accountLabelRow}>
                        <View style={[
                          styles.badge,
                          account.type === "walletconnect" ? styles.badgeWC : styles.badgeEmbedded,
                        ]}>
                          <Text style={styles.badgeText}>{label}</Text>
                        </View>
                      </View>
                      <Text style={styles.mono} selectable numberOfLines={1}>
                        {account.address}
                      </Text>
                    </View>
                    <View style={[styles.radio, isSelected && styles.radioSelected]}>
                      {isSelected ? <View style={styles.radioDot} /> : null}
                    </View>
                  </View>
                </ThemedView>
              </TouchableOpacity>
            );
          })
        )}

        {/* ── Sign Message ── */}
        <ThemedText type="subtitle" style={styles.sectionTitle}>Sign Message</ThemedText>

        <ThemedView style={styles.card}>
          <TextInput
            style={styles.input}
            value={message}
            onChangeText={(t) => { setMessage(t); setSignature(null); setSignError(null); }}
            placeholder="Message to sign"
            multiline
            numberOfLines={3}
            placeholderTextColor="#999"
          />

          <TouchableOpacity
            style={[styles.button, (signing || !selectedAddress) && styles.buttonDisabled]}
            onPress={handleSignMessage}
            disabled={signing || !selectedAddress}
          >
            {signing ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>{signButtonLabel}</Text>
            )}
          </TouchableOpacity>

          {signError ? <Text style={styles.error}>{signError}</Text> : null}

          {signature ? (
            <View style={styles.resultBox}>
              <ThemedText type="defaultSemiBold">Signature</ThemedText>
              <Text style={styles.monoSmall} selectable>{signature}</Text>
            </View>
          ) : null}
        </ThemedView>

        {/* ── Connect External Wallet ── */}
        <ThemedText type="subtitle" style={styles.sectionTitle}>Connect External Wallet</ThemedText>
        <ThemedText style={styles.sectionNote}>
          Opens the wallet app to approve a WalletConnect session. The account will appear in the list above.
        </ThemedText>

        {connectError ? <Text style={styles.connectError}>{connectError}</Text> : null}

        <View style={styles.walletGrid}>
          {WALLETS.map((wallet) => {
            const isConnecting = connectingWallet === wallet.name;
            return (
              <TouchableOpacity
                key={wallet.name}
                style={[
                  styles.walletCard,
                  (!signClient || connectingWallet !== null) && styles.walletCardDisabled,
                ]}
                onPress={() => handleConnectWallet(wallet)}
                disabled={!signClient || connectingWallet !== null}
                activeOpacity={0.75}
              >
                {isConnecting ? (
                  <ActivityIndicator color="#0a7ea4" style={styles.walletEmoji} />
                ) : (
                  <Text style={styles.walletEmoji}>{wallet.emoji}</Text>
                )}
                <Text style={styles.walletName}>{wallet.name}</Text>
                <Text style={styles.walletDesc} numberOfLines={1}>{wallet.desc}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {!signClient ? (
          <Text style={styles.hint}>SignClient initializing…</Text>
        ) : null}

        {/* ── Connected Sessions ── */}
        {sessions.length > 0 ? (
          <>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              Connected Wallets ({sessions.length})
            </ThemedText>
            {sessions.map((session) => (
              <ThemedView key={session.topic} style={styles.card}>
                <ThemedText type="defaultSemiBold">{session.peer.metadata.name}</ThemedText>
                <Text style={styles.sessionUrl}>{session.peer.metadata.url}</Text>
                <TouchableOpacity
                  style={[styles.button, styles.dangerButton]}
                  onPress={() => disconnectSession(session.topic)}
                >
                  <Text style={styles.buttonText}>Disconnect</Text>
                </TouchableOpacity>
              </ThemedView>
            ))}
          </>
        ) : null}

        <TouchableOpacity
          style={[styles.button, styles.logoutButton]}
          onPress={() => logout()}
        >
          <Text style={styles.buttonText}>Log out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1 },

  // Auth screen
  authScroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 60, alignItems: "center" },
  authTitle: { fontSize: 32, fontWeight: "bold", marginBottom: 8, color: "#11181C" },
  authSubtitle: { fontSize: 20, fontWeight: "600", marginBottom: 32, color: "#11181C" },
  authInput: {
    width: "100%",
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    color: "#111",
    marginBottom: 12,
  },
  authButton: {
    width: "100%",
    backgroundColor: "#0a7ea4",
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 10,
  },
  authButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  passkeyButton: { backgroundColor: "#374151" },
  authButtonOutline: {
    width: "100%",
    borderWidth: 1,
    borderColor: "#0a7ea4",
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 10,
  },
  authButtonOutlineText: { color: "#0a7ea4", fontSize: 16, fontWeight: "600" },
  otpPrompt: { fontSize: 16, textAlign: "center", marginBottom: 24, color: "#444", lineHeight: 24 },
  otpEmail: { fontWeight: "600", color: "#11181C" },
  otpInput: { textAlign: "center", fontSize: 28, letterSpacing: 8 },
  backLink: { paddingVertical: 12 },
  backLinkText: { color: "#0a7ea4", fontSize: 16 },
  authError: { color: "#c0392b", marginTop: 8, textAlign: "center", fontSize: 14 },

  // Main screen
  scroll: { padding: 16, gap: 12 },
  heading: { marginBottom: 0 },
  emailLabel: { fontSize: 14, color: "#666", marginTop: -4 },
  sectionTitle: { marginTop: 8, marginBottom: 0 },
  sectionNote: { fontSize: 13, color: "#666", marginTop: -4 },
  connectError: { color: "#c0392b", fontSize: 13 },
  card: {
    padding: 16,
    borderRadius: 12,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#ccc",
  },
  cardSelected: {
    borderColor: "#0a7ea4",
    borderWidth: 2,
  },

  // Account row
  accountRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  accountInfo: { flex: 1, gap: 4 },
  accountLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  badgeEmbedded: { backgroundColor: "#0a7ea420" },
  badgeWC: { backgroundColor: "#7c3aed20" },
  badgeText: { fontSize: 11, fontWeight: "600", color: "#374151" },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#ccc",
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: { borderColor: "#0a7ea4" },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#0a7ea4" },

  mono: { fontFamily: "monospace", fontSize: 12, color: "#333" },
  monoSmall: { fontFamily: "monospace", fontSize: 11, color: "#444" },
  sessionUrl: { fontSize: 12, color: "#666" },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#ccc",
    borderRadius: 8,
    padding: 10,
    fontSize: 15,
    minHeight: 60,
    textAlignVertical: "top",
    color: "#111",
  },
  button: {
    backgroundColor: "#0a7ea4",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: "#fff", fontWeight: "600", fontSize: 15 },
  dangerButton: { backgroundColor: "#c0392b", marginTop: 0 },
  logoutButton: { backgroundColor: "#c0392b" },
  error: { color: "#c0392b", marginTop: 4, fontSize: 13 },
  hint: { color: "#999", fontSize: 13, textAlign: "center" },
  resultBox: {
    marginTop: 6,
    backgroundColor: "#f4f4f4",
    padding: 10,
    borderRadius: 8,
    gap: 4,
  },

  // Wallet grid
  walletGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  walletCard: {
    width: "47%",
    padding: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#ccc",
    backgroundColor: "#f9f9f9",
    alignItems: "center",
    gap: 4,
  },
  walletCardDisabled: { opacity: 0.5 },
  walletEmoji: { fontSize: 28, height: 36 },
  walletName: { fontWeight: "600", fontSize: 14, color: "#11181C" },
  walletDesc: { fontSize: 12, color: "#666", textAlign: "center" },
});
