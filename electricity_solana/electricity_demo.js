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
  console.log("🔌 Electricity Solana Program Interaction");
  console.log("==========================================");
  console.log("Program ID:", program.programId.toString());
  console.log("Wallet:", wallet.publicKey.toString());
  console.log("Balance:", (await connection.getBalance(wallet.publicKey)) / LAMPORTS_PER_SOL, "SOL");
  console.log();

  try {
    // 1. Initialize the program
    console.log("1️⃣ Initializing program...");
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

    // Verify initialization
    const configAccount = await program.account.config.fetch(config);
    console.log("   Authority:", configAccount.authority.toString());
    console.log("   Voucher count:", configAccount.voucherCount.toString());
    console.log("   Price per kWh:", configAccount.pricePerKwhLamports.toString(), "lamports (", configAccount.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL, "SOL)");
    console.log();

    // 2. Issue first voucher (index 0)
    console.log("2️⃣ Issuing first voucher...");
    const txHash1 = Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    // Calculate voucher PDA for index 0
    const voucherIndex0Buffer = Buffer.alloc(8);
    voucherIndex0Buffer.writeBigUInt64LE(BigInt(0));
    const [voucher0] = PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndex0Buffer],
      program.programId
    );

    const issueTx1 = await program.methods
      .issueVoucher(txHash1)
      .accounts({
        voucher: voucher0,
        config: config,
        issuer: wallet.publicKey,
      })
      .rpc();

    console.log("✅ First voucher issued!");
    console.log("   Transaction:", issueTx1);
    console.log("   Voucher address:", voucher0.toString());
    console.log("   Voucher index: 0");
    console.log("   Transaction hash:", Buffer.from(txHash1).toString('hex').substring(0, 16) + "...");

    // Verify first voucher
    const voucher0Account = await program.account.powerVoucher.fetch(voucher0);
    console.log("   Issuer:", voucher0Account.issuer.toString());
    console.log("   Is sold:", voucher0Account.isSold);
    console.log();

    // 3. Check voucher status
    console.log("3️⃣ Checking voucher status...");
    const isSold1 = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher0,
      })
      .view();

    console.log("✅ Voucher 0 status:", isSold1 ? "SOLD" : "AVAILABLE");
    console.log();

    // 4. Create a buyer and purchase voucher
    console.log("4️⃣ Creating buyer and purchasing voucher...");
    const buyer = Keypair.generate();
    
    // Airdrop SOL to buyer
    const airdropSignature = await connection.requestAirdrop(
      buyer.publicKey,
      2 * LAMPORTS_PER_SOL
    );
    await connection.confirmTransaction(airdropSignature);
    
    console.log("   Buyer created:", buyer.publicKey.toString());
    console.log("   Buyer balance:", (await connection.getBalance(buyer.publicKey)) / LAMPORTS_PER_SOL, "SOL");

    // Get current issuer balance before purchase
    const issuerBalanceBefore = await connection.getBalance(wallet.publicKey);

    // Purchase voucher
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

    // Verify purchase
    const updatedVoucher0 = await program.account.powerVoucher.fetch(voucher0);
    const issuerBalanceAfter = await connection.getBalance(wallet.publicKey);
    const priceReceived = issuerBalanceAfter - issuerBalanceBefore;

    console.log("   Is sold:", updatedVoucher0.isSold);
    console.log("   Price received by issuer:", priceReceived / LAMPORTS_PER_SOL, "SOL");
    console.log();

    // 5. Issue second voucher (index 1)
    console.log("5️⃣ Issuing second voucher...");
    const txHash2 = Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    // Calculate voucher PDA for index 1
    const voucherIndex1Buffer = Buffer.alloc(8);
    voucherIndex1Buffer.writeBigUInt64LE(BigInt(1));
    const [voucher1] = PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndex1Buffer],
      program.programId
    );

    const issueTx2 = await program.methods
      .issueVoucher(txHash2)
      .accounts({
        voucher: voucher1,
        config: config,
        issuer: wallet.publicKey,
      })
      .rpc();

    console.log("✅ Second voucher issued!");
    console.log("   Transaction:", issueTx2);
    console.log("   Voucher address:", voucher1.toString());
    console.log("   Voucher index: 1");
    console.log();

    // 6. Final status checks
    console.log("6️⃣ Final verification...");
    
    // Check second voucher status (should be available)
    const isSold2 = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher1,
      })
      .view();

    // Show updated config
    const finalConfig = await program.account.config.fetch(config);
    
    console.log("✅ Final Summary:");
    console.log("   Total vouchers issued:", finalConfig.voucherCount.toString());
    console.log("   Voucher 0 status:", isSold1 ? "SOLD" : "AVAILABLE");
    console.log("   Voucher 1 status:", isSold2 ? "SOLD" : "AVAILABLE");
    console.log("   Price per kWh:", finalConfig.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL, "SOL");
    console.log();

    // 7. Demonstrate preventing buying own voucher
    console.log("7️⃣ Testing security - trying to buy own voucher...");
    try {
      await program.methods
        .buyVoucher()
        .accounts({
          voucher: voucher1,
          config: config,
          buyer: wallet.publicKey, // Same as issuer
          issuer: wallet.publicKey,
        })
        .rpc();
      
      console.log("❌ ERROR: Should have failed when trying to buy own voucher!");
    } catch (error) {
      console.log("✅ Correctly prevented buying own voucher!");
      console.log("   Error message:", error.errorMessage || error.message);
    }
    console.log();

    console.log("🎉 All interactions completed successfully!");
    console.log();
    console.log("Program Summary:");
    console.log("- Config account stores global settings (authority, price, voucher count)");
    console.log("- Vouchers are NFT-like tokens representing electricity credits");
    console.log("- Each voucher has unique index and transaction hash");
    console.log("- Vouchers can be sold for fixed price (0.01 SOL)");
    console.log("- Security: Cannot buy your own voucher");
    console.log("- All operations are atomic and on-chain");

  } catch (error) {
    console.error("❌ Error during interaction:", error);
    if (error.logs) {
      console.error("Program logs:", error.logs);
    }
  }
}

main().catch(console.error);