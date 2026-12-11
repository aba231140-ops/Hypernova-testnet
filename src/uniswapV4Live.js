
const ETHEREUM_WS_URL = "wss://ethereum-rpc.publicnode.com";
const UNISWAP_V4_POOL_MANAGER = "0x000000000004444c5dc75cb358380d2e3de08a90";
const UNISWAP_V4_SWAP_TOPIC =
  "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";

function readWord(data, index) {
  const start = 2 + index * 64;
  return BigInt("0x" + data.slice(start, start + 64));
}

function readSigned(value, bits) {
  const signBit = 1n << BigInt(bits - 1);
  const fullRange = 1n << BigInt(bits);
  return value & signBit ? value - fullRange : value;
}

export function subscribeUniswapV4Swaps(poolId, handlers = {}) {
  if (typeof WebSocket === "undefined") {
    handlers.onError?.("WebSocket indisponible dans cet environnement.");
    return () => {};
  }

  if (!/^0x[0-9a-fA-F]{64}$/.test(poolId || "")) {
    handlers.onError?.("PoolId Uniswap V4 invalide.");
    return () => {};
  }

  const socket = new WebSocket(ETHEREUM_WS_URL);
  let subscriptionId = null;
  let closedByClient = false;

  socket.onopen = () => {
    socket.send(JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_subscribe",
      params: [
        "logs",
        {
          address: UNISWAP_V4_POOL_MANAGER,
          topics: [
            UNISWAP_V4_SWAP_TOPIC,
            poolId.toLowerCase()
          ]
        }
      ]
    }));
  };

  socket.onmessage = (message) => {
    let payload;

    try {
      payload = JSON.parse(message.data);
    } catch {
      return;
    }

    if (payload.id === 1) {
      if (payload.error) {
        handlers.onError?.(
          payload.error.message || "Abonnement blockchain refusé."
        );
        return;
      }

      subscriptionId = payload.result;
      handlers.onConnected?.();
      return;
    }

    const log = payload.params?.result;
    if (!log || !log.data || !Array.isArray(log.topics)) return;

    try {
      const words = [];
      for (let i = 0; i < 6; i += 1) {
        words.push(readWord(log.data, i));
      }

      handlers.onSwap?.({
        poolId: log.topics[1],
        sender: "0x" + log.topics[2].slice(-40),
        amount0: readSigned(words[0], 128).toString(),
        amount1: readSigned(words[1], 128).toString(),
        sqrtPriceX96: words[2].toString(),
        liquidity: words[3].toString(),
        tick: Number(readSigned(words[4], 24)),
        fee: Number(words[5]),
        transactionHash: log.transactionHash,
        blockNumber: Number(BigInt(log.blockNumber))
      });
    } catch {
      handlers.onError?.(
        "Impossible de décoder un événement Swap V4."
      );
    }
  };

  socket.onerror = () => {
    if (!closedByClient) {
      handlers.onError?.(
        "Connexion WebSocket blockchain indisponible."
      );
    }
  };

  socket.onclose = () => {
    if (!closedByClient) handlers.onDisconnected?.();
  };

  return () => {
    closedByClient = true;

    if (socket.readyState === WebSocket.OPEN && subscriptionId) {
      socket.send(JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "eth_unsubscribe",
        params: [subscriptionId]
      }));
    }

    socket.close();
  };
}
