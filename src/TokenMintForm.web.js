
import React, { useEffect, useMemo, useState } from "react";
import {
  BrowserProvider,
  Interface,
  encodeBytes32String,
  isAddress,
  parseUnits
} from "ethers";
import { sendWalletTransaction } from "./transactionEngine.web";

import { getTokens } from "./tokenRegistry";
import { NETWORKS } from "./networks";
import {
  getTokenRoleStatus,
  getTokenSupplyInfo
} from "./tokenManager";

const MINT_ABI = [
  "function mint(address recipient,uint256 amount,bytes32 allocation) external"
];

export default function TokenMintForm({
  walletProvider,
  address,
  chainId,
  onSelectNetwork
}) {
  const availableTokens = useMemo(
    () =>
      Object.entries(NETWORKS).flatMap(([networkKey, network]) =>
        getTokens(networkKey)
          .filter(
            token =>
              token.verified === true &&
              Number.isSafeInteger(token.deploymentBlock) &&
              token.deploymentBlock > 0 &&
              /^0x[a-fA-F0-9]{40}$/.test(token.address)
          )
          .map(token => ({
            ...token,
            networkKey,
            network
          }))
      ),
    []
  );

  const [selectedKey, setSelectedKey] = useState("");
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [allocation, setAllocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [txHash, setTxHash] = useState("");
  const [txDetails, setTxDetails] = useState(null);

  useEffect(() => {
    if (!selectedKey && availableTokens.length > 0) {
      setSelectedKey(
        availableTokens[0].networkKey +
        ":" +
        availableTokens[0].symbol
      );
    }
  }, [availableTokens, selectedKey]);

  const selectedToken = availableTokens.find(
    token =>
      token.networkKey + ":" + token.symbol === selectedKey
  );

  const connectedChain = Number(chainId);

  async function prepareAndMint() {
    setStatus("");
    setTxHash("");
    setTxDetails(null);

    try {
      if (!walletProvider || !address) {
        throw new Error(
          "Connecte le wallet administrateur avant de continuer."
        );
      }

      if (!selectedToken) {
        throw new Error(
          "Aucun token vérifié disponible dans le registre."
        );
      }

      if (
        connectedChain !==
        Number(selectedToken.network.chainId)
      ) {
        throw new Error(
          "Passe sur " +
          selectedToken.network.name +
          " (chain ID " +
          selectedToken.network.chainId +
          ")."
        );
      }

      if (!isAddress(recipient)) {
        throw new Error(
          "L'adresse du destinataire est invalide."
        );
      }

      if (
        !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(amount.trim())
      ) {
        throw new Error("Saisis un montant valide.");
      }

      if (!allocation.trim()) {
        throw new Error(
          "L'identifiant d'allocation est obligatoire."
        );
      }

      if (
        new TextEncoder().encode(allocation.trim()).length > 31
      ) {
        throw new Error(
          "L'allocation ne doit pas dépasser 31 octets."
        );
      }

      setBusy(true);
      setStatus(
        "Vérification des permissions et de la supply..."
      );

      const [roles, supply] = await Promise.all([
        getTokenRoleStatus(
          selectedToken.address,
          address,
          selectedToken.networkKey
        ),
        getTokenSupplyInfo(
          selectedToken.address,
          selectedToken.networkKey
        )
      ]);

      if (!roles.isMinter) {
        throw new Error(
          "Le wallet connecté ne possède pas MINTER_ROLE."
        );
      }

      if (
        Number(supply.decimals) !==
        Number(selectedToken.decimals)
      ) {
        throw new Error(
          "Les décimales du contrat ne correspondent pas au registre."
        );
      }

      const amountRaw = parseUnits(
        amount.trim(),
        supply.decimals
      );

      if (amountRaw <= 0n) {
        throw new Error(
          "Le montant doit être supérieur à zéro."
        );
      }

      if (
        amountRaw > BigInt(supply.remainingSupplyRaw)
      ) {
        throw new Error(
          "Le montant dépasse la supply restante."
        );
      }

      const provider = new BrowserProvider(walletProvider);

      const network = await provider.getNetwork();

      if (
        Number(network.chainId) !==
        Number(selectedToken.network.chainId)
      ) {
        throw new Error(
          "Le réseau réel du wallet ne correspond pas au token."
        );
      }

      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();

      if (
        signerAddress.toLowerCase() !==
        address.toLowerCase()
      ) {
        throw new Error(
          "Le compte du signer ne correspond pas au wallet connecté."
        );
      }

      const allocationBytes32 = encodeBytes32String(
        allocation.trim()
      );

      const confirmation = window.confirm(
        "CONFIRMATION DE MINT\n\n" +
        "Token : " + selectedToken.symbol + "\n" +
        "Réseau : " + selectedToken.network.name + "\n" +
        "Destinataire : " + recipient + "\n" +
        "Montant : " + amount.trim() + "\n" +
        "Allocation : " + allocation.trim() +
        "\n\nLa transaction sera soumise au wallet pour signature."
      );

      if (!confirmation) {
        setStatus(
          "Opération annulée. Aucune transaction envoyée."
        );
        return;
      }

      setStatus(
        "En attente de la signature dans le wallet..."
      );

      const mintInterface = new Interface(MINT_ABI);

const transactionRequest = {
  to: selectedToken.address,
  data: mintInterface.encodeFunctionData("mint", [
    recipient,
    amountRaw,
    allocationBytes32
  ]),
  value: 0n
};

const submitted = await sendWalletTransaction({
  walletProvider,
  expectedAddress: address,
  expectedChainId: Number(selectedToken.network.chainId),
  transactionRequest,
  onSubmitted: submittedTransaction => {
    setTxHash(submittedTransaction.hash);
    setStatus(
      "Transaction envoyée. Attente de confirmation..."
    );
  }
});

const transaction = submitted.transaction;
const receipt = submitted.receipt;

const feePerGas =
  receipt.effectiveGasPrice ??
  transaction.gasPrice ??
  0n;

const totalFee = receipt.gasUsed * feePerGas;

const latestBlock = await provider.getBlock(
  receipt.blockNumber
);

const confirmations = Math.max(
  1,
  (await provider.getBlockNumber()) -
    receipt.blockNumber + 1
);

const explorerUrl =
  selectedToken.network.explorer.replace(/\/$/, "") +
  "/tx/" +
  transaction.hash;

setTxDetails({
  hash: transaction.hash,
  sender: submitted.sender,
  recipient,
  tokenSymbol: selectedToken.symbol,
  tokenAddress: selectedToken.address,
  networkName: selectedToken.network.name,
  chainId: submitted.chainId,
  amount: amount.trim(),
  allocation: allocation.trim(),
  blockNumber: receipt.blockNumber,
  blockHash: receipt.blockHash,
  timestamp: latestBlock?.timestamp
    ? new Date(
        latestBlock.timestamp * 1000
      ).toLocaleString("fr-FR")
    : "Date indisponible",
  gasUsed: receipt.gasUsed.toString(),
  gasPrice: feePerGas.toString(),
  totalFee: totalFee.toString(),
  feeCurrency: selectedToken.network.currency,
  confirmations,
  status: "confirmed",
  explorerUrl
});

      setStatus(
        "Mint confirmé sur le réseau testnet."
      );

      setAmount("");
      setAllocation("");

    } catch (error) {
      setStatus(
        error?.shortMessage ||
        error?.reason ||
        error?.message ||
        "Échec du mint."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="hn-info-panel">
      <h3>FORMULAIRE GÉNÉRAL DE MINT</h3>

      <p>
        Un formulaire unique pour tous les tokens vérifiés.
      </p>

      <p>
        Wallet connecté : {address || "Aucun wallet connecté"}
      </p>

      <label htmlFor="hn-mint-token">
        TOKEN ET RÉSEAU
      </label>

      <select
        id="hn-mint-token"
        value={selectedKey}
        onChange={event =>
          setSelectedKey(event.target.value)
        }
        disabled={busy || availableTokens.length === 0}
      >
        {availableTokens.map(token => (
          <option
            key={token.networkKey + ":" + token.symbol}
            value={token.networkKey + ":" + token.symbol}
          >
            {token.symbol} — {token.network.name}
          </option>
        ))}
      </select>

      {selectedToken ? (
        <>
          <p>Contrat : {selectedToken.address}</p>

          <p>
            Décimales : {selectedToken.decimals}
          </p>

          <p>
            Chain ID requis : {selectedToken.network.chainId}
          </p>

          {connectedChain !==
          Number(selectedToken.network.chainId) ? (
            <button
              type="button"
              onClick={() =>
                onSelectNetwork?.(
                  selectedToken.network.chainId
                )
              }
              disabled={busy || !onSelectNetwork}
            >
              PASSER SUR{" "}
              {selectedToken.network.name.toUpperCase()}
            </button>
          ) : null}
        </>
      ) : (
        <p className="hn-muted">
          Aucun contrat vérifié disponible.
        </p>
      )}

      <label htmlFor="hn-mint-recipient">
        DESTINATAIRE
      </label>

      <input
        id="hn-mint-recipient"
        value={recipient}
        onChange={event =>
          setRecipient(event.target.value)
        }
        placeholder="0x..."
        autoComplete="off"
        disabled={busy}
      />

      <label htmlFor="hn-mint-amount">
        MONTANT
      </label>

      <input
        id="hn-mint-amount"
        value={amount}
        onChange={event =>
          setAmount(event.target.value)
        }
        placeholder="Ex. 1"
        inputMode="decimal"
        disabled={busy}
      />

      <label htmlFor="hn-mint-allocation">
        IDENTIFIANT D'ALLOCATION (31 OCTETS MAX.)
      </label>

      <input
        id="hn-mint-allocation"
        value={allocation}
        onChange={event =>
          setAllocation(event.target.value)
        }
        placeholder="Ex. HN_USDT_TEST_001"
        disabled={busy}
      />

      <button
        type="button"
        onClick={prepareAndMint}
        disabled={
          busy ||
          !walletProvider ||
          !address ||
          !selectedToken ||
          connectedChain !==
          Number(selectedToken.network.chainId)
        }
      >
        {busy
          ? "VÉRIFICATION / MINT EN COURS..."
          : "VÉRIFIER ET PRÉPARER LE MINT"}
      </button>

      {status ? (
        <p className="hn-muted" role="status">
          {status}
        </p>
      ) : null}

      {txHash ? (
  <p>Hash de transaction : {txHash}</p>
) : null}

{txDetails ? (
  <div className="hn-alert-item">
    <h4>DÉTAILS COMPLETS DU MINT CONFIRMÉ</h4>
    <p>Statut : {txDetails.status}</p>
    <p>Réseau : {txDetails.networkName}</p>
    <p>Chain ID : {txDetails.chainId}</p>
    <p>Token : {txDetails.tokenSymbol}</p>
    <p>Contrat : {txDetails.tokenAddress}</p>
    <p>Expéditeur : {txDetails.sender}</p>
    <p>Destinataire : {txDetails.recipient}</p>
    <p>Montant : {txDetails.amount} {txDetails.tokenSymbol}</p>
    <p>Allocation : {txDetails.allocation}</p>
    <p>Hash : {txDetails.hash}</p>
    <p>Bloc : {txDetails.blockNumber}</p>
    <p>Hash du bloc : {txDetails.blockHash}</p>
    <p>Confirmations : {txDetails.confirmations}</p>
    <p>Date : {txDetails.timestamp}</p>
    <p>Gas utilisé : {txDetails.gasUsed}</p>
    <p>Prix du gas (wei) : {txDetails.gasPrice}</p>
    <p>Frais totaux (wei) : {txDetails.totalFee}</p>
    <p>Devise des frais : {txDetails.feeCurrency}</p>
    <a
      href={txDetails.explorerUrl}
      target="_blank"
      rel="noreferrer"
    >
      Voir la transaction sur l'explorateur
    </a>
  </div>
) : null}

      <p className="hn-muted">
        Chaque émission exige la vérification on-chain des
        permissions, des décimales et du plafond, une
        confirmation explicite et une signature dans le wallet.
        Testnet uniquement.
      </p>
    </section>
  );
        }
              
