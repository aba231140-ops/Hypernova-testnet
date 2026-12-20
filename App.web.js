
import React, { useEffect, useState } from "react";

import {
  createAppKit,
  useAppKit,
  useAppKitAccount,
  useAppKitNetwork,
  useDisconnect,
  useAppKitProvider,
} from "@reown/appkit/react";

import { EthersAdapter } from "@reown/appkit-adapter-ethers";

import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Linking
} from "react-native";
import { supabase } from "./src/supabase";
import AdvertiserPortal from "./src/AdvertiserPortal.web";
import AdminPortal from "./src/AdminPortal.web";
import HypernovaControlCenter from "./src/HypernovaControlCenter.web";
import DepositPortal from "./src/DepositPortal.web";
import WithdrawalPortal from "./src/WithdrawalPortal.web";
import TransactionHistory from "./src/TransactionHistory.web";
import MarketsPortal from "./src/MarketsPortal.web";
import TokenIcon from "./src/TokenIcon";
import { getTokens } from "./src/tokenRegistry";
import useWalletGuardian from "./WalletGuardian.web";
import { BrowserProvider, getAddress } from "ethers";

const projectId = process.env.EXPO_PUBLIC_REOWN_PROJECT_ID;



const makeNetwork = (id, name, symbol, rpc, explorer) => ({
  id,
  name,
  chainNamespace: "eip155",
  caipNetworkId: `eip155:${id}`,
  nativeCurrency: {
    name: symbol,
    symbol,
    decimals: 18
  },
  rpcUrls: {
    default: {
      http: [rpc]
    }
  },
  blockExplorers: {
    default: {
      name: "Explorer",
      url: explorer
    }
  },
  testnet: true
});

const networks = [
  makeNetwork(
    11155111,
    "Ethereum Sepolia",
    "ETH",
    "https://ethereum-sepolia-rpc.publicnode.com",
    "https://sepolia.etherscan.io"
  ),
  makeNetwork(
    998,
    "HyperEVM Testnet",
    "HYPE",
    "https://rpc.hyperliquid-testnet.xyz/evm",
    "https://testnet.purrsec.com"
  ),
  makeNetwork(
    97,
    "BNB Chain Testnet",
    "tBNB",
    "https://bsc-testnet-dataseed.bnbchain.org",
    "https://testnet.bscscan.com"
  ),
  makeNetwork(
    80002,
    "Polygon Amoy",
    "POL",
    "https://polygon-amoy.drpc.org",
    "https://amoy.polygonscan.com"
  ),
  makeNetwork(
    421614,
    "Arbitrum Sepolia",
    "ETH",
    "https://sepolia-rollup.arbitrum.io/rpc",
    "https://sepolia.arbiscan.io"
  )
];



let appKitInitError = "";

if (!projectId) {
  appKitInitError = "La variable EXPO_PUBLIC_REOWN_PROJECT_ID est absente.";
} else {
  try {
    createAppKit({
      adapters: [new EthersAdapter()],
      networks: networks,
      projectId,
      defaultNetwork: networks[0],
      metadata: {
        name: "HYPERNOVA",
        description: "Multichain EVM Decentralized Exchange",
        url: "https://hypernova-testnet.vercel.app",
        icons: []
      },
      features: {
  analytics: false,
  swaps: false,
  onramp: false,
  socials: false
},
      showWallets: true,
allWallets: "SHOW",
enableInjected: true,
enableEIP6963: true,
featuredWalletIds: [
  "c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96",
  "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0"
],
themeMode: "dark"
    });
  } catch (error) {
    appKitInitError =
      error && error.message ? error.message : String(error);

    console.error("HYPERNOVA AppKit error:", error);
  }
}


const rpcUrls = {
  998: "https://rpc.hyperliquid-testnet.xyz/evm",
  11155111: "https://rpc.sepolia.ethpandaops.io",
  97: "https://bsc-testnet-dataseed.bnbchain.org",
  80002: "https://polygon-amoy.drpc.org",
  421614: "https://sepolia-rollup.arbitrum.io/rpc"
};


const tabs = [
  "Accueil",
  "Dépôt",
  "Retraits",
  "Historique",
  "Marchés",
  "Explorer",
  "Faucet",
  "XP",
  "Missions",
  "Publicités",
  "Profil",
  "Administration"
];

function shortAddress(address) {
  return address
    ? address.slice(0, 7) + "..." + address.slice(-5)
    : "";
}

