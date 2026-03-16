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

    const configAccount = await program.account.config.fetch(config);
    console.log("   Authority:", configAccount.authority.toString());
    console.log("   Voucher count:", configAccount.voucherCount.toString());
    console.log("   Price per kWh:", configAccount.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL, "SOL");
    console.log();

    // 2. Issue a voucher
    console.log("🎫 Step 2: Issue electricity voucher...");
    const txHash = Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    // Calculate voucher PDA for index 0 (current voucher count)
    const voucherIndex0Buffer = Buffer.alloc(8);
    voucherIndex0Buffer.writeBigUInt64LE(BigInt(0));
    const [voucher0] = PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndex0Buffer],
      program.programId
    );

    const issueTx = await program.methods
      .issueVoucher(txHash)
      .accounts({
        voucher: voucher0,
        config: config,
        issuer: wallet.publicKey,
      })
      .rpc();

    console.log("✅ Voucher issued!");
    console.log("   Transaction:", issueTx);
    console.log("   Voucher address:", voucher0.toString());
    console.log("   Transaction hash:", Buffer.from(txHash).toString('hex').substring(0, 16) + "...");

    const voucher0Account = await program.account.powerVoucher.fetch(voucher0);
    console.log("   Issuer:", voucher0Account.issuer.toString());
    console.log("   Is sold:", voucher0Account.isSold);
    console.log();

    // 3. Check voucher status
    console.log("🔍 Step 3: Check voucher status...");
    const isSold = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher0,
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
        voucher: voucher0,
        config: config,
        buyer: buyer.publicKey,
        issuer: voucher0Account.issuer,
      })
      .signers([buyer])
      .rpc();

    console.log("✅ Voucher purchased!");
    console.log("   Transaction:", buyTx);

    const updatedVoucher = await program.account.powerVoucher.fetch(voucher0);
    const issuerBalanceAfter = await connection.getBalance(wallet.publicKey);
    const priceReceived = issuerBalanceAfter - issuerBalanceBefore;

    console.log("   Is sold:", updatedVoucher.isSold);
    console.log("   Price received:", priceReceived / LAMPORTS_PER_SOL, "SOL");
    console.log();

    // 5. Summary
    console.log("📊 Summary:");
    const finalConfig = await program.account.config.fetch(config);
    console.log("   Total vouchers issued:", finalConfig.voucherCount.toString());
    console.log("   Price per voucher:", finalConfig.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL, "SOL");
    console.log("   Program authority:", finalConfig.authority.toString());
    console.log();

    console.log("🎉 Demo completed successfully!");
    console.log();
    console.log("Program Features Demonstrated:");
    console.log("✅ Program initialization with config account");
    console.log("✅ Electricity voucher issuance with transaction hash");
    console.log("✅ Voucher status checking");
    console.log("✅ Secure voucher purchase with SOL transfer");
    console.log("✅ PDA (Program Derived Address) management");
    console.log("✅ Account validation and security checks");

  } catch (error) {
    console.error("❌ Error:", error.message);
    if (error.logs) {
      console.error("Program logs:", error.logs);
    }
  }
}

main().catch(console.error);