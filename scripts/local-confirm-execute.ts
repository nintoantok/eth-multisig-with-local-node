import { ethers } from "hardhat";
async function main() {
  const [o0, o1] = await ethers.getSigners();
  const msAddr = process.argv[2];
  const txIdStr = process.argv[3];
  if (!msAddr || !txIdStr) throw new Error("Usage: <msAddress> <txId>");
  const txId = BigInt(txIdStr);
  const ms = await ethers.getContractAt("MiniMultiSig", msAddr);
  await (await ms.connect(o1).confirm(txId)).wait();
  console.log("Confirmed by owner[1]");
  await (await ms.connect(o0).execute(txId)).wait();
  console.log("Executed by owner[0]");
}
main().catch((e)=>{ console.error(e); process.exit(1); });