async function testSupabaseConnection() {
  try {
    const { error } = await supabase
      .from("profiles")
      .select("id")
      .limit(1);

    if (error) throw error;

    return "Connexion Supabase réussie.";
  } catch (error) {
    console.error("Erreur Supabase :", error);
    return "Échec du test : " + error.message;
  }
}
function AppContent() {
  const { open } = useAppKit();

  const account = useAppKitAccount({
    chainNamespace: "eip155"
  });

  const network = useAppKitNetwork();

  const { walletProvider } = useAppKitProvider("eip155");

  console.log("HYPERNOVA walletProvider :", walletProvider);

  const { disconnect } = useDisconnect();

  const [tab, setTab] = useState("Accueil");
  const [isHypernovaAdmin, setIsHypernovaAdmin] = useState(false);
  const [balance, setBalance] = useState("—");
  const [tokenBalances, setTokenBalances] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [supabaseStatus, setSupabaseStatus] = useState("Test non effectué");
const [testingSupabase, setTestingSupabase] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [displayNameInput, setDisplayNameInput] = useState("");
const [savingProfile, setSavingProfile] = useState(false);
const [profileStatus, setProfileStatus] = useState(
  "Connecte ton wallet pour créer ton profil."
);
const [syncingProfile, setSyncingProfile] = useState(false);
  const [recoveringWallet, setRecoveringWallet] = useState(false);
  const [recoveryMethod, setRecoveryMethod] = useState("");
const [recoveryStatus, setRecoveryStatus] = useState("");
  const [xpTotal, setXpTotal] = useState(0);
const [xpHistory, setXpHistory] = useState([]);
const [xpLoading, setXpLoading] = useState(false);
const [xpError, setXpError] = useState("");

  const address = account.address;
  const isConnected = account.isConnected;
  const walletStatus = account.status || "inconnu";

  const chainId = Number(network.chainId || 11155111);
  const activeNetwork =
    networks.find(n => n.id === chainId) || networks[0];
  const walletGuardian = useWalletGuardian({
  address,
  chainId,
  isConnected,
  walletProvider
});

  async function loadBalance() {
    if (!isConnected || !address) {
  setBalance("—");
  setTokenBalances([]);
  return;
    }

    const url = rpcUrls[chainId];

    if (!url) {
      setMessage("Réseau non pris en charge.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getBalance",
          params: [address, "latest"]
        })
      });

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error.message);
      }

      const value = Number(BigInt(data.result)) / 1e18;

      setBalance(value.toFixed(5));
      const { data: tokenRows, error: tokenQueryError } = await supabase
  .from("wallet_deposits")
  .select("token_address, token_symbol, token_decimals")
  .eq("wallet_address", address.toLowerCase())
  .eq("chain_id", chainId)
  .eq("asset_type", "erc20")
  .not("token_address", "is", null);

if (tokenQueryError) throw tokenQueryError;

const deployedTokens = Number(chainId) === 998
  ? getTokens("hyperevm").map(token => ({
      token_address: token.address,
      token_symbol: token.symbol,
      token_decimals: token.decimals ?? 18
    }))
  : [];

const allTokens = [
  ...(tokenRows || []),
  ...deployedTokens
];

const uniqueTokens = Array.from(
  new Map(
    allTokens
      .filter(token => token.token_address)
      .map(token => [
        token.token_address.toLowerCase(),
        token
      ])
  ).values()
);
const tokenResults = await Promise.all(
  uniqueTokens.map(async token => {
    try {
      const callData =
        "0x70a08231" +
        address.toLowerCase().replace("0x", "").padStart(64, "0");

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_call",
          params: [{ to: token.token_address, data: callData }, "latest"]
        })
      });

      const result = await response.json();
      if (!response.ok || result.error || !result.result) {
        throw new Error("Lecture ERC-20 impossible");
      }

      const raw = BigInt(result.result);
      const decimals = Number(token.token_decimals ?? 18);
      const divisor = 10n ** BigInt(decimals);
      const whole = raw / divisor;
      const fraction = (raw % divisor)
        .toString()
        .padStart(decimals, "0")
        .slice(0, 6)
        .replace(/0+$/, "");

      return {
        address: token.token_address,
        symbol: token.token_symbol || "TOKEN",
        amount: fraction
          ? whole.toString() + "." + fraction
          : whole.toString()
      };
    } catch {
      return {
        address: token.token_address,
        symbol: token.token_symbol || "TOKEN",
        amount: "Indisponible"
      };
    }
  })
);

setTokenBalances(tokenResults);
    } catch (error) {
      setMessage(
        "Lecture du solde impossible sur ce réseau."
      );
    } finally {
      setBusy(false);
    }
  }

    

