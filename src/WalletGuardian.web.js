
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
        .select("id, description, alert_type, created_at")
        .eq("user_id", userId)
        .neq("alert_type", "network_changed")
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) {
        console.error("Chargement des alertes impossible :", error);
        return;
      }

      if (active && data) {
        setEvents(data.map(item => ({
          id: item.id,
          message: item.description || item.alert_type,
          date: new Date(item.created_at).toLocaleString()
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

  async function recordAlert(
    event,
    alertType,
    severity,
    walletAddress,
    eventChainId
  ) {
    const alert = {
      id: Date.now(),
      message: event,
      date: new Date().toLocaleString()
    };

    setEvents(current => [alert, ...current].slice(0, 20));

    if (!walletAddress || !eventChainId) return;

    const { data, error: userError } =
      await supabase.auth.getUser();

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

  useEffect(() => {
    const old = previous.current;
    const nextAddress = address || null;
    const nextChainId = chainId || null;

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
      recordAlert(
        event,
        alertType,
        severity,
        old.address || nextAddress,
        nextChainId || old.chainId
      );
    }
  }, [address, chainId]);

  return {
    status: isConnected
      ? "Portefeuille connecté"
      : "Portefeuille déconnecté",
    events
  };
}
