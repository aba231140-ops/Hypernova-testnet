
import { useEffect, useRef, useState } from "react";
import { supabase } from "./src/supabase";

export default function useWalletGuardian({
  address,
  chainId,
  isConnected
}) {
    const previous = useRef({
    address: address || null,
    chainId: chainId || null
  });

  const [events, setEvents] = useState([]);
  const [pendingAlerts, setPendingAlerts] = useState([]);

  useEffect(() => {
    const old = previous.current;
    const nextAddress = address || null;
    const nextChainId = chainId || null;

    let event = null;

    if (old.address && !nextAddress) {
      event = "Portefeuille déconnecté";
    } else if (
      old.address &&
      nextAddress &&
      old.address.toLowerCase() !== nextAddress.toLowerCase()
    ) {
      event = "Changement de portefeuille détecté";
    } else if (
      old.chainId != null &&
nextChainId != null &&
Number(old.chainId) !== Number(nextChainId)
    ) {
      event = "Changement de réseau détecté";
    }

    previous.current = {
  address: nextAddress,
  chainId: nextChainId ?? old.chainId
};

    if (event) {
  const alert = {
    id: Date.now(),
    message: event,
    date: new Date().toLocaleString()
  };

  setEvents(current => [
    alert,
    ...current
  ].slice(0, 20));

  const alertType =
    event === "Portefeuille déconnecté"
      ? "wallet_disconnected"
      : event === "Changement de portefeuille détecté"
      ? "wallet_changed"
      : "network_changed";

  const severity =
    alertType === "wallet_changed"
      ? "high"
      : alertType === "wallet_disconnected"
      ? "medium"
      : "low";

  const walletAddress = old.address || nextAddress;
  const eventChainId = old.chainId || nextChainId;

  if (walletAddress && eventChainId) {
    (async () => {
      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      const userId = userData?.user?.id;

      if (userError || !userId) return;

      const { error } = await supabase
        .from("security_alerts")
        .insert({
          user_id: userId,
          wallet_address: walletAddress,
          chain_id: eventChainId,
          alert_type: alertType,
          description: event,
          severity
        });

      if (error) {
        console.error("Erreur Wallet Guardian :", error);
      }
    })();
  }
    }
  }, [address, chainId]);

  return {
    status: isConnected
      ? "Portefeuille connecté"
      : "Portefeuille déconnecté",
    events
  };
}