async function syncWalletProfile(walletAddress) {
  if (!walletAddress || syncingProfile) return;

  if (!walletProvider) {
    setProfileStatus(
      "ÉCHEC — Fournisseur Reown indisponible."
    );
    return;
  }

  setSyncingProfile(true);

  let currentStep = "Initialisation";

  try {
    // 1. Vérification du fournisseur
    currentStep = "Connexion au fournisseur EVM";
    setProfileStatus(currentStep + "...");

    const provider = new BrowserProvider(walletProvider);
    const signer = await provider.getSigner();

    // 2. Vérification des adresses
    currentStep = "Vérification des adresses";

    const signerAddress = getAddress(
      await signer.getAddress()
    );
    const providerAccounts = await walletProvider.request({
  method: "eth_accounts"
});
    console.log("Diagnostic signature :", {
  compteDisponible: Array.isArray(providerAccounts),
  nombreDeComptes: providerAccounts?.length,
  adresseValide: /^0x[a-fA-F0-9]{40}$/.test(signerAddress),
  compteCorrespond:
    providerAccounts?.[0]?.toLowerCase() === signerAddress.toLowerCase()
});

console.log("Comptes du fournisseur :", providerAccounts);
console.log("Adresse Ethers :", signerAddress);

if (!Array.isArray(providerAccounts) || providerAccounts.length === 0) {
  throw new Error("Aucun compte disponible dans le fournisseur.");
}

const providerAddress = getAddress(providerAccounts[0]);

if (providerAddress.toLowerCase() !== signerAddress.toLowerCase()) {
  throw new Error("Les adresses du fournisseur et d'Ethers sont différentes.");
}

    const connectedAddress = getAddress(walletAddress);

    if (
      signerAddress.toLowerCase() !==
      connectedAddress.toLowerCase()
    ) {
      throw new Error(
        "Le signataire ne correspond pas au wallet connecté."
      );
    }

    console.log("Adresse signataire :", signerAddress);
    console.log("Adresse connectée :", connectedAddress);
    console.log("Fournisseur disponible :", !!walletProvider);

    // 3. Création du message
    currentStep = "Préparation du message de signature";
    setProfileStatus(currentStep + "...");

    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);

    const nonce = Array.from(
      bytes,
      b => b.toString(16).padStart(2, "0")
    ).join("");

    const domain = "hypernova-testnet.vercel.app";
    const uri = "https://hypernova-testnet.vercel.app/";
    const issuedAt = new Date().toISOString();

    const message =
      domain +
      " wants you to sign in with your Ethereum account:\n" +
      signerAddress +
      "\n\n" +
      "Authentification HYPERNOVA. Cette signature ne déclenche aucune transaction.\n\n" +
      "URI: " + uri + "\n" +
      "Version: 1\n" +
      "Chain ID: " + chainId + "\n" +
      "Nonce: " + nonce + "\n" +
      "Issued At: " + issuedAt;

    // 4. Signature du wallet
    currentStep = "Signature MetaMask";
    setProfileStatus(
      "Confirme le message dans ton wallet. Aucune transaction ne sera envoyée."
    );

    
const messageHex =
  "0x" +
  Array.from(new TextEncoder().encode(message))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");

const signature = await walletProvider.request({
  method: "personal_sign",
  params: [messageHex, signerAddress]
});
    

    if (!signature) {
      throw new Error("Aucune signature reçue du wallet.");
    }

    // 5. Authentification Supabase
    currentStep = "Authentification Supabase";
    setProfileStatus(currentStep + "...");

    const { data: authData, error: authError } =
      await supabase.auth.signInWithWeb3({
        chain: "ethereum",
        message,
        signature
      });

    if (authError) throw authError;

    const userId = authData?.user?.id;

    if (!userId) {
      throw new Error(
        "Utilisateur Supabase non authentifié."
      );
    }

    // 6. Enregistrement du profil
    currentStep = "Enregistrement du profil";
    setProfileStatus(currentStep + "...");

    const normalizedAddress = signerAddress.toLowerCase();

    const { error: profileError } = await supabase
      .from("profiles")
      .insert({
        id: userId,
        username: "nova_" + normalizedAddress.slice(2, 10),
        display_name: "HYPERNOVA User"
      });

    if (
      profileError &&
      profileError.code !== "23505"
    ) {
      throw profileError;
    }

    // 7. Vérification du wallet enregistré
    currentStep = "Vérification du wallet";

    const { data: walletLink, error: lookupError } =
      await supabase
        .from("wallets")
        .select("id")
        .eq("user_id", userId)
        .eq("address", normalizedAddress)
        .maybeSingle();

    if (lookupError) throw lookupError;

    if (!walletLink) {
      const { error: walletError } = await supabase
        .from("wallets")
        .insert({
          id: crypto.randomUUID(),
          user_id: userId,
          address: normalizedAddress,
          chain_id: chainId,
          verified: false
        });

      if (walletError) throw walletError;
    }
    // 7.1 Validation sécurisée du portefeuille signé
currentStep = "Validation du portefeuille";
setProfileStatus(currentStep + "...");

const { data: verifiedWallet, error: verifyWalletError } =
  await supabase.rpc("faucet_verify_my_wallet", {
    p_wallet_address: normalizedAddress
  });

if (verifyWalletError) throw verifyWalletError;

if (verifiedWallet !== true) {
  throw new Error("La vérification du portefeuille a échoué.");
}

    // 8. Lecture du profil
    currentStep = "Lecture du profil";

    const { data: profile, error: readError } =
      await supabase
        .from("profiles")
        .select("id, username, display_name")
        .eq("id", userId)
        .single();

    if (readError) throw readError;

    setProfileData(profile);

    // 9. Attribution des XP
    currentStep = "Attribution des XP";
    setProfileStatus(currentStep + "...");

    const { data: xpAward, error: xpAwardError } =
      await supabase.functions.invoke("clever-action", {
        body: {}
      });

    if (xpAwardError) {
      console.error("Erreur attribution XP :", xpAwardError);

      setProfileStatus(
        "Profil enregistré, mais erreur XP : " +
        xpAwardError.message
      );
    } else {
      console.log("Résultat récompense XP :", xpAward);

      setProfileStatus(
        "Profil enregistré. " +
        
      (xpAward?.message || "Vérification des XP terminée.")
      );
    }

  } catch (error) {
    const params = error?.info?.payload?.params;

    const diagnostic = Array.isArray(params)
      ? params.map((p, i) => {
          const value = String(p);
          const isAddress = /^0x[a-fA-F0-9]{40}$/.test(value);

          return "Paramètre " + i +
            " : longueur " + value.length +
            ", adresse valide : " + isAddress;
        }).join(" | ")
      : "Paramètres non accessibles";

    console.error("Diagnostic signature :", error);

    setProfileStatus(
      "Erreur signature : " +
      (error.message || String(error)) +
      " | " + diagnostic
    );

  } finally {
    setSyncingProfile(false);
  }
}
  function selectRecoveryMethod(method) {
  setRecoveryMethod(method);
  setRecoveryStatus("");
  }
  async function verifyRecoveredWallet() {
  if (recoveringWallet) return;

  setRecoveringWallet(true);
  setRecoveryStatus("");

  try {
    if (!isConnected || !address) {
      setRecoveryStatus(
        "Connectez votre portefeuille Reown pour continuer."
      );
      await open();
      return;
    }

    if (!walletProvider) {
      throw new Error("Fournisseur Reown indisponible.");
    }

    const provider = new BrowserProvider(walletProvider);
    const signer = await provider.getSigner();

    const signerAddress = getAddress(await signer.getAddress());
    const normalizedAddress = getAddress(address);

    if (signerAddress.toLowerCase() !== normalizedAddress.toLowerCase()) {
      throw new Error("L'adresse du portefeuille ne correspond pas.");
    }

    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);

    const nonce = Array.from(
      bytes,
      b => b.toString(16).padStart(2, "0")
    ).join("");

    const domain = "hypernova-testnet.vercel.app";
    const uri = "https://hypernova-testnet.vercel.app/";
    const issuedAt = new Date().toISOString();

    const message =
      domain +
      " wants you to sign in with your Ethereum account:\n" +
      signerAddress +
      "\n\n" +
      "Vérification de récupération HYPERNOVA. Cette signature ne déclenche aucune transaction.\n\n" +
      "URI: " + uri + "\n" +
      "Version: 1\n" +
      "Chain ID: " + chainId + "\n" +
      "Nonce: " + nonce + "\n" +
      "Issued At: " + issuedAt;

    setRecoveryStatus(
      "Confirme le message dans ton wallet. Aucune transaction ne sera envoyée."
    );

    const messageHex =
      "0x" +
      Array.from(new TextEncoder().encode(message))
        .map(b => b.toString(16).padStart(2, "0"))
        .join("");

    const signature = await walletProvider.request({
      method: "personal_sign",
      params: [messageHex, signerAddress]
    });

    if (!signature) {
      throw new Error("Aucune signature reçue.");
    }

    const { data: authData, error: authError } =
      await supabase.auth.signInWithWeb3({
        chain: "ethereum",
        message,
        signature
      });

    if (authError) throw authError;

    const userId = authData?.user?.id;

    if (!userId) {
      throw new Error("Identité Supabase introuvable.");
    }

    const { data: savedWallet, error: walletError } =
      await supabase
        .from("wallets")
        .select("id, address, chain_id, verified")
        .eq("user_id", userId)
        .ilike("address", normalizedAddress)
        .maybeSingle();

    if (walletError) throw walletError;

    if (!savedWallet) {
      setRecoveryStatus(
        "Authentification réussie, mais aucun portefeuille correspondant n'a été retrouvé dans ce compte HYPERNOVA."
      );
      return;
    }
    const { data: recoveredProfile, error: profileError } =
  await supabase
    .from("profiles")
    .select("id, username, display_name")
    .eq("id", userId)
    .maybeSingle();

if (profileError) throw profileError;

if (recoveredProfile) {
  setProfileData(recoveredProfile);
}

    setRecoveryStatus(
      "Portefeuille retrouvé : " +
      savedWallet.address +
      ". Réseau enregistré : " +
      savedWallet.chain_id +
      ". Cette vérification ne récupère pas la clé privée."
    );

  } catch (error) {
    setRecoveryStatus(
      error?.message || "La vérification du portefeuille a échoué."
    );
  } finally {
    setRecoveringWallet(false);
  }
  }
  async function saveProfileName() {
  const name = displayNameInput.trim();

  if (!name) {
    setProfileStatus("Entre un nom d'utilisateur.");
    return;
  }

  if (!profileData?.id) {
    setProfileStatus("Synchronise d'abord ton profil.");
    return;
  }

  setSavingProfile(true);

  try {
    const { data, error } = await supabase
      .from("profiles")
      .update({ display_name: name })
      .eq("id", profileData.id)
      .select("id, username, display_name")
      .single();

    if (error) throw error;

    setProfileData(data);
    setDisplayNameInput(data.display_name || "");

    setProfileStatus("Nom d'utilisateur enregistré.");

  } catch (error) {
    setProfileStatus(
      error.message || "Impossible d'enregistrer le nom."
    );
  } finally {
    setSavingProfile(false);
  }
  }

