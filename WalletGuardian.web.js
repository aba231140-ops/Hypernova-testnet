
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
      old.chainId &&
      nextChainId &&
      old.chainId !== nextChainId
    ) {
      event = "Changement de réseau détecté";
    }

    previous.current = {
      address: nextAddress,
      chainId: nextChainId
    };

    if (event) {
      setEvents(current => [
        {
          id: Date.now(),
          message: event,
          date: new Date().toLocaleString()
        },
        ...current
      ].slice(0, 20));
    }
  }, [address, chainId]);

  return {
    status: isConnected
      ? "Portefeuille connecté"
      : "Portefeuille déconnecté",
    events
  };
}
