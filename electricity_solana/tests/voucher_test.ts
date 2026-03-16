import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { ElectricitySolana } from "../target/types/electricity_solana";
import { expect } from "chai";

describe("electricity_solana", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.ElectricitySolana as Program<ElectricitySolana>;

  let config: anchor.web3.PublicKey;

  it("Is initialized!", async () => {
    const [configPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );

    let configAccount;
    try {
      configAccount = await program.account.config.fetch(configPda);
    } catch {
      const tx = await program.methods
        .initialize()
        .accounts({
          config: configPda,
          authority: provider.wallet.publicKey,
        })
        .rpc();
      console.log("Initialize transaction signature", tx);
      configAccount = await program.account.config.fetch(configPda);
    }

    console.log("Config authority:", configAccount.authority.toString());
    console.log("Voucher count:", configAccount.voucherCount.toString());
    console.log("Price per kWh (lamports):", configAccount.pricePerKwhLamports.toString());

    expect(configAccount.authority.toString()).to.equal(provider.wallet.publicKey.toString());
    expect(configAccount.voucherCount.toNumber()).to.be.at.least(0);
    expect(configAccount.pricePerKwhLamports.toNumber()).to.equal(10_000_000);

    config = configPda;
  });

  it("Issues a voucher!", async () => {
    const configAccount = await program.account.config.fetch(config);
    const voucherIndex = configAccount.voucherCount.toNumber();
    const txHash = new Array(32).fill(0).map(() => Math.floor(Math.random() * 256)) as number[];

    const voucherIndexBuffer = Buffer.alloc(8);
    voucherIndexBuffer.writeBigUInt64LE(BigInt(voucherIndex));

    const [voucher] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndexBuffer],
      program.programId
    );

    const tx = await program.methods
      .issueVoucher(new anchor.BN(voucherIndex), txHash)
      .accounts({
        voucher: voucher,
        config: config,
        issuer: provider.wallet.publicKey,
      })
      .rpc();
    
    console.log("Issue voucher transaction signature", tx);
    console.log("Voucher address:", voucher.toString());

    // Verify voucher was created
    const voucherAccount = await program.account.powerVoucher.fetch(voucher);
    console.log("Voucher issuer:", voucherAccount.issuer.toString());
    console.log("Is sold:", voucherAccount.isSold);
    console.log("Voucher index:", voucherAccount.voucherIndex.toString());
    
    expect(voucherAccount.issuer.toString()).to.equal(provider.wallet.publicKey.toString());
    expect(voucherAccount.isSold).to.be.false;
    expect(voucherAccount.voucherIndex.toNumber()).to.equal(voucherIndex);

    // Check voucher status
    const isSold = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher,
      })
      .view();
    
    console.log("Voucher status (should be false):", isSold);
    expect(isSold).to.be.false;
  });
});