async function loadXP() {
  
  setXpLoading(true);
  setXpError("");

  try {
    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError) throw userError;

    const userId = userData?.user?.id;

    if (!userId) {
      setXpTotal(0);
      setXpHistory([]);
      setXpError(
        "Connecte ton wallet et synchronise ton profil pour consulter tes XP."
      );
      return;
    }

    const { data: total, error: totalError } =
      await supabase.rpc("get_my_xp_total");

    if (totalError) throw totalError;

    const { data, error } = await supabase
      .from("xp_transactions")
      .select("id, activity_key, points, description, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) throw error;

    setXpTotal(Number(total || 0));
    setXpHistory(data || []);

  } catch (error) {
    console.error("Erreur XP :", error);
    setXpError(
      error.message || "Impossible de charger les XP."
    );
  } finally {
    setXpLoading(false);
  }
  }
  useEffect(() => {
  if (profileData) {
    setDisplayNameInput(profileData.display_name || "");
  }
}, [profileData]);
  
    useEffect(() => {
  if (isConnected && address) {
    setProfileData(null);
    setProfileStatus(
      "Wallet connecté. Appuie sur le bouton pour signer et créer ton profil."
    );
  } else {
    setProfileData(null);
    setProfileStatus(
      "Connecte ton wallet pour créer ton profil."
    );
  }
}, [address, isConnected]);
  useEffect(() => {
    loadBalance();
  }, [address, isConnected, chainId]);
  useEffect(() => {
  if (tab === "XP" || tab === "Missions") {
    loadXP();
  }
}, [tab]);
  useEffect(() => {
  let active = true;

  async function checkAdmin() {
    try {
      const { data: userData } =
        await supabase.auth.getUser();

      if (!userData?.user) {
        if (active) setIsHypernovaAdmin(false);
        return;
      }

      const { data, error } =
        await supabase.rpc("is_hypernova_admin");

      if (error) throw error;

      if (active) {
        setIsHypernovaAdmin(data === true);
      }
    } catch (error) {
      console.error("Vérification admin :", error);
      if (active) setIsHypernovaAdmin(false);
    }
  }

  checkAdmin();

  return () => {
    active = false;
  };
}, [address, isConnected, profileData]);

  async function changeNetwork(id) {
    try {
      const selected = networks.find(n => n.id === id);

      if (selected) {
        await network.switchNetwork(selected);
      }
    } catch (error) {
      setMessage("Impossible de changer de réseau.");
    }
  }

  
