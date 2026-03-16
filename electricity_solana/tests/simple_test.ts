import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { ElectricitySolana } from "../target/types/electricity_solana";
import { expect } from "chai";

describe("electricity_solana", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.ElectricitySolana as Program<ElectricitySolana>;

  it("Is initialized!", async () => {
    const [config] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );

    let configAccount;
    try {
      configAccount = await program.account.config.fetch(config);
    } catch {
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

    console.log("Config authority:", configAccount.authority.toString());
    console.log("Voucher count:", configAccount.voucherCount.toString());
    console.log("Price per kWh (lamports):", configAccount.pricePerKwhLamports.toString());

    expect(configAccount.authority.toString()).to.equal(provider.wallet.publicKey.toString());
    expect(configAccount.voucherCount.toNumber()).to.be.at.least(0);
    expect(configAccount.pricePerKwhLamports.toNumber()).to.equal(10_000_000);
  });
});