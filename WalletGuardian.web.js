import { useEffect, useRef, useState } from "react";
import { supabase } from "./src/supabase";

export default function useWalletGuardian({
  address,
  chainId,
  isConnected,
  walletProvider
}) {
  const previous = useRef({
    address: address || null,
    chainId: chainId || null
  });

  const [events, setEvents] = useState([]);
  const pendingDisconnectInsert = useRef(Promise.resolve());
const previousConnection = useRef(Boolean(isConnected));
    useEffect(() => {
    let active = true;

    async function loadAlerts() {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) {
        console.error("Session Wallet Guardian :", sessionError);
        return;
      }

      const userId = sessionData?.session?.user?.id;
      if (!userId || !active) return;

      const { data, error } = await supabase
  .from("security_alerts")
  .select("id, wallet_address, description, alert_type, created_at, status, resolved_at")
  .eq("user_id", userId)
.neq("alert_type", "network_changed")
.order("created_at", { ascending: false })
  .limit(50);

      if (error) {
        console.error("Chargement des alertes impossible :", error);
        return;
      }

      const now = Date.now();
const tenMinutes = 10 * 60 * 1000;

const visibleAlerts = data.filter(item => {
  if ((item.status || "ACTIVE").toUpperCase() !== "RESOLVED") {
    return true;
  }

  if (!item.resolved_at) return true;

  const resolvedAt = new Date(item.resolved_at).getTime();

  return Number.isFinite(resolvedAt) &&
    now - resolvedAt < tenMinutes;
});

if (active && visibleAlerts) {
  setEvents(visibleAlerts.map(item => ({
    id: item.id,
    message: item.description || item.alert_type,
    date: new Date(item.created_at).toLocaleString("fr-FR"),
    status: (item.status || "ACTIVE").toUpperCase(),
        resolvedDate: item.resolved_at
      ? new Date(item.resolved_at).toLocaleString("fr-FR")
      : null,
    resolvedAt: item.resolved_at || null,
    alertType: item.alert_type,
    walletAddress: item.wallet_address
  })));
}
    }

    loadAlerts();

    const { data: authListener } =
      supabase.auth.onAuthStateChange((event, session) => {
        if (session?.user?.id) {
          loadAlerts();
        }
      });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);
    useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const tenMinutes = 10 * 60 * 1000;

      setEvents(current =>
        current.filter(event => {
          if ((event.status || "ACTIVE").toUpperCase() !== "RESOLVED") {
            return true;
          }

          if (!event.resolvedAt) return true;

          const resolvedAt = new Date(event.resolvedAt).getTime();

          return !Number.isFinite(resolvedAt) ||
            now - resolvedAt < tenMinutes;
        })
      );
    }, 30 * 1000);

    return () => clearInterval(interval);
  }, []);

  async function recordAlert(event, alertType, severity, walletAddress, eventChainId) {
    const alert = {
  id: Date.now(),
  message: event,
  date: new Date().toLocaleString(),
  status: "ACTIVE",
  alertType,
  walletAddress
};

    setEvents(current => [alert, ...current].slice(0, 20));

    if (!walletAddress || !eventChainId) return;

    const { data, error: userError } = await supabase.auth.getUser();
    const userId = data?.user?.id;

    if (userError || !userId) {
      console.error("Wallet Guardian : utilisateur introuvable", userError);
      return;
    }

    const { error } = await supabase
      .from("security_alerts")
      .insert({
        user_id: userId,
        wallet_address: walletAddress,
        chain_id: Number(eventChainId),
        alert_type: alertType,
        description: event,
        severity
      });

    if (error) {
      console.error("Erreur Wallet Guardian :", error);
    }
  }
  async function resolveWalletDisconnect(walletAddress) {
  await pendingDisconnectInsert.current;

  const { data: resolvedCount, error } = await supabase.rpc(
    "resolve_my_wallet_disconnect",
    { p_wallet_address: walletAddress }
  );

  if (error) {
    console.error("Résolution automatique impossible :", error);
    return;
  }

  if (!resolvedCount) return;

  const { data: userData, error: userError } =
    await supabase.auth.getUser();

  const userId = userData?.user?.id;

  if (userError || !userId) return;

  const { data, error: alertsError } = await supabase
    .from("security_alerts")
    .select("id, wallet_address, description, alert_type, created_at, status, resolved_at")
    .eq("user_id", userId)
.neq("alert_type", "network_changed")
.order("created_at", { ascending: false })
    .limit(50);

  if (alertsError || !data) return;

  const now = Date.now();
  const tenMinutes = 10 * 60 * 1000;

  const visibleAlerts = data.filter(item => {
    if ((item.status || "ACTIVE").toUpperCase() !== "RESOLVED") {
      return true;
    }

    if (!item.resolved_at) return true;

    const resolvedAt = new Date(item.resolved_at).getTime();

    return Number.isFinite(resolvedAt) &&
      now - resolvedAt < tenMinutes;
  });

  setEvents(visibleAlerts.map(item => ({
    id: item.id,
    message: item.description || item.alert_type,
    date: new Date(item.created_at).toLocaleString("fr-FR"),
    status: (item.status || "ACTIVE").toUpperCase(),
        resolvedDate: item.resolved_at
      ? new Date(item.resolved_at).toLocaleString("fr-FR")
      : null,
    resolvedAt: item.resolved_at || null,
    alertType: item.alert_type,
    walletAddress: item.wallet_address
  })));
  }

  useEffect(() => {
    const old = previous.current;
    const nextAddress = address || null;
    const nextChainId = chainId || null;
    if (!old.address && nextAddress) {
  resolveWalletDisconnect(nextAddress);
    }

    let event = null;
    let alertType = null;
    let severity = "low";

    if (old.address && !nextAddress) {
      event = "Portefeuille déconnecté";
      alertType = "wallet_disconnected";
      severity = "medium";
    } else if (
      old.address &&
      nextAddress &&
      old.address.toLowerCase() !== nextAddress.toLowerCase()
    ) {
            event = "Changement de portefeuille détecté";
      alertType = "wallet_changed";
      severity = "high";
    }

    previous.current = {
      address: nextAddress,
      chainId: nextChainId ?? old.chainId
    };

    if (event) {
  const recordPromise = recordAlert(
    event,
    alertType,
    severity,
    old.address || nextAddress,
    nextChainId || old.chainId
  );

  if (alertType === "wallet_disconnected") {
    pendingDisconnectInsert.current = recordPromise;
  }
    }
  }, [address, chainId]);

  useEffect(() => {
    if (!walletProvider?.on) return;

    const handleChainChanged = (newChainId) => {
      const parsedChainId =
        typeof newChainId === "string"
          ? Number.parseInt(newChainId, 16)
          : Number(newChainId);

      if (!Number.isFinite(parsedChainId)) return;

      const oldChainId = previous.current.chainId;

            previous.current.chainId = parsedChainId;
    };

    walletProvider.on("chainChanged", handleChainChanged);

    return () => {
      if (walletProvider.removeListener) {
        walletProvider.removeListener(
          "chainChanged",
          handleChainChanged
        );
      }
    };
  }, [walletProvider, address]);

  return {
    status: isConnected
      ? "Portefeuille connecté"
      : "Portefeuille déconnecté",
    events
  };
      }