async function disconnectWallet() {
  try {
    const { error: signOutError } =
      await supabase.auth.signOut();

    if (signOutError) throw signOutError;

    setIsHypernovaAdmin(false);
    setTab("Accueil");
    setXpTotal(0);
    setXpHistory([]);
    setXpError("");
    setProfileData(null);
    setDisplayNameInput("");
    setProfileStatus(
      "Connecte ton wallet pour créer ton profil."
    );
    setBalance("—");
    setTokenBalances([]);

    try {
      await disconnect();
      setMessage(
        "Compte HYPERNOVA et portefeuille déconnectés."
      );
    } catch (walletError) {
      setMessage(
        "Compte HYPERNOVA déconnecté. Déconnexion du portefeuille à vérifier."
      );
    }
  } catch (error) {
    setMessage(
      error.message ||
      "Impossible de déconnecter le compte HYPERNOVA."
    );
  }
}
    function panel(title, content) {
    return (
      <View style={s.panel}>
        <Text style={s.panelTitle}>{title}</Text>
        {content}
      </View>
    );
    }
  

  function action(label, callback, secondary = false, disabled = false) {
    return (
      <TouchableOpacity
  onPress={callback}
  disabled={disabled}
  style={[
    s.button,
    secondary && s.secondary,
    disabled && { opacity: 0.5 }
  ]}
>
        <Text style={s.buttonText}>{label}</Text>
      </TouchableOpacity>
    );
  }

  function renderContent() {
        if (tab === "Dépôt") {
      return (
        <DepositPortal
          address={address}
          isConnected={isConnected}
          activeNetwork={activeNetwork}
          networks={networks}
          onSelectNetwork={changeNetwork}
        />
      );
        }
    if (tab === "Retraits") {
  return (
    <WithdrawalPortal
  address={address}
  isConnected={isConnected}
  activeNetwork={activeNetwork}
  networks={networks}
  onSelectNetwork={changeNetwork}
  walletProvider={walletProvider}
/>
  );
    }
    if (tab === "Historique") {
  return (
    <TransactionHistory
      address={address}
      isConnected={isConnected}
      networks={networks}
    />
  );
    }
    if (tab === "Accueil") {
      return (
        <>
          {panel(
            "WALLET GUARDIAN",
            <>
              {isConnected ? (
                <>
                  <Text style={s.success}>
                    ● Portefeuille connecté
                  </Text>

                  <Text selectable style={s.address}>
                    {address}
                  </Text>

                  <Text style={s.muted}>
                    {activeNetwork.name}
                  </Text>
      <Text style={s.muted}>
  Surveillance : {walletGuardian.status}
</Text>

{walletGuardian.events.map(event => (
  <View key={event.id}>
    <Text style={s.warning}>
      ⚠ {event.message} — {event.date}
    </Text>

    {event.status === "RESOLVED" && (
      <Text style={s.success}>
        ✓ ALERTE RÉSOLUE
        {event.resolvedDate ? " — " + event.resolvedDate : ""}
      </Text>
    )}
  </View>
))}

                  {action(
                    "DÉCONNECTER",
                    disconnectWallet,
                    true
                  )}
                </>
              ) : (
                <>
                  <Text style={s.muted}>
                    Connecte ton portefeuille EVM avec Reown.
                    Plusieurs wallets compatibles sont disponibles.
                  </Text>

                  {action(
                    "CONNECTER MON WALLET",
                    () => open()
                  )}
                </>
              )}
            </>
          )}

          {panel(
            "SOLDE DU PORTEFEUILLE",
            <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
  <TokenIcon
    symbol={activeNetwork.nativeCurrency.symbol}
    chainId={activeNetwork.id}
    size={34}
  />

  <Text style={s.big}>
    {busy
      ? "Chargement..."
      : balance + " " +
        activeNetwork.nativeCurrency.symbol}
  </Text>
</View>
{(chainId === 998 ? getTokens("hyperevm") : tokenBalances).length > 0 ? (
  <View style={{ marginTop: 12 }}>
    <Text style={{ color: "#00D5FF", fontWeight: "bold", marginBottom: 6 }}>
      ACTIFS ERC-20
    </Text>

    {(chainId === 998
      ? getTokens("hyperevm").map(token => ({
          ...token,
          amount: tokenBalances.find(
            item => item.address?.toLowerCase() === token.address.toLowerCase()
          )?.amount ?? "—"
        }))
      : tokenBalances
    ).map(token => (
      <View
        key={token.address}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          marginTop: 6
        }}
      >
        <TokenIcon
          symbol={token.symbol}
          chainId={activeNetwork.id}
          size={24}
        />
        <Text style={{ color: "#A8B8CC", fontSize: 13 }}>
          {token.amount} {token.symbol}
        </Text>
      </View>
    ))}
  </View>
) : null}

              {action(
                "ACTUALISER",
                loadBalance,
                true
              )}
            </>
          )}

          {panel(
  "RÉSEAUX TESTNET",
  networks.map(n => (
  <TouchableOpacity
    key={n.id}
    style={s.networkRow}
    onPress={() => changeNetwork(n.id)}
  >
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <TokenIcon
        symbol={n.nativeCurrency.symbol}
        chainId={n.id}
        size={30}
      />

      <View>
        <Text style={s.white}>
          {n.name}
        </Text>

        <Text style={s.muted}>
          {n.nativeCurrency.symbol} · Chain ID {n.id}
          {chainId === n.id ? " · ACTIF" : ""}
        </Text>
      </View>
    </View>
    </TouchableOpacity>
))
          )}
        </>
      );
    }

    if (tab === "Marchés") {
  return (
    <MarketsPortal
      networks={networks}
      activeNetwork={activeNetwork}
      onSelectNetwork={changeNetwork}
    />
  );
    }

    if (tab === "Explorer") {
      return panel(
        "EXPLORATEUR",
        <>
          <Text style={s.muted}>
            Réseau : {activeNetwork.name}
          </Text>

          <Text style={s.muted}>
            Consulte les transactions sur l'explorateur
            du réseau.
          </Text>

          {action(
            "OUVRIR L'EXPLORATEUR",
            () => {
              if (typeof window !== "undefined") {
                window.open(
                  activeNetwork.blockExplorers.default.url,
                  "_blank"
                );
              }
            }
          )}
        </>
      );
    }

    if (tab === "Faucet") {
      return panel(
        "MULTITOKEN FAUCET",
        <>
          <Text style={s.muted}>
            Distribution de tokens de test prévue.
          </Text>

          <Text style={s.warning}>
            Faucet non activé. La limite de 12 heures
            devra être vérifiée côté serveur.
          </Text>
        </>
      );
    }

    
