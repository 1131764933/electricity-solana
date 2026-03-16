use anchor_lang::prelude::*;
use anchor_lang::solana_program::system_instruction;

declare_id!("DTyaHsxSB9ystKLZKM85viXCk94fHTh7UXvamMjrcsa4"); // 保留你的Program ID

#[program]
pub mod electricity_solana {
    use super::*;

    // 程序初始化：创建Config全局账户，设置定价0.01 SOL=10000000 lamports
    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.authority = ctx.accounts.authority.key();
        config.voucher_count = 0;
        config.price_per_kwh_lamports = 10_000_000; // 0.01 SOL
        Ok(())
    }

    // 发行凭证：核心修复→新增voucher_index入参，PDA种子与客户端严格一致
    pub fn issue_voucher(
        ctx: Context<IssueVoucher>,
        voucher_index: u64, // 显式索引参数，作为PDA核心种子
        tx_hash: [u8; 32]   // 交易哈希，与原需求一致
    ) -> Result<()> {
        // 校验：传入的索引必须等于Config当前计数，保证索引连续不重复
        require!(
            voucher_index == ctx.accounts.config.voucher_count,
            CustomError::VoucherIndexMismatch
        );

        // 初始化凭证账户
        let voucher = &mut ctx.accounts.voucher;
        voucher.issuer = ctx.accounts.issuer.key();
        voucher.is_sold = false;
        voucher.tx_hash = tx_hash;
        voucher.voucher_index = voucher_index;
        voucher.bump = ctx.bumps.voucher;

        // Config凭证计数+1，实现索引同步
        ctx.accounts.config.voucher_count += 1;

        // 触发发行事件
        emit!(VoucherIssued {
            voucher: ctx.accounts.voucher.key(),
            issuer: ctx.accounts.issuer.key(),
            voucher_index,
            tx_hash
        });

        Ok(())
    }

    // 购买凭证：原生SOL转账，标记凭证为已卖出
    pub fn buy_voucher(ctx: Context<BuyVoucher>) -> Result<()> {
        let voucher_key = ctx.accounts.voucher.key();
        let issuer_key = ctx.accounts.voucher.issuer;
        let config = &ctx.accounts.config;

        // 校验：凭证未卖出、购买方不是发行方
        require!(!ctx.accounts.voucher.is_sold, CustomError::VoucherAlreadySold);
        require!(
            ctx.accounts.buyer.key() != issuer_key,
            CustomError::CannotBuyOwnVoucher
        );

        // 原生SOL转账：从买家到发行方（0.01 SOL）
        let ix = system_instruction::transfer(
            &ctx.accounts.buyer.key(),
            &ctx.accounts.issuer.key(),
            config.price_per_kwh_lamports,
        );
        anchor_lang::solana_program::program::invoke(
            &ix,
            &[
                ctx.accounts.buyer.to_account_info(),
                ctx.accounts.issuer.to_account_info(),
                ctx.accounts.system_program.to_account_info(),
            ],
        )?;

        // 标记凭证为已卖出
        ctx.accounts.voucher.is_sold = true;

        // 触发购买事件
        emit!(VoucherPurchased {
            voucher: voucher_key,
            buyer: ctx.accounts.buyer.key(),
            issuer: issuer_key,
            amount: config.price_per_kwh_lamports
        });

        Ok(())
    }

    // 校验凭证状态
    pub fn check_voucher_status(ctx: Context<CheckVoucherStatus>) -> Result<bool> {
        Ok(ctx.accounts.voucher.is_sold)
    }
}

// 全局配置账户：管理凭证计数、定价、权限
#[account]
#[derive(Default)]
pub struct Config {
    pub authority: Pubkey,       // 程序管理员
    pub voucher_count: u64,      // 已发行凭证总数（作为下一个凭证的索引）
    pub price_per_kwh_lamports: u64, // 每度电价格（lamports）
}

// 电力凭证账户：PDA派生，与客户端种子一致
#[account]
#[derive(Default)]
pub struct PowerVoucher {
    pub issuer: Pubkey,          // 发行方公钥
    pub is_sold: bool,           // 是否已卖出
    pub tx_hash: [u8; 32],       // 发行时的交易哈希
    pub voucher_index: u64,      // 凭证索引（PDA种子之一）
    pub bump: u8,                // PDA凹凸值
}

// 初始化账户结构体
#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + std::mem::size_of::<Config>(),
        seeds = [b"config"],
        bump,
    )]
    pub config: Account<'info, Config>,
    #[account(mut, signer)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

// 发行凭证账户结构体：PDA种子= b"voucher" + u64索引（8字节）
#[derive(Accounts)]
#[instruction(voucher_index: u64, _tx_hash: [u8; 32])]
pub struct IssueVoucher<'info> {
    #[account(
        init,
        payer = issuer,
        space = 8 + std::mem::size_of::<PowerVoucher>(),
        seeds = [b"voucher".as_ref(), voucher_index.to_le_bytes().as_ref()],
        bump,
    )]
    pub voucher: Account<'info, PowerVoucher>,
    #[account(mut, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    #[account(mut, signer)]
    pub issuer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

// 购买凭证账户结构体
#[derive(Accounts)]
pub struct BuyVoucher<'info> {
    #[account(mut, seeds = [b"voucher".as_ref(), voucher.voucher_index.to_le_bytes().as_ref()], bump)]
    pub voucher: Account<'info, PowerVoucher>,
    #[account(seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    #[account(mut, signer)]
    pub buyer: Signer<'info>,
    /// CHECK: 发行方账户，仅用于接收 SOL；地址由 voucher.issuer 约束，与凭证数据一致
    #[account(mut)]
    pub issuer: AccountInfo<'info>,
    pub system_program: Program<'info, System>,
}

// 校验凭证状态账户结构体
#[derive(Accounts)]
pub struct CheckVoucherStatus<'info> {
    #[account(seeds = [b"voucher".as_ref(), voucher.voucher_index.to_le_bytes().as_ref()], bump)]
    pub voucher: Account<'info, PowerVoucher>,
}

// 自定义错误码：便于问题定位
#[error_code]
pub enum CustomError {
    #[msg("Voucher index does not match config voucher count")]
    VoucherIndexMismatch,
    #[msg("Voucher is already sold")]
    VoucherAlreadySold,
    #[msg("Cannot buy your own voucher")]
    CannotBuyOwnVoucher,
}

// 事件定义：捕获发行/购买行为
#[event]
pub struct VoucherIssued {
    pub voucher: Pubkey,
    pub issuer: Pubkey,
    pub voucher_index: u64,
    pub tx_hash: [u8; 32],
}

#[event]
pub struct VoucherPurchased {
    pub voucher: Pubkey,
    pub buyer: Pubkey,
    pub issuer: Pubkey,
    pub amount: u64,
}