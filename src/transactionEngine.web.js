
import { BrowserProvider, getAddress } from "ethers";

/**
 * Moteur central HYPERNOVA.
 * Les frais sont calculés par le portefeuille connecté.
 * Aucune clé privée n'est stockée ou manipulée par HYPERNOVA.
 */
export async function sendWalletTransaction({
  walletProvider,
  expectedAddress,
  expectedChainId,
  transactionRequest,
  onSubmitted
}) {
  if (!walletProvider || !expectedAddress || !expectedChainId) {
    throw new Error("Portefeuille, compte ou réseau manquant.");
  }

  if (!transactionRequest?.to) {
    throw new Error("Destination de transaction manquante.");
  }

  const provider = new BrowserProvider(walletProvider, "any");

  const network = await provider.getNetwork();

  if (Number(network.chainId) !== Number(expectedChainId)) {
    throw new Error("Le réseau du portefeuille ne correspond pas au réseau sélectionné.");
  }

  const signer = await provider.getSigner();
  const sender = getAddress(await signer.getAddress());

  if (sender.toLowerCase() !== getAddress(expectedAddress).toLowerCase()) {
    throw new Error("Le compte actif ne correspond pas au portefeuille HYPERNOVA.");
  }

  const request = {
    ...transactionRequest,
    to: getAddress(transactionRequest.to)
  };

  // Ne pas imposer des frais provenant d'un RPC externe.
  // Le portefeuille connecté complète les paramètres nécessaires.
  delete request.gasPrice;
  delete request.maxFeePerGas;
  delete request.maxPriorityFeePerGas;
  delete request.gasLimit;

  const transaction = await signer.sendTransaction(request);

  if (typeof onSubmitted === "function") {
    onSubmitted(transaction);
  }

  const receipt = await transaction.wait();

  if (!receipt || Number(receipt.status) !== 1) {
    throw new Error("La transaction n'a pas été confirmée avec succès.");
  }

  return {
    transaction,
    receipt,
    sender,
    chainId: Number(network.chainId)
  };
}
