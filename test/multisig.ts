import { expect } from "chai";
import { ethers } from "hardhat";

describe("MiniMultiSig", function () {
  it("submit -> confirm -> execute 2-of-3", async function () {
    const [o1, o2, o3, recipient] = await ethers.getSigners();
    const F = await ethers.getContractFactory("MiniMultiSig");
    const ms = await F.deploy([o1.address, o2.address, o3.address], 2);
    await ms.waitForDeployment();
    await o1.sendTransaction({ to: await ms.getAddress(), value: ethers.parseEther("1") });
    const rc1 = await (await ms.connect(o1).submit(recipient.address, ethers.parseEther("0.2"), "0x")).wait();
    const ev = rc1!.logs.find((l: any) => l.fragment?.name === "Submit");
    const txId = ev?.args?.[0] ?? 0n;
    await ms.connect(o2).confirm(txId);
    await expect(ms.connect(o1).execute(txId)).to.emit(ms, "Execute");
  });
});