if (tab === "Missions") {
  const todayDakar = new Date().toLocaleDateString("fr-CA", {
    timeZone: "Africa/Dakar"
  });

  const dailyClaimed = xpHistory.some(item =>
    item.activity_key === "daily_login" &&
    item.created_at &&
    new Date(item.created_at).toLocaleDateString("fr-CA", {
      timeZone: "Africa/Dakar"
    }) === todayDakar
  );

  return panel(
    "MISSIONS HYPERNOVA",
    <>
      <Text style={s.muted}>TON SOLDE TOTAL</Text>

      <Text style={s.big}>
        {xpLoading ? "Chargement..." : xpTotal + " XP"}
      </Text>

      <Text style={s.panelTitle}>
        MISSION QUOTIDIENNE
      </Text>

      <Text style={s.white}>
        Se connecter chaque jour à HYPERNOVA
      </Text>

      <Text style={s.muted}>
        Récompense : 5 XP
      </Text>

      <Text style={dailyClaimed ? s.white : s.warning}>
        {dailyClaimed ? "MISSION RÉCLAMÉE AUJOURD'HUI" : "MISSION EN ATTENTE DE VALIDATION"}
      </Text>

      <Text style={s.muted}>
        La récompense est attribuée lors de la synchronisation du profil.
      </Text>

      {action("ACTUALISER MES XP", loadXP, true, xpLoading)}

      {xpError ? (
        <Text style={s.warning}>{xpError}</Text>
      ) : null}
    </>
  );
}if (tab === "XP") {
  return panel(
    "HYPERNOVA XP",
    <>
      <Text style={s.muted}>SOLDE TOTAL</Text>

      <Text style={s.big}>
        {xpLoading ? "Chargement..." : xpTotal + " XP"}
      </Text>

      {action(
        "ACTUALISER MES XP",
        loadXP,
        true,
        xpLoading
      )}

      {xpError ? (
        <Text style={s.warning}>{xpError}</Text>
      ) : null}

      <Text style={s.panelTitle}>
        HISTORIQUE DES ACTIVITÉS
      </Text>

      {xpHistory.length === 0 && !xpLoading ? (
        <Text style={s.muted}>
          Aucun XP attribué pour le moment.
          Les points apparaîtront ici après validation
          sécurisée des activités.
        </Text>
      ) : null}

      {xpHistory.map(item => (
        <View key={item.id} style={s.networkRow}>
          <Text style={s.white}>
            +{item.points} XP ·{" "}
            {item.description || item.activity_key}
          </Text>

          <Text style={s.muted}>
            {item.created_at
              ? new Date(item.created_at).toLocaleString()
              : "Date indisponible"}
          </Text>
        </View>
      ))}
    </>
  );
}

    if (tab === "Publicités") {
  return <AdvertiserPortal />;
    }
