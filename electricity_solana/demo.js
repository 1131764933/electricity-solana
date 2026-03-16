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
    console.log("   Price per kWh:", configAccount.pricePerKwhLamports.toString(), "lamports");
    console.log();

    // 2. Issue a voucher
    console.log("2️⃣ Issuing a voucher...");
    const txHash = new Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    // Get current voucher count from config for PDA calculation
    const currentConfig = await program.account.config.fetch(config);
    const voucherIndex = currentConfig.voucherCount.toNumber();
    
    // Issue voucher with voucher_index argument
    const issueTx = await program.methods
      .issueVoucher(voucherIndex, txHash)
      .accounts({
        voucher: null, // Let Anchor calculate this
        config: config,
        issuer: wallet.publicKey,
      })
      .rpc();

    console.log("✅ Voucher issued!");
    console.log("   Transaction:", issueTx);
    console.log("   Voucher index:", voucherIndex);
    console.log("   Transaction hash:", Buffer.from(txHash).toString('hex'));
    console.log();

    // Find the created voucher account for verification
    const voucherIndexBuffer = Buffer.alloc(8);
    voucherIndexBuffer.writeBigUInt64LE(BigInt(voucherIndex));
    const [voucher] = PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndexBuffer],
      program.programId
    );

    // Verify voucher
    const voucherAccount = await program.account.powerVoucher.fetch(voucher);
    console.log("   Voucher address:", voucher.toString());
    console.log("   Issuer:", voucherAccount.issuer.toString());
    console.log("   Is sold:", voucherAccount.isSold);
    console.log();

    // 3. Check voucher status
    console.log("3️⃣ Checking voucher status...");
    const isSold = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher,
      })
      .view();

    console.log("✅ Voucher status checked!");
    console.log("   Is sold:", isSold);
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
        voucher: voucher,
        config: config,
        buyer: buyer.publicKey,
        issuer: voucherAccount.issuer,
      })
      .signers([buyer])
      .rpc();

    console.log("✅ Voucher purchased!");
    console.log("   Transaction:", buyTx);

    // Verify purchase
    const updatedVoucher = await program.account.powerVoucher.fetch(voucher);
    const issuerBalanceAfter = await connection.getBalance(wallet.publicKey);
    const priceReceived = issuerBalanceAfter - issuerBalanceBefore;

    console.log("   Is sold:", updatedVoucher.isSold);
    console.log("   Price received by issuer:", priceReceived / LAMPORTS_PER_SOL, "SOL");
    console.log();

    // 5. Final status check
    console.log("5️⃣ Final verification...");
    const finalStatus = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher,
      })
      .view();

    console.log("✅ Final voucher status:", finalStatus);

    // Show updated config
    const finalConfig = await program.account.config.fetch(config);
    console.log("   Total vouchers issued:", finalConfig.voucherCount.toString());
    console.log();

    console.log("🎉 All interactions completed successfully!");

    // 6. Demonstrate preventing buying own voucher
    console.log("6️⃣ Testing error case - trying to buy own voucher...");
    
    // Issue another voucher
    const newConfig = await program.account.config.fetch(config);
    const newIndex = newConfig.voucherCount.toNumber();
    const newTxHash = new Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    const newIssueTx = await program.methods
      .issueVoucher(newIndex, newTxHash)
      .accounts({
        voucher: null,
        config: config,
        issuer: wallet.publicKey,
      })
      .rpc();
    
    console.log("   New voucher issued with transaction:", newIssueTx);
    
    // Find the new voucher
    const newVoucherIndexBuffer = Buffer.alloc(8);
    newVoucherIndexBuffer.writeBigUInt64LE(BigInt(newIndex));
    const [newVoucher] = PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), newVoucherIndexBuffer],
      program.programId
    );
    
    // Try to buy own voucher (should fail)
    try {
      await program.methods
        .buyVoucher()
        .accounts({
          voucher: newVoucher,
          config: config,
          buyer: wallet.publicKey, // Same as issuer
          issuer: wallet.publicKey,
        })
        .rpc();
      
      console.log("❌ ERROR: Should have failed when trying to buy own voucher!");
    } catch (error) {
      console.log("✅ Correctly prevented buying own voucher!");
      console.log("   Error:", error.errorMessage || error.message);
    }

  } catch (error) {
    console.error("❌ Error during interaction:", error);
    if (error.logs) {
      console.error("Program logs:", error.logs);
    }
  }
}

main().catch(console.error);