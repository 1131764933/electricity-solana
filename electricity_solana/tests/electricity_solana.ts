import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { ElectricitySolana } from "../target/types/electricity_solana";
import { expect } from "chai";

describe("electricity_solana", () => {
  // Configure the client to use the local cluster.
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.ElectricitySolana as Program<ElectricitySolana>;

  let config: anchor.web3.PublicKey;
  let voucher: anchor.web3.PublicKey;

  it("Is initialized!", async () => {
    // Find config PDA
    [config] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );

    // 若 Config 已存在（之前跑过或已部署），只做校验不重复 initialize
    let configAccount;
    let didInitialize = false;
    try {
      configAccount = await program.account.config.fetch(config);
    } catch {
      didInitialize = true;
      const tx = await program.methods
        .initialize()
        .accounts({
          config: config,
          authority: provider.wallet.publicKey,
        })
        .rpc();
      console.log("Initialize transaction signature", tx);
      configAccount = await program.account.config.fetch(config);
    }
    console.log("Config address:", config.toString());
    console.log("Config authority:", configAccount.authority.toString());
    console.log("Voucher count:", configAccount.voucherCount.toString());
    console.log("Price per kWh (lamports):", configAccount.pricePerKwhLamports.toString());

    expect(configAccount.authority.toString()).to.equal(provider.wallet.publicKey.toString());
    expect(configAccount.voucherCount.toNumber()).to.be.at.least(0);
    // 仅在本用例执行了 initialize 时断言定价为 0.01 SOL；已存在的 Config 可能为旧数据
    if (didInitialize) {
      expect(configAccount.pricePerKwhLamports.toNumber()).to.equal(10_000_000);
    } else {
      expect(configAccount.pricePerKwhLamports.toNumber()).to.be.greaterThan(0);
    }
  });

  it("Issues a voucher!", async () => {
    const configAccount = await program.account.config.fetch(config);
    const voucherIndex = configAccount.voucherCount.toNumber();
    const txHash = new Array(32).fill(0).map(() => Math.floor(Math.random() * 256)) as number[];

    // Find voucher PDA for current index
    const voucherIndexBuffer = Buffer.alloc(8);
    voucherIndexBuffer.writeBigUInt64LE(BigInt(voucherIndex));
    
    [voucher] = anchor.web3.PublicKey.findProgramAddressSync(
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

  it("Buys a voucher!", async () => {
    // Get the voucher to find the issuer
    const voucherAccount = await program.account.powerVoucher.fetch(voucher);
    console.log("Voucher issuer:", voucherAccount.issuer.toString());

    // Create a new buyer keypair for testing
    const buyer = anchor.web3.Keypair.generate();
    
    // Airdrop SOL to the buyer for testing
    const airdropSignature = await provider.connection.requestAirdrop(
      buyer.publicKey,
      2 * anchor.web3.LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(airdropSignature);

    const tx = await program.methods
      .buyVoucher()
      .accounts({
        voucher: voucher,
        config: config,
        buyer: buyer.publicKey,
        issuer: voucherAccount.issuer,
      })
      .signers([buyer])
      .rpc();
    
    console.log("Buy voucher transaction signature", tx);

    // Verify voucher was sold
    const updatedVoucherAccount = await program.account.powerVoucher.fetch(voucher);
    console.log("Is sold after purchase (should be true):", updatedVoucherAccount.isSold);
    expect(updatedVoucherAccount.isSold).to.be.true;

    // Check voucher status again
    const isSold = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher,
      })
      .view();
    
    console.log("Voucher status after purchase (should be true):", isSold);
    expect(isSold).to.be.true;
  });

  it("Should prevent buying own voucher", async () => {
    // 使用当前 config.voucher_count 作为新凭证索引（上一测试可能已发行过）
    const configAccount = await program.account.config.fetch(config);
    const voucherIndex = configAccount.voucherCount.toNumber();
    const txHash = new Array(32).fill(0).map(() => Math.floor(Math.random() * 256)) as number[];

    const voucherIndexBuffer = Buffer.alloc(8);
    voucherIndexBuffer.writeBigUInt64LE(BigInt(voucherIndex));

    const [newVoucher] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndexBuffer],
      program.programId
    );

    await program.methods
      .issueVoucher(new anchor.BN(voucherIndex), txHash)
      .accounts({
        voucher: newVoucher,
        config: config,
        issuer: provider.wallet.publicKey,
      })
      .rpc();

    // Try to buy own voucher - should fail
    try {
      await program.methods
        .buyVoucher()
        .accounts({
          voucher: newVoucher,
          config: config,
          buyer: provider.wallet.publicKey, // Same as issuer
          issuer: provider.wallet.publicKey,
        })
        .rpc();
      
      expect.fail("Should have thrown an error when trying to buy own voucher");
    } catch (error) {
      expect(error.error.errorMessage).to.include("Cannot buy your own voucher");
    }
  });
});