if (tab === "Administration") {
  if (!isHypernovaAdmin) {
    return panel(
      "ACCÈS REFUSÉ",
      <Text style={s.warning}>
        Accès réservé à l'administrateur HYPERNOVA.
      </Text>
    );
  }

  return (
  <HypernovaControlCenter
    walletProvider={walletProvider}
    address={address}
    chainId={chainId}
    onSelectNetwork={changeNetwork}
  />
);
}

    return panel(
      "PROFIL & SÉCURITÉ",
      <>
        <Text style={s.muted}>
          Adresse : {shortAddress(address) || "Non connecté"}
        </Text>

        <Text style={s.muted}>
          Réseau : {activeNetwork.name}
        </Text>

        <Text style={s.muted}>
          HYPERNOVA ne demande jamais de phrase secrète
          ni de clé privée.
        </Text>
        <Text style={s.panelTitle}>
          MON PROFIL HYPERNOVA
        </Text>

        <Text style={s.muted}>
          Nom : {profileData?.display_name || "Non enregistré"}
        </Text>

        <Text style={s.muted}>
          Identifiant : {profileData?.username || "—"}
        </Text>
          <TextInput
  style={{
    backgroundColor: "#182333",
    color: "#FFFFFF",
    padding: 12,
    borderRadius: 8,
    marginVertical: 10
  }}
  placeholder="Choisis ton nom d'utilisateur"
  placeholderTextColor="#AAAAAA"
  value={displayNameInput}
  onChangeText={setDisplayNameInput}
  maxLength={30}
/>

{action(
  savingProfile ? "ENREGISTREMENT..." : "ENREGISTRER MON NOM",
  saveProfileName,
  true,
  savingProfile
)}

        <Text style={s.muted}>
          Statut : {profileStatus}
        </Text>

        {isConnected ? (
  action(
    syncingProfile
      ? "ENREGISTREMENT..."
      : "SYNCHRONISER MON PROFIL",
    () => syncWalletProfile(address),
    true,
    syncingProfile
  )
) : null}
{isConnected
  ? action(
      "GÉRER LA SAUVEGARDE DU PORTEFEUILLE",
      () => open({ view: "Account" }),
      true
    )
  : null}
 {action(
  "RÉCUPÉRER MON PORTEFEUILLE",
  () => selectRecoveryMethod("choose"),
  true
)}
{recoveryMethod === "choose" ? (
  <View style={{
    backgroundColor: "#182333",
    padding: 15,
    borderRadius: 12,
    marginVertical: 12
  }}>
    <Text style={s.subtitle}>
      CHOISIR LA MÉTHODE DE RÉCUPÉRATION
    </Text>

    {action(
      "RÉCUPÉRATION METAMASK",
      () => selectRecoveryMethod("metamask"),
      true
    )}

    {action(
      "RÉCUPÉRATION REOWN E-MAIL",
      () => selectRecoveryMethod("reown"),
      true
    )}
  </View>
) : null}

{recoveryMethod === "metamask" ? (
  <View>
    <Text style={s.muted}>
      Ouvre l'application officielle MetaMask sur ton appareil.
      Choisis Importer un portefeuille et restaure-le avec ta
      phrase de récupération directement dans MetaMask.
      Ne saisis jamais cette phrase dans HYPERNOVA.
    </Text>
 {action(
  recoveringWallet
    ? "VÉRIFICATION EN COURS..."
    : "VÉRIFIER ET SYNCHRONISER MON PORTEFEUILLE",
  verifyRecoveredWallet,
  true,
  recoveringWallet
)}

    {action(
      "RETOUR",
      () => selectRecoveryMethod("choose"),
      true
    )}
  </View>
) : null}

{recoveryMethod === "reown" ? (
  <View>
    <Text style={s.muted}>
      Ouvre Reown et utilise le même compte e-mail que celui
      associé à ton portefeuille. La récupération dépend du
      mécanisme de sauvegarde disponible pour ce portefeuille.
    </Text>

    {action(
  "OUVRIR REOWN",
  () => Linking.openURL("https://secure.reown.com/dashboard"),
  true
)}

    {action(
      "RETOUR",
      () => selectRecoveryMethod("choose"),
      true
    )}
  </View>
) : null}

        {isConnected
          ? action("DÉCONNECTER", disconnectWallet, true)
          : action("CONNECTER MON WALLET", () => open())}
 {recoveryStatus ? (
  <Text style={s.muted}>
    {recoveryStatus}
  </Text>
) : null}
<Text style={s.muted}>
  Supabase : {supabaseStatus}
</Text>

<TouchableOpacity
  style={s.button}
  disabled={testingSupabase}
  onPress={async () => {
    setTestingSupabase(true);
    setSupabaseStatus("Connexion en cours...");

    const result = await testSupabaseConnection();

    setSupabaseStatus(result);
    setTestingSupabase(false);
  }}
>
  <Text style={s.buttonText}>
    {testingSupabase ? "TEST EN COURS..." : "TESTER SUPABASE"}
  </Text>
</TouchableOpacity>
      </>
    );
  }

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
    >
      <Text style={s.logo}>HYPERNOVA</Text>
        <Text style={s.warning}>
  Diagnostic : {walletStatus}
