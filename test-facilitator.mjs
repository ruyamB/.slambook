import "dotenv/config";
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { toClientAvmSigner } from "@x402/avm";
import { ExactAvmScheme } from "@x402/avm/exact/client";
import algosdk from "algosdk";

const ALGORAND_TESTNET = "algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=";
const mnemonic = process.env.ESCROW_MNEMONIC;
if (!mnemonic) throw new Error("Set ESCROW_MNEMONIC in .env");
const escrow = algosdk.mnemonicToSecretKey(mnemonic);
const payerKeyB64 = Buffer.from(escrow.sk).toString("base64");

const client = new x402Client().register(ALGORAND_TESTNET, new ExactAvmScheme(toClientAvmSigner(payerKeyB64)));
const paidFetch = wrapFetchWithPayment(globalThis.fetch, client);

const url = process.env.RESOURCE_URL || "http://localhost:3001/api/paid/ALGO-MT4FUZOQ-6E44";
console.log("fetching", url, "as payer", escrow.addr.toString());
try {
  const res = await paidFetch(url);
  console.log("status", res.status);
  console.log("headers payment", res.headers.get("payment"), res.headers.get("payment-response"), res.headers.get("x-payment-response"));
  const body = await res.text();
  console.log("body", body.slice(0,2000));
} catch (e) {
  console.error("fetch failed", e.message, e.stack);
}
