const anchor = require("@coral-xyz/anchor");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");

// Configure connection and provider
const connection = new Connection("http://127.0.0.1:8899", "confirmed");
const wallet = anchor.Wallet.local();
const provider = new anchor.AnchorProvider(connection, wallet, {
  commitment: "confirmed",
});
anchor.setProvider(provider);

const program = anchor.workspace.ElectricitySolana;

async function main() {
  console.log("🔌 Electricity Solana Program Demo");
  console.log("=================================");
  console.log("Program ID:", program.programId.toString());
  console.log("Wallet:", wallet.publicKey.toString());
  console.log("Balance:", (await connection.getBalance(wallet.publicKey)) / LAMPORTS_PER_SOL, "SOL");
  console.log();

  try {
    // 1. Initialize program
    console.log("📋 Step 1: Initialize program...");
    const [config] = PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );

    // Check if config already exists
    let configAccount;
    try {
      configAccount = await program.account.config.fetch(config);
      console.log("✅ Config already initialized!");
      console.log("   Config account:", config.toString());
      console.log("   Authority:", configAccount.authority.toString());
      console.log("   Voucher count:", configAccount.voucherCount.toString());
      console.log("   Price per kWh:", configAccount.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL, "SOL");
    } catch {
      const initTx = await program.methods
        .initialize()
        .accounts({
          config: config,
          authority: wallet.publicKey,
        })
        .rpc();

      console.log("✅ Initialization successful!");
      console.log("   Transaction:", initTx);
      console.log("   Config account:", config.toString());

      configAccount = await program.account.config.fetch(config);
      console.log("   Authority:", configAccount.authority.toString());
      console.log("   Voucher count:", configAccount.voucherCount.toString());
      console.log("   Price per kWh:", configAccount.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL, "SOL");
    }
    console.log();

    // 2. Issue a voucher - Use current voucher count as index
    console.log("🎫 Step 2: Issue electricity voucher...");
    
    // Get current voucher count for the new voucher index
    const currentConfig = await program.account.config.fetch(config);
    const voucherIndex = currentConfig.voucherCount.toNumber();
    
    // Use anchor.BN for the index like in tests
    const txHash = Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    console.log("   Voucher index:", voucherIndex);
    console.log("   Issuing voucher with transaction hash:", Buffer.from(txHash).toString('hex').substring(0, 16) + "...");

    // Try issuing voucher with explicit voucher index - use anchor.BN
    const issueTx = await program.methods
      .issueVoucher(new anchor.BN(voucherIndex), txHash)
      .accounts({
        config: config,
        issuer: wallet.publicKey,
      })
      .rpc();

    console.log("✅ Voucher issued!");
    console.log("   Transaction:", issueTx);

    // Find the voucher address
    const voucherIndexBuffer = Buffer.alloc(8);
    voucherIndexBuffer.writeBigUInt64LE(BigInt(voucherIndex));
    const [voucher] = PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndexBuffer],
      program.programId
    );

    console.log("   Voucher address:", voucher.toString());

    const voucherAccount = await program.account.powerVoucher.fetch(voucher);
    console.log("   Issuer:", voucherAccount.issuer.toString());
    console.log("   Is sold:", voucherAccount.isSold);
    console.log("   Transaction hash:", Buffer.from(voucherAccount.txHash).toString('hex').substring(0, 16) + "...");
    console.log();

    // 3. Check voucher status
    console.log("🔍 Step 3: Check voucher status...");
    const isSold = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher,
      })
      .view();

    console.log("✅ Voucher status:", isSold ? "SOLD" : "AVAILABLE");
    console.log();

    // 4. Purchase voucher
    console.log("💰 Step 4: Purchase voucher...");
    const buyer = Keypair.generate();
    
    // Fund buyer account
    const airdropSignature = await connection.requestAirdrop(
      buyer.publicKey,
      2 * LAMPORTS_PER_SOL
    );
    await connection.confirmTransaction(airdropSignature);
    
    console.log("   Buyer:", buyer.publicKey.toString());
    console.log("   Buyer balance:", (await connection.getBalance(buyer.publicKey)) / LAMPORTS_PER_SOL, "SOL");

    const issuerBalanceBefore = await connection.getBalance(wallet.publicKey);

    const buyTx = await program.methods
      .buyVoucher()
      .accounts({
        voucher: voucher,
        config: config,
        buyer: buyer.publicKey,
        issuer: voucherAccount.issuer,
      })
      .signers([buyer])
      .rpc();

    console.log("✅ Voucher purchased!");
    console.log("   Transaction:", buyTx);

    const updatedVoucher = await program.account.powerVoucher.fetch(voucher);
    const issuerBalanceAfter = await connection.getBalance(wallet.publicKey);
    const priceReceived = issuerBalanceAfter - issuerBalanceBefore;

    console.log("   Is sold:", updatedVoucher.isSold);
    console.log("   Price received:", priceReceived / LAMPORTS_PER_SOL, "SOL");
    console.log();

    // 5. Summary
    console.log("📊 Final Summary:");
    const finalConfig = await program.account.config.fetch(config);
    console.log("   Total vouchers issued:", finalConfig.voucherCount.toString());
    console.log("   Price per voucher:", finalConfig.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL, "SOL");
    console.log("   Program authority:", finalConfig.authority.toString());
    console.log();

    console.log("🎉 Demo completed successfully!");
    console.log();
    console.log("⚡ Your Electricity Voucher System is working!");
    console.log("   ✅ Program initialized with config");
    console.log("   ✅ Voucher issued with proof (tx hash)");
    console.log("   ✅ Status checking works");
    console.log("   ✅ Secure purchase with SOL transfer");
    console.log("   ✅ All data stored on Solana blockchain");

  } catch (error) {
    console.error("❌ Error:", error.message);
    if (error.logs) {
      console.error("Program logs:", error.logs);
    }
  }
}

main().catch(console.error);