</Text>

<Text style={s.warning}>
  Adresse : {account.address || "Aucune adresse détectée"}
</Text>

      <Text style={s.subtitle}>
        MULTICHAIN · NON-CUSTODIAL · TESTNET
      </Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.nav}
      >
        {tabs
  .filter(item => item !== "Administration" || isHypernovaAdmin)
  .map(item => (
          <TouchableOpacity
            key={item}
            onPress={() => setTab(item)}
            style={[
              s.navItem,
              tab === item && s.navActive
            ]}
          >
            <Text style={s.navText}>
              {item}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {message ? (
        <Text style={s.warning}>{message}</Text>
      ) : null}

      {busy ? (
        <ActivityIndicator color="#00D5FF" />
      ) : null}

      {renderContent()}

      <Text style={s.footer}>
        HYPERNOVA © 2026 · VERSION TESTNET UNIQUEMENT
      </Text>
    </ScrollView>
  );
}

class WebErrorBoundary extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      error: null
    };
  }

  static getDerivedStateFromError(error) {
    return {
      error
    };
  }

  componentDidCatch(error) {
    console.error(
      "HYPERNOVA web render error:",
      error
    );
  }

  render() {
    if (this.state.error) {
      const message =
        this.state.error.message ||
        String(this.state.error);

      return (
        <View style={s.screen}>
          <Text style={s.logo}>
            HYPERNOVA
          </Text>

          <Text style={s.warning}>
            ERREUR AU DÉMARRAGE DE L'APPLICATION WEB :
          </Text>

          <Text selectable style={s.address}>
            {message}
          </Text>
        </View>
      );
    }

    return this.props.children;
  }
}

export default function AppWeb() {
  if (appKitInitError) {
    return (
      <View style={s.screen}>
        <Text style={s.logo}>
          HYPERNOVA
        </Text>

        <Text style={s.warning}>
          ERREUR D'INITIALISATION REOWN :
        </Text>

        <Text selectable style={s.address}>
          {appKitInitError}
        </Text>
      </View>
    );
  }

  return (
    <WebErrorBoundary>
      <AppContent />
    </WebErrorBoundary>
  );
}

const s = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#050816"
  },

  content: {
    padding: 18,
    paddingTop: 40,
    paddingBottom: 36
  },

  logo: {
    color: "#00D5FF",
    fontSize: 32,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 2
  },

  subtitle: {
    color: "#9AAAC5",
    fontSize: 10,
    textAlign: "center",
    letterSpacing: 2,
    marginTop: 5,
    marginBottom: 20
  },

  nav: {
    marginBottom: 18,
    flexGrow: 0
  },

  navItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginRight: 7,
    borderRadius: 10,
    backgroundColor: "#111B32"
  },

  navActive: {
    backgroundColor: "#075B91",
    borderWidth: 1,
    borderColor: "#00D5FF"
  },

  navText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700"
  },

  panel: {
    backgroundColor: "#111B32",
    borderWidth: 1,
    borderColor: "#20385C",
    borderRadius: 15,
    padding: 17,
    marginBottom: 14
  },

  panelTitle: {
    color: "#00D5FF",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 13
  },

  big: {
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "900",
    marginVertical: 8
  },

    address: {
    color: "#FFFFFF",
    fontSize: 12,
    marginVertical: 7
  },

  muted: {
    color: "#9AAAC5",
    fontSize: 12,
    lineHeight: 19,
    marginTop: 4
  },

  white: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13
  },

  success: {
    color: "#45D6A0",
    fontWeight: "800"
  },

  warning: {
    color: "#FFCA76",
    fontSize: 12,
    lineHeight: 19,
    marginVertical: 8
  },

  button: {
    backgroundColor: "#087DCE",
    padding: 13,
    borderRadius: 10,
    marginTop: 12
  },

  secondary: {
    backgroundColor: "#34445E"
  },

  buttonText: {
    color: "#FFFFFF",
    textAlign: "center",
    fontWeight: "900",
    fontSize: 12
  },

  networkRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#24334D"
  },

  footer: {
    color: "#72819B",
    textAlign: "center",
    fontSize: 9,
    marginTop: 15
  }
});
