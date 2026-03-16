const anchor = require("@coral-xyz/anchor");
const web3 = require("@solana/web3.js");

async function main() {
  // Configure the client to use the local cluster
  const connection = new web3.Connection("http://localhost:8899", "confirmed");
  const wallet = anchor.Wallet.local();
  const provider = new anchor.AnchorProvider(connection, wallet, {});
  anchor.setProvider(provider);

  // Read the IDL
  const idl = require("./target/idl/electricity_solana.json");
  const programId = new web3.PublicKey("DTyaHsxSB9ystKLZKM85viXCk94fHTh7UXvamMjrcsa4");
  
  const program = new anchor.Program(idl, programId, provider);

  console.log("Program ID:", programId.toString());
  console.log("Wallet:", provider.wallet.publicKey.toString());

  try {
    // Initialize
    const [config] = web3.PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      programId
    );

    console.log("Config PDA:", config.toString());

    const initTx = await program.methods
      .initialize()
      .accounts({
        config: config,
        authority: provider.wallet.publicKey,
      })
      .rpc();
    
    console.log("Initialize transaction signature:", initTx);

    // Issue a voucher
    const txHash = new Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    const voucherIndexBuffer = Buffer.alloc(8);
    voucherIndexBuffer.writeBigUInt64LE(BigInt(0));
    
    const [voucher] = web3.PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndexBuffer],
      programId
    );

    console.log("Voucher PDA:", voucher.toString());

    const issueTx = await program.methods
      .issueVoucher(txHash)
      .accounts({
        voucher: voucher,
        config: config,
        issuer: provider.wallet.publicKey,
      })
      .rpc();
    
    console.log("Issue voucher transaction signature:", issueTx);

    // Check voucher status
    const voucherAccount = await program.account.powerVoucher.fetch(voucher);
    console.log("Voucher issuer:", voucherAccount.issuer.toString());
    console.log("Is sold:", voucherAccount.isSold);
    console.log("Voucher index:", voucherAccount.voucherIndex.toString());

    const isSold = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher,
      })
      .view();
    
    console.log("Voucher status:", isSold);

    console.log("✅ All tests passed!");
  } catch (error) {
    console.error("❌ Error:", error);
  }
}

main().catch(console.error);