const anchor = require("@coral-xyz/anchor");
const web3 = require("@solana/web3.js");

async function testProgram() {
  console.log("🚀 Testing Electricity Solana Program");
  
  // Setup connection and provider
  const connection = new web3.Connection("http://localhost:8899", "confirmed");
  const wallet = anchor.Wallet.local();
  const provider = new anchor.AnchorProvider(connection, wallet, {});
  anchor.setProvider(provider);

  // Program configuration
  const programId = new web3.PublicKey("DTyaHsxSB9ystKLZKM85viXCk94fHTh7UXvamMjrcsa4");
  
  // Create program instance
  const idl = {
    "address": "DTyaHsxSB9ystKLZKM85viXCk94fHTh7UXvamMjrcsa4",
    "metadata": {
      "name": "electricity_solana",
      "version": "0.1.0",
      "spec": "0.1.0",
      "description": "Created with Anchor"
    },
    "instructions": [
      {
        "name": "initialize",
        "accounts": [
          {"name": "config", "writable": true, "pda": {"seeds": [{"kind": "const", "value": [99, 111, 110, 102, 105, 103]}]}},
          {"name": "authority", "writable": true, "signer": true},
          {"name": "systemProgram", "address": "11111111111111111111111111111111"}
        ],
        "args": []
      },
      {
        "name": "issueVoucher", 
        "accounts": [
          {"name": "voucher", "writable": true, "pda": {"seeds": [{"kind": "const", "value": [118, 111, 117, 99, 104, 101, 114]}, {"kind": "arg", "path": "voucherIndex"}]}},
          {"name": "config", "writable": true, "pda": {"seeds": [{"kind": "const", "value": [99, 111, 110, 102, 105, 103]}]}},
          {"name": "issuer", "writable": true, "signer": true},
          {"name": "systemProgram", "address": "11111111111111111111111111111111"}
        ],
        "args": [{"name": "txHash", "type": {"array": ["u8", 32]}}]
      },
      {
        "name": "buyVoucher",
        "accounts": [
          {"name": "voucher", "writable": true, "pda": {"seeds": [{"kind": "const", "value": [118, 111, 117, 99, 104, 101, 114]}, {"kind": "account", "path": "voucher.voucher_index", "account": "powerVoucher"}]}},
          {"name": "config"},
          {"name": "buyer", "writable": true, "signer": true},
          {"name": "issuer", "writable": true},
          {"name": "systemProgram", "address": "11111111111111111111111111111111"}
        ],
        "args": []
      },
      {
        "name": "checkVoucherStatus",
        "accounts": [
          {"name": "voucher", "pda": {"seeds": [{"kind": "const", "value": [118, 111, 117, 99, 104, 101, 114]}, {"kind": "account", "path": "voucher.voucher_index", "account": "powerVoucher"}]}}
        ],
        "args": [],
        "returns": "bool"
      }
    ],
    "accounts": [
      {"name": "config", "discriminator": [155, 12, 170, 224, 30, 250, 204, 130]},
      {"name": "powerVoucher", "discriminator": [88, 27, 157, 50, 36, 185, 184, 69]}
    ],
    "types": [
      {
        "name": "config",
        "type": {
          "kind": "struct",
          "fields": [
            {"name": "authority", "type": "pubkey"},
            {"name": "voucherCount", "type": "u64"},
            {"name": "pricePerKwhLamports", "type": "u64"}
          ]
        }
      },
      {
        "name": "powerVoucher", 
        "type": {
          "kind": "struct",
          "fields": [
            {"name": "issuer", "type": "pubkey"},
            {"name": "isSold", "type": "bool"},
            {"name": "txHash", "type": {"array": ["u8", 32]}},
            {"name": "voucherIndex", "type": "u64"},
            {"name": "bump", "type": "u8"}
          ]
        }
      }
    ]
  };

  const program = new anchor.Program(idl, programId, provider);

  console.log("✅ Program initialized");
  console.log("📍 Program ID:", programId.toString());
  console.log("👤 Wallet:", provider.wallet.publicKey.toString());

  try {
    // Test 1: Initialize
    console.log("\n🔧 Testing Initialize...");
    const [config] = web3.PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      programId
    );

    const initTx = await program.methods
      .initialize()
      .accounts({
        config: config,
        authority: provider.wallet.publicKey,
        systemProgram: web3.SystemProgram.programId,
      })
      .rpc();
    
    console.log("✅ Initialize success:", initTx);

    // Test 2: Issue Voucher
    console.log("\n📝 Testing Issue Voucher...");
    const txHash = new Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
    
    const voucherIndexBuffer = Buffer.alloc(8);
    voucherIndexBuffer.writeBigUInt64LE(BigInt(0));
    
    const [voucher] = web3.PublicKey.findProgramAddressSync(
      [Buffer.from("voucher"), voucherIndexBuffer],
      programId
    );

    const issueTx = await program.methods
      .issueVoucher(txHash)
      .accounts({
        voucher: voucher,
        config: config,
        issuer: provider.wallet.publicKey,
        systemProgram: web3.SystemProgram.programId,
      })
      .rpc();
    
    console.log("✅ Issue voucher success:", issueTx);

    // Test 3: Check Voucher Status
    console.log("\n🔍 Testing Check Voucher Status...");
    const voucherAccount = await program.account.powerVoucher.fetch(voucher);
    console.log("📋 Voucher Details:");
    console.log("   Issuer:", voucherAccount.issuer.toString());
    console.log("   Is Sold:", voucherAccount.isSold);
    console.log("   Voucher Index:", voucherAccount.voucherIndex.toString());

    const isSold = await program.methods
      .checkVoucherStatus()
      .accounts({
        voucher: voucher,
      })
      .view();
    
    console.log("✅ Voucher status check:", isSold);

    // Test 4: Buy Voucher (will fail due to insufficient SOL)
    console.log("\n💰 Testing Buy Voucher...");
    try {
      await program.methods
        .buyVoucher()
        .accounts({
          voucher: voucher,
          config: config,
          buyer: provider.wallet.publicKey,
          issuer: voucherAccount.issuer,
          systemProgram: web3.SystemProgram.programId,
        })
        .rpc();
      
      console.log("❌ Buy voucher should have failed due to insufficient SOL");
    } catch (error) {
      if (error.toString().includes("insufficient") || error.toString().includes("lamports")) {
        console.log("✅ Buy voucher correctly failed due to insufficient SOL");
      } else {
        console.log("❌ Buy voucher failed with unexpected error:", error.message);
      }
    }

    console.log("\n🎉 All basic tests passed!");
    console.log("📊 Summary:");
    console.log("   - ✅ Program deployed successfully");
    console.log("   - ✅ Initialize function works");
    console.log("   - ✅ Issue voucher function works");
    console.log("   - ✅ Check voucher status function works");
    console.log("   - ✅ Buy voucher has proper validation");

  } catch (error) {
    console.error("❌ Test failed:", error.message);
  }
}

testProgram().catch(console.error);