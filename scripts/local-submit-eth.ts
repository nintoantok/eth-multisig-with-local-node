import { ethers } from "hardhat";
async function main() {
  const [, , , recipient] = await ethers.getSigners();
  const msAddr = process.argv[2];
  if (!msAddr) throw new Error("Usage: <msAddress>");
  const ms = await ethers.getContractAt("MiniMultiSig", msAddr);
  const tx = await ms.submit(recipient.address, ethers.parseEther("0.05"), "0x");
  const rc = await tx.wait();
  console.log("Submitted transfer. Hash:", rc?.hash);
  const evt = rc?.logs.find((l: any) => l.fragment?.name === "Submit");
  console.log("txId:", evt?.args?.[0]?.toString());
}
main().catch((e)=>{ console.error(e); process.exit(1); });
