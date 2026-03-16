const anchor = require("@coral-xyz/anchor");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const connection = new Connection("http://127.0.0.1:8899", "confirmed");
const wallet = anchor.Wallet.local();
const provider = new anchor.AnchorProvider(connection, wallet, { commitment: "confirmed" });
anchor.setProvider(provider);

const program = anchor.workspace.ElectricitySolana;

async function demo() {
  console.log("\n" + "=".repeat(50));
  console.log("⚡ 电力凭证系统 - 交互演示");
  console.log("=".repeat(50));
  
  // 1. 获取 Config 账户
  const [config] = PublicKey.findProgramAddressSync([Buffer.from("config")], program.programId);
  const configAccount = await program.account.config.fetch(config);
  
  console.log(`\n📊 当前状态:`);
  console.log(`   程序ID: ${program.programId}`);
  console.log(`   Config: ${config.toString().slice(0,8)}...`);
  console.log(`   发行方: ${configAccount.authority.toString().slice(0,8)}...`);
  console.log(`   已发行凭证: ${configAccount.voucherCount}`);
  console.log(`   价格: ${configAccount.pricePerKwhLamports.toNumber() / LAMPORTS_PER_SOL} SOL/度`);

  // 2. 发行一个新凭证
  const newIndex = configAccount.voucherCount.toNumber();
  const txHash = Array(32).fill(0).map(() => Math.floor(Math.random() * 256));
  
  const voucherIndexBuffer = Buffer.alloc(8);
  voucherIndexBuffer.writeBigUInt64LE(BigInt(newIndex));
  const [voucher] = PublicKey.findProgramAddressSync(
    [Buffer.from("voucher"), voucherIndexBuffer],
    program.programId
  );

  await program.methods
    .issueVoucher(new anchor.BN(newIndex), txHash)
    .accounts({ config, issuer: wallet.publicKey })
    .rpc();

  console.log(`\n🎫 发行凭证 #${newIndex}:`);
  console.log(`   地址: ${voucher.toString()}`);
  
  const voucherAccount = await program.account.powerVoucher.fetch(voucher);
  console.log(`   状态: ${voucherAccount.isSold ? "已售出" : "待售"}`);

  // 3. 模拟购买
  const buyer = Keypair.generate();
  await connection.requestAirdrop(buyer.publicKey, 2 * LAMPORTS_PER_SOL);
  await connection.confirmTransaction(await connection.requestAirdrop(buyer.publicKey, 2 * LAMPORTS_PER_SOL));

  const issuerBefore = await connection.getBalance(wallet.publicKey);
  
  await program.methods
    .buyVoucher()
    .accounts({ voucher, config, buyer: buyer.publicKey, issuer: voucherAccount.issuer })
    .signers([buyer])
    .rpc();

  const issuerAfter = await connection.getBalance(wallet.publicKey);
  const updatedVoucher = await program.account.powerVoucher.fetch(voucher);

  console.log(`\n💰 购买成功!`);
  console.log(`   买家: ${buyer.publicKey.toString().slice(0,8)}...`);
  console.log(`   支付: 0.01 SOL`);
  console.log(`   发行方收益: ${(issuerAfter - issuerBefore) / LAMPORTS_PER_SOL} SOL`);
  console.log(`   凭证状态: ${updatedVoucher.isSold ? "已售出" : "待售"}`);

  console.log("\n" + "=".repeat(50));
  console.log("✅ 演示完成!");
  console.log("=".repeat(50) + "\n");
}

demo().catch(console.